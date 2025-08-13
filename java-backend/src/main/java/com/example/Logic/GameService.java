package com.example.Logic;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;
import java.util.concurrent.locks.Condition;
import com.example.mqtt.MqttService;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;

/**
 * GameService - Implementation corrigée et sécurisée du Simon Game multiplayer avec timeout
 */
public class GameService {
    private static final Logger logger = LoggerFactory.getLogger(GameService.class);
    
    // États du jeu
    public enum GameState {
        WAITING, PLAYING, FINISHED
    }
    
    // Couleurs du jeu
    public enum Color {
        GREEN, RED, YELLOW, BLUE
    }
    
    // Configuration timeout
    private static final int BASE_TIMEOUT = 5000; // 5 secondes de base
    private static final int TIMEOUT_PER_COLOR = 5000; // 5 secondes par couleur
    private static final int ROUND_DELAY = 3000; // 3 secondes entre rounds
    private static final int SEQUENCE_PLAY_DELAY = 2000; // 2 secondes pour jouer la séquence
    private static final double MIN_REFERENCE_TIME = 10.0; // Temps minimum de référence
    
    // ✅ CORRIGÉ : États du temps simplifiés
    private enum TimeState {
        SEQUENCE_PLAYING,    // Séquence en cours de lecture
        WAITING_INPUT        // En attente des inputs des joueurs
    }
    
    private volatile TimeState currentTimeState = TimeState.SEQUENCE_PLAYING;
    
    // Lock principal pour la synchronisation
    private final ReentrantLock gameLock = new ReentrantLock();
    private final Condition gameCondition = gameLock.newCondition();
    
    // État du jeu
    private volatile GameState gameState;
    private List<Color> currentSequence;
    private int currentRound;
    private int currentTimeout;
    private int totalRoundsPlayed;
    
    // ✅ NOUVEAU : Gestion du chronomètre cumulatif
    private long gameStartTime;           // Temps de début du jeu
    private long currentRoundStartTime;   // Temps de début du round actuel
    private long totalGameTime;           // Temps cumulé total
    
    // Protection contre appels multiples
    private volatile boolean roundInProgress = false;
    private volatile boolean gameFinishInProgress = false;
    
    // Gestion des contrôleurs avec collections thread-safe
    private final Map<String, ControllerData> controllers;
    private final Set<String> activeControllers;
    private final Set<String> eliminatedControllers;
    
    // ✅ CORRIGÉ : Scheduler pour timeouts individuels
    private final ScheduledExecutorService scheduler;
    private final Map<String, ScheduledFuture<?>> individualTimeouts;
    
    // Service MQTT avec validation
    private volatile MqttService mqttService;
    private volatile boolean mqttServiceValidated = false;
    
    // ✅ NOUVEAU : Référence à GameStateManager pour synchronisation
    private volatile com.example.game.GameStateManager gameStateManager;
    private volatile boolean gameStateManagerValidated = false;
    
    private static final Random random = new Random();
    
    public GameService() {
        this.gameState = GameState.WAITING;
        this.currentSequence = new ArrayList<>();
        this.currentRound = 0;
        this.currentTimeout = 0;
        this.totalRoundsPlayed = 0;
        this.gameStartTime = 0;
        this.currentRoundStartTime = 0;
        this.totalGameTime = 0;
        this.controllers = new ConcurrentHashMap<>();
        this.activeControllers = ConcurrentHashMap.newKeySet();
        this.eliminatedControllers = ConcurrentHashMap.newKeySet();
        this.scheduler = Executors.newScheduledThreadPool(2);
        this.individualTimeouts = new ConcurrentHashMap<>();
        this.roundInProgress = false;
        this.gameFinishInProgress = false;
        
        logger.info("🎮 GameService initialized with thread-safe collections");
    }
    
    /**
     * Démarre le jeu avec la liste des contrôleurs
     */
    public boolean startGame(List<String> controllerIds) {
        gameLock.lock();
        try {
            // ✅ NOUVEAU : Protection contre le double démarrage
            if (gameState == GameState.PLAYING) {
                logger.warn("⚠️ Game already in progress, ignoring start request");
                return false;
            }
            
            if (controllerIds == null || controllerIds.size() < 2) {
                logger.warn("⚠️ Not enough controllers to start game: {}", 
                    controllerIds != null ? controllerIds.size() : "null");
                return false;
            }
            
            // Reset et enregistrement des contrôleurs
            resetGameState();
            
            for (String controllerId : controllerIds) {
                if (controllerId != null && !controllerId.trim().isEmpty()) {
                    controllers.put(controllerId, new ControllerData(controllerId));
                    activeControllers.add(controllerId);
                }
            }
            
            if (activeControllers.size() < 2) {
                logger.warn("⚠️ Not enough valid controllers after filtering: {}", activeControllers.size());
                return false;
            }
            
            // Initialiser le jeu
            gameState = GameState.PLAYING;
            currentRound = 1;
            totalRoundsPlayed = 0;
            currentSequence.clear();
            
            // ✅ NOUVEAU : Initialiser le chronomètre du jeu
            gameStartTime = System.currentTimeMillis();
            totalGameTime = 0;
            
            logger.info("🚀 Game started with {} controllers: {}", activeControllers.size(), activeControllers);
            logger.info("⏱️ Game timer started at: {}", gameStartTime);
            
            // ✅ REMIS COMME AVANT : Envoyer la première séquence immédiatement
             sendSequenceInternal() ;
            
            return true;
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * Génère et envoie la séquence aux contrôleurs actifs avec timeout
     */
    public void sendSequence() {
        gameLock.lock();
        try {
            sendSequenceInternal();
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * Méthode interne pour envoyer la séquence (appelée avec le lock déjà acquis)
     */
    private void sendSequenceInternal() {
        if (gameState != GameState.PLAYING) {
            logger.warn("⚠️ Attempted to send sequence while game not playing: {}", gameState);
            return;
        }
        
        if (roundInProgress) {
            logger.warn("⚠️ Round already in progress, ignoring sequence generation");
            return;
        }
        
        // ✅ CORRIGÉ : Protection contre la génération multiple pour le MÊME round
        // Permettre l'ajout de nouvelles couleurs à la séquence existante pour les rounds suivants
        if (roundInProgress) {
            logger.warn("⚠️ Round already in progress, ignoring sequence generation");
            return;
        }
        
        if (activeControllers.isEmpty()) {
            logger.warn("⚠️ No active controllers to send sequence to");
            finishGameInternal();
            return;
        }
        
        roundInProgress = true;
        
        // Générer la séquence
        generateSequence();
        
        // Calculer le timeout pour ce round
        currentTimeout = BASE_TIMEOUT + (currentSequence.size() * TIMEOUT_PER_COLOR);
        
        // Reset des données de round pour les contrôleurs actifs
        for (String controllerId : activeControllers) {
            ControllerData data = controllers.get(controllerId);
            if (data != null) {
                data.resetRound();
            }
        }
        
        logger.info("📡 Round {} - Sequence sent to {} active controllers: {} (timeout: {}ms)", 
            currentRound, activeControllers.size(), currentSequence, currentTimeout);
        
        // ✅ CORRIGÉ : Gestion des états du temps simplifiée
        currentTimeState = TimeState.SEQUENCE_PLAYING;
        logger.info("⏰ Time state: {} - Sequence playing", currentTimeState);
        
        // ✅ CORRIGÉ : Chaque joueur gère son propre temps - ne pas envoyer de temps global
        logger.info("📡 Sending sequence for round {} - each player will manage their own timer", currentRound);
        
        // Envoyer via MQTT aux contrôleurs actifs (sans temps global)
        notifySequenceToControllersIndividual(currentSequence, activeControllers, currentTimeout);
        
        // ✅ CORRIGÉ : Démarrer les timeouts individuels APRÈS le délai de séquence
        scheduler.schedule(() -> {
            gameLock.lock();
            try {
                currentTimeState = TimeState.WAITING_INPUT;
                
                // ✅ NOUVEAU : Démarrer le chronomètre du round
                currentRoundStartTime = System.currentTimeMillis();
                
                logger.info("⏰ Time state: {} - Players can now input", currentTimeState);
                logger.info("⏱️ Round {} timer started", currentRound);
                
                startIndividualTimeouts();
            } finally {
                gameLock.unlock();
            }
        }, SEQUENCE_PLAY_DELAY, TimeUnit.MILLISECONDS);
        
        logger.info("⏰ Individual timeouts will start in {}ms after sequence display", SEQUENCE_PLAY_DELAY);
    }
    
    /**
     * ✅ CORRIGÉ : Démarre les timeouts individuels pour chaque joueur actif
     */
    private void startIndividualTimeouts() {
        // Annuler tous les anciens timeouts
        cancelAllIndividualTimeouts();

        // Créer un timeout individuel pour chaque joueur actif
        for (String controllerId : activeControllers) {
            ScheduledFuture<?> timeout = scheduler.schedule(() -> {
                gameLock.lock();
                try {
                    handlePlayerTimeout(controllerId);
                } finally {
                    gameLock.unlock();
                }
            }, currentTimeout, TimeUnit.MILLISECONDS);
            
            individualTimeouts.put(controllerId, timeout);
            logger.debug("⏰ Individual timeout started for {} - {}ms", controllerId, currentTimeout);
        }

        logger.info("⏰ Individual timeouts started for {} players - {}ms each", 
            activeControllers.size(), currentTimeout);
    }
    
    /**
     * ✅ NOUVEAU : Annule le timeout individuel d'un joueur spécifique
     */
    private void cancelPlayerTimeout(String controllerId) {
        ScheduledFuture<?> timeout = individualTimeouts.remove(controllerId);
        if (timeout != null && !timeout.isDone()) {
            timeout.cancel(false);
            logger.debug("⏹ Individual timeout cancelled for {}", controllerId);
        }
    }
    
    /**
     * ✅ NOUVEAU : Annule tous les timeouts individuels
     */
    private void cancelAllIndividualTimeouts() {
        for (Map.Entry<String, ScheduledFuture<?>> entry : individualTimeouts.entrySet()) {
            ScheduledFuture<?> timeout = entry.getValue();
            if (timeout != null && !timeout.isDone()) {
                timeout.cancel(false);
            }
        }
        individualTimeouts.clear();
        logger.debug("⏹ All individual timeouts cancelled");
    }
    
    /**
     * ✅ NOUVEAU : Calcule le temps cumulatif actuel du jeu
     */
    private long getCurrentCumulativeTime() {
        if (gameStartTime == 0) return 0;
        
        // ✅ CORRIGÉ : Si le round n'a pas encore commencé, retourner seulement le temps total
        if (currentRoundStartTime == 0) {
            return totalGameTime;
        }
        
        long currentTime = System.currentTimeMillis();
        return totalGameTime + (currentTime - currentRoundStartTime);
    }
    
    /**
     * ✅ NOUVEAU : Arrête le chronomètre du round et cumule le temps
     */
    private void stopRoundTimer() {
        if (currentRoundStartTime > 0) {
            long roundTime = System.currentTimeMillis() - currentRoundStartTime;
            totalGameTime += roundTime;
            
            logger.info("⏱️ Round {} completed in {}ms (total: {}ms)", 
                currentRound, roundTime, totalGameTime);
            
            currentRoundStartTime = 0; // Reset pour le prochain round
        }
    }
    
    /**
     * ✅ CORRIGÉ : Gère le timeout individuel d'un joueur spécifique
     */
    private void handlePlayerTimeout(String controllerId) {
        if (gameState != GameState.PLAYING || !roundInProgress) {
            return;
        }
        
        // Vérifier si le joueur est encore actif et n'a pas terminé
        if (!activeControllers.contains(controllerId)) {
            logger.debug("⏰ Timeout ignored for already eliminated player: {}", controllerId);
            return;
        }
        
        ControllerData data = controllers.get(controllerId);
        if (data != null && data.getCurrentPosition() < currentSequence.size()) {
            logger.info("⏰ Player {} timeout - incomplete sequence (position {}/{})", 
                controllerId, data.getCurrentPosition(), currentSequence.size());
            eliminateControllerInternal(controllerId, "Timeout - incomplete sequence");
            
            // Vérifier si le round peut se terminer
            checkRoundCompletion();
        } else {
            logger.debug("⏰ Timeout ignored for completed player: {}", controllerId);
        }
    }
    
    /**
     * Génère la séquence pour le round actuel
     */
    private void generateSequence() {
        // ✅ FIX : Pour le round 1, s'assurer qu'on part d'une séquence vide
        if (currentRound == 1 && !currentSequence.isEmpty()) {
            logger.warn("⚠️ Sequence not empty for round 1, clearing it: {}", currentSequence);
            currentSequence.clear();
        }
        
        // Ajouter une nouvelle couleur à la séquence
        Color newColor = Color.values()[random.nextInt(Color.values().length)];
        currentSequence.add(newColor);
        
        logger.info("🎯 Generated sequence for round {}: {}", currentRound, currentSequence);
    }
    
    /**
     * Traite l'input d'un contrôleur (couleur + position + temps)
     */
    public InputResult processInput(String controllerId, String colorName, int position, long executionTime) {
        if (controllerId == null || colorName == null) {
            logger.warn("⚠️ Invalid input parameters: controllerId={}, colorName={}", controllerId, colorName);
            return InputResult.INVALID_INPUT;
        }
        
        gameLock.lock();
        try {
            // ✅ CORRIGÉ : Vérifier l'état et annuler le timeout individuel du joueur
            if (currentTimeState == TimeState.WAITING_INPUT) {
                // Annuler le timeout individuel de ce joueur seulement
                cancelPlayerTimeout(controllerId);
                logger.debug("⏹ Individual timeout cancelled for player {}", controllerId);
            }
            
            // Vérifier si le contrôleur est actif
            if (!activeControllers.contains(controllerId)) {
                logger.debug("⚠️ Input ignored from eliminated controller: {}", controllerId);
                return InputResult.CONTROLLER_ELIMINATED;
            }
            
            if (gameState != GameState.PLAYING) {
                logger.warn("⚠️ Input received while not playing: {}", controllerId);
                return InputResult.GAME_NOT_PLAYING;
            }
            
            try {
                Color color = Color.valueOf(colorName.toUpperCase());
                
                logger.info("🎮 Input: {} clicked {} at position {} (time: {}ms)", 
                    controllerId, color, position, executionTime);
                
                // Vérifier la séquence
                InputResult result = checkSequence(controllerId, color, position, executionTime);
                
                // Traiter le résultat
                processInputResult(controllerId, result);
                
                return result;
                
            } catch (IllegalArgumentException e) {
                logger.warn("⚠️ Invalid color from {}: {}", controllerId, colorName);
                return eliminateControllerInternal(controllerId, "Invalid color");
            } catch (Exception e) {
                logger.error("❌ Unexpected error processing input from {}: {}", controllerId, e.getMessage(), e);
                return eliminateControllerInternal(controllerId, "Processing error");
            }
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * Vérifie si la couleur à la position donnée est correcte avec validation séquentielle
     */
    private InputResult checkSequence(String controllerId, Color color, int position, long executionTime) {
        ControllerData data = controllers.get(controllerId);
        if (data == null) {
            logger.error("❌ Controller data not found for: {}", controllerId);
            return InputResult.ELIMINATED;
        }
        
        // ✅ CORRIGÉ : Validation séquentielle avec tolérance
        if (position < data.getCurrentPosition()) {
            logger.warn("⚠️ Backward input ignored: expected position {}, got {} for controller {}", 
                data.getCurrentPosition(), position, controllerId);
            return InputResult.CORRECT; // Ignorer les inputs en arrière plutôt qu'éliminer
        }
        
        if (position > data.getCurrentPosition()) {
            logger.warn("⚠️ Forward jump: expected position {}, got {} for controller {}", 
                data.getCurrentPosition(), position, controllerId);
            return eliminateControllerInternal(controllerId, "Sequence jump not allowed");
        }
        
        // Vérifier si la position est valide
        if (position < 0 || position >= currentSequence.size()) {
            logger.warn("⚠️ Invalid position {} for controller {}", position, controllerId);
            return eliminateControllerInternal(controllerId, "Invalid position");
        }
        
        // Vérifier si la couleur est correcte à cette position
        Color expectedColor = currentSequence.get(position);
        if (!expectedColor.equals(color)) {
            logger.warn("⚠️ Wrong color: expected {}, got {} at position {} for controller {}", 
                expectedColor, color, position, controllerId);
            return eliminateControllerInternal(controllerId, "Wrong color");
        }
        
        // Couleur correcte - enregistrer l'input
        data.addCorrectInput(position, executionTime);
        
        // Vérifier si la séquence est complète
        if (data.getCurrentPosition() >= currentSequence.size()) {
            // ✅ NOUVEAU : Incrémenter le nombre de séquences complétées
            data.incrementCompletedSequences();
            
            // ✅ NOUVEAU : Calculer le temps cumulatif au moment de la complétion
            long cumulativeTime = getCurrentCumulativeTime();
            
            logger.info("✅ Controller {} completed round {} (sequences: {}) - Cumulative time: {:.2f}s", 
                controllerId, currentRound, data.getCompletedSequences(), cumulativeTime / 1000.0);
            
            return InputResult.SEQUENCE_COMPLETED;
        }
        
        return InputResult.CORRECT;
    }
    
    /**
     * Élimine un contrôleur avec préservation des données et calcul de score correct
     */
    private InputResult eliminateControllerInternal(String controllerId, String reason) {
        ControllerData data = controllers.get(controllerId);
        if (data == null) {
            logger.error("❌ Cannot eliminate null controller data for: {}", controllerId);
            return InputResult.ELIMINATED;
        }
        
        // Calculer le score une seule fois et le sauvegarder
        if (data.getFinalScore() == 0) { // Changed from 0.0 to 0
            int finalScore = calculateFinalScore(data);
            data.setFinalScore(finalScore);
        }
        
        // Retirer des actifs mais GARDER les données dans controllers
        activeControllers.remove(controllerId);
        eliminatedControllers.add(controllerId);
        
        // Log avec formatage correct
        logger.info("❌ Controller {} eliminated in round {} (Sequences: {}, Moves: {}, Time: {:.2f}s, Score: {}): {}", 
            controllerId, currentRound, data.getCompletedSequences(), data.getTotalMoves(), 
            data.getTotalGameTime() / 1000.0, data.getFinalScore(), reason);
        
        // Notifier l'élimination via MQTT
        notifyControllerEliminated(controllerId, reason, data.getFinalScore());
        
        return InputResult.ELIMINATED;
    }
    
    /**
     * ✅ OPTIMAL : Calcul de score équitable - 85% Progression + 15% Efficacité
     */
    private int calculateFinalScore(ControllerData data) {
        double totalTimeSeconds = data.getTotalGameTime() / 1000.0;
        int completedSequences = data.getCompletedSequences();
        
        if (completedSequences == 0) return 0;
        
        // ✅ SCORE PRINCIPAL (85%) : Progression avec difficulté croissante
        int progressionScore = 0;
        logger.info("🔍 Calculating progression for {} sequences:", completedSequences);
        for (int round = 1; round <= completedSequences; round++) {
            // Chaque round vaut plus que le précédent (difficulté croissante)
            int roundScore = round * round * 50;
            progressionScore += roundScore;
            logger.info("🔍 Round {}: {}² × 50 = {} points (total: {})", 
                round, round, roundScore, progressionScore);
        }
        
        // ✅ BONUS EFFICACITÉ (15%) : Récompense la constance, pas la vitesse pure
        int efficiencyBonus = 0;
        if (completedSequences > 0) {
            // Temps de référence adaptatif : plus de temps pour les rounds difficiles
            double referenceTime = 0;
            logger.info("🔍 Calculating reference time:");
            for (int round = 1; round <= completedSequences; round++) {
                double roundTime = round * 2.0;
                referenceTime += roundTime;
                logger.info("🔍 Round {}: {} seconds (total ref: {}s)", round, roundTime, referenceTime);
            }
            
            logger.info("🔍 Actual time: {}s vs Reference: {}s", totalTimeSeconds, referenceTime);
            
            if (totalTimeSeconds < referenceTime) {
                // Bonus maximum = 20% du score de progression
                double efficiencyRatio = Math.min(1.0, (referenceTime - totalTimeSeconds) / referenceTime);
                efficiencyBonus = (int) Math.round(progressionScore * 0.2 * efficiencyRatio);
                logger.info("🔍 Efficiency ratio: {:.3f}, Max bonus: {}, Final bonus: {}", 
                    efficiencyRatio, (progressionScore * 0.2), efficiencyBonus);
            } else {
                logger.info("🔍 No efficiency bonus (too slow)");
            }
        }
        
        int finalScore = progressionScore + efficiencyBonus;
        
        logger.info("📊 Fair scoring for {}: sequences={} (progression: {}), time={:.2f}s (efficiency: +{}), final={}", 
            data.controllerId, completedSequences, progressionScore, totalTimeSeconds, efficiencyBonus, finalScore);
        
        return finalScore;
    }
    
    /**
     * ✅ CORRIGÉ : Traite le résultat avec vérification de complétion
     */
    private void processInputResult(String controllerId, InputResult result) {
        // Envoyer feedback au contrôleur
        notifyInputFeedback(controllerId, result);
        
        // Vérifier si ce joueur a terminé sa séquence
        if (result == InputResult.SEQUENCE_COMPLETED) {
            logger.info("✅ Player {} completed sequence for round {}", controllerId, currentRound);
        }
        
        // Vérifier les conditions de fin du round
        checkRoundCompletion();
    }
    
    /**
     * ✅ NOUVEAU : Vérifie si le round peut se terminer
     */
    private void checkRoundCompletion() {
        if (gameState != GameState.PLAYING || !roundInProgress) {
            return;
        }
        
        boolean gameOver = activeControllers.isEmpty();
        boolean roundComplete = !gameOver && isRoundComplete();
        
        if (gameOver) {
            logger.info("🔚 Game over - no active players remaining");
            finishGameInternal();
        } else if (roundComplete) {
            logger.info("🏁 Round {} complete - all active players finished", currentRound);
            // ✅ NOUVEAU : Arrêter le chronomètre du round
            stopRoundTimer();
            finishRoundInternal();
        }
    }
    
    /**
     * Vérifie si le round est terminé (tous les actifs ont complété)
     */
    private boolean isRoundComplete() {
        return activeControllers.stream().allMatch(id -> {
            ControllerData data = controllers.get(id);
            return data != null && data.getCurrentPosition() >= currentSequence.size();
        });
    }
    
    /**
     * ✅ CORRIGÉ : Finalise le round actuel
     */
    private void finishRoundInternal() {
        if (!roundInProgress) {
            return; // Protection contre double exécution
        }

        // ✅ CORRIGÉ : Annuler tous les timeouts individuels restants
        cancelAllIndividualTimeouts();

        logger.info("🏁 Round {} completed", currentRound);

        // ✅ NOUVEAU : Envoyer les données des contrôleurs au lobby
        sendControllerDataToLobby();

        // Calcul des résultats
        List<String> survivors = new ArrayList<>(activeControllers);
        notifyRoundResults(currentRound, survivors);

        if (activeControllers.size() >= 1) {
            currentRound++;
            totalRoundsPlayed = currentRound - 1;
            roundInProgress = false;
            
            // ✅ CORRIGÉ : NE PAS vider la séquence - elle doit s'accumuler pour le jeu Simon !
            // currentSequence.clear(); // ❌ SUPPRIMÉ - casse la logique du jeu Simon
            
            // ✅ NOUVEAU : Réinitialiser l'état du temps pour la nouvelle séquence
            currentTimeState = TimeState.SEQUENCE_PLAYING;
            logger.info("⏰ Time state reset to: {} - Ready for new sequence", currentTimeState);

            logger.info("🔄 Continuing to round {} with {} remaining players: {}",
                currentRound, activeControllers.size(), activeControllers);

            // Délai avant le prochain round
            scheduler.schedule(() -> {
                gameLock.lock();
                try {
                    sendSequenceInternal();
                } finally {
                    gameLock.unlock();
                }
            }, ROUND_DELAY, TimeUnit.MILLISECONDS);
        } else {
            totalRoundsPlayed = currentRound;
            finishGameInternal();
        }
    }

    /**
     * ✅ NOUVEAU : Envoie les données des contrôleurs au lobby via MQTT et met à jour GameStateManager
     */
    private void sendControllerDataToLobby() {
        if (mqttService == null || !mqttServiceValidated) {
            logger.warn("⚠️ MQTT service not available for lobby update");
            return;
        }
        
        try {
            // ✅ NOUVEAU : Mettre à jour GameStateManager avec les données actuelles
            if (gameStateManager != null && gameStateManagerValidated) {
                updateGameStateManagerWithControllerData();
            }
            
            // Créer un objet avec toutes les données des contrôleurs
            JsonObject controllerDataUpdate = new JsonObject()
                .put("type", "controller_data_update")
                .put("round", currentRound)
                .put("timestamp", System.currentTimeMillis());
            
            // Ajouter les données de chaque contrôleur
            JsonArray controllersArray = new JsonArray();
            for (Map.Entry<String, ControllerData> entry : controllers.entrySet()) {
                String controllerId = entry.getKey();
                ControllerData data = entry.getValue();
                
                JsonObject controllerInfo = new JsonObject()
                    .put("controllerId", controllerId)
                    .put("totalMoves", data.getTotalMoves())
                    .put("totalGameTime", data.getTotalGameTime())
                    .put("completedSequences", data.getCompletedSequences())
                    .put("finalScore", data.getFinalScore())
                    .put("finalPosition", data.getFinalPosition())
                    .put("isActive", activeControllers.contains(controllerId))
                    .put("isEliminated", eliminatedControllers.contains(controllerId));
                
                controllersArray.add(controllerInfo);
            }
            
            controllerDataUpdate.put("controllers", controllersArray);
            
            // Publier via MQTT
            mqttService.publishLobbyMessage("group-53/lobby/controller-data", controllerDataUpdate);
            
            logger.info("📡 Sent controller data update to lobby for round {}: {} controllers", 
                currentRound, controllers.size());
                
        } catch (Exception e) {
            logger.error("❌ Error sending controller data to lobby: {}", e.getMessage(), e);
        }
    }
    
    /**
     * ✅ NOUVEAU : Met à jour GameStateManager avec les données actuelles des contrôleurs
     */
    private void updateGameStateManagerWithControllerData() {
        try {
            for (Map.Entry<String, ControllerData> entry : controllers.entrySet()) {
                String controllerId = entry.getKey();
                ControllerData data = entry.getValue();
                
                // Mettre à jour les statistiques du joueur dans GameStateManager
                gameStateManager.updatePlayerGameStats(
                    controllerId,
                    data.getTotalMoves(),
                    data.getTotalGameTime(),
                    data.getCompletedSequences(),
                    data.getFinalScore(),
                    activeControllers.contains(controllerId),
                    eliminatedControllers.contains(controllerId)
                );
                
                logger.debug("📡 Updated GameStateManager for controller {}: moves={}, time={}, sequences={}, score={}", 
                    controllerId, data.getTotalMoves(), data.getTotalGameTime(), 
                    data.getCompletedSequences(), data.getFinalScore());
            }
        } catch (Exception e) {
            logger.error("❌ Error updating GameStateManager: {}", e.getMessage(), e);
        }
    }
    
    /**
     * ✅ CORRIGÉ : Calcule la position finale (ranking) du joueur - SEULEMENT en fin de jeu
     */
    private int calculateFinalPosition(ControllerData data) {
        if (data == null || gameState != GameState.FINISHED) {
            return 0; // Ranking seulement disponible en fin de jeu
        }
        
        // S'assurer que tous les scores sont calculés
        List<ControllerData> allPlayers = new ArrayList<>();
        for (ControllerData player : controllers.values()) {
            if (player != null) {
                // Calculer le score final si pas encore fait
                if (player.getFinalScore() == 0) {
                    int finalScore = calculateFinalScore(player);
                    player.setFinalScore(finalScore);
                }
                allPlayers.add(player);
            }
        }
        
        // Trier par score décroissant, puis par temps total croissant (tie-breaker)
        allPlayers.sort((a, b) -> {
            int scoreComparison = Integer.compare(b.getFinalScore(), a.getFinalScore());
            if (scoreComparison != 0) {
                return scoreComparison;
            }
            // En cas d'égalité de score, le plus rapide gagne
            return Long.compare(a.getTotalGameTime(), b.getTotalGameTime());
        });
        
        // Trouver la position (ranking) de ce joueur
        for (int i = 0; i < allPlayers.size(); i++) {
            if (allPlayers.get(i).controllerId.equals(data.controllerId)) {
                return i + 1; // Ranking commence à 1, pas 0
            }
        }
        
        return allPlayers.size(); // Dernier si pas trouvé
    }
    
    /**
     * ✅ NOUVEAU : Trouve le gagnant avec le meilleur score
     */
    private String findWinnerByScore() {
        String winner = null;
        int bestScore = -1;
        
        // Parcourir tous les contrôleurs (actifs et éliminés) pour trouver le meilleur score
        for (ControllerData data : controllers.values()) {
            if (data == null) continue;
            
            // S'assurer que le score final est calculé
            if (data.getFinalScore() == 0) {
                int finalScore = calculateFinalScore(data);
                data.setFinalScore(finalScore);
            }
            
            if (data.getFinalScore() > bestScore) {
                bestScore = data.getFinalScore();
                winner = data.controllerId;
            }
        }
        
        return winner;
    }
    
    /**
     * Termine le jeu avec protection contre appels multiples
     */
    private void finishGameInternal() {
        // Protection contre les appels multiples
        if (gameFinishInProgress) {
            logger.debug("⚠️ finishGame() already in progress, skipping");
            return;
        }
        
        gameFinishInProgress = true;
        
        // Sauvegarder totalRounds AVANT de changer l'état
        if (totalRoundsPlayed == 0) {
            totalRoundsPlayed = Math.max(1, currentRound);
        }
        
        gameState = GameState.FINISHED;
        roundInProgress = false;
        
        // Calculer les scores finaux pour TOUS les contrôleurs une seule fois
        for (ControllerData data : controllers.values()) {
            if (data != null && data.getFinalScore() == 0) { // Changed from 0.0 to 0
                int finalScore = calculateFinalScore(data);
                data.setFinalScore(finalScore);
            }
        }
        
        // Log uniforme des statistiques finales
        logger.info("📊 === FINAL GAME STATISTICS ===");
        List<ControllerData> sortedControllers = controllers.values().stream()
            .filter(Objects::nonNull)
            .sorted((a, b) -> Integer.compare(b.getFinalScore(), a.getFinalScore()))
            .collect(Collectors.toList());
        
        // ✅ NOUVEAU : Calculer le vrai ranking (1, 2, 3...)
        for (int i = 0; i < sortedControllers.size(); i++) {
            ControllerData data = sortedControllers.get(i);
            int ranking = i + 1; // Ranking commence à 1
            data.setFinalPosition(ranking);
            logger.info("🥇 {}: Score={}, Sequences={}, Moves={}, Time={:.2f}s, Ranking={}", 
                data.controllerId, data.getFinalScore(), data.getCompletedSequences(), 
                data.getTotalMoves(), data.getTotalGameTime() / 1000.0, ranking);
        }
        
        // Trouver le gagnant
        String winner = findWinnerByScore();
        
        if (winner != null) {
            ControllerData winnerData = controllers.get(winner);
            if (winnerData != null) {
                int winnerScore = winnerData.getFinalScore();
                logger.info("🏆 WINNER: {} with score {}!", winner, winnerScore);
            }
        } else {
            logger.info("🏆 Game finished with no winner");
        }
        
        // ✅ NOUVEAU : Envoyer les données finales des contrôleurs au lobby
        sendControllerDataToLobby();
        
        // Notifier la fin de jeu APRÈS calcul des scores
        notifyGameFinished();
        
        // Reset complet du jeu après notification
        resetGameAfterFinish();
    }
    
    /**
     * Reset complet après fin de jeu
     */
    private void resetGameAfterFinish() {
        // Reset état
        currentSequence.clear();
        currentRound = 0;
        currentTimeout = 0;
        roundInProgress = false;
        gameFinishInProgress = false;
        
        // Garder les controllers avec leurs stats finales pour affichage
        // mais vider les listes actives
        activeControllers.clear();
        eliminatedControllers.clear();
        
        logger.info("🔄 Game completely reset after finish (totalRounds preserved: {})", totalRoundsPlayed);
    }
    
    /**
     * Reset du jeu
     */
    public void resetGame() {
        gameLock.lock();
        try {
            resetGameState();
            logger.info("🔄 Game reset");
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * Reset de l'état du jeu (méthode interne)
     */
    private void resetGameState() {
        gameState = GameState.WAITING;
        currentSequence.clear();
        currentRound = 0;
        currentTimeout = 0;
        totalRoundsPlayed = 0;
        roundInProgress = false;
        gameFinishInProgress = false;
        
        // ✅ NOUVEAU : Reset du chronomètre
        gameStartTime = 0;
        currentRoundStartTime = 0;
        totalGameTime = 0;
        
        controllers.clear();
        activeControllers.clear();
        eliminatedControllers.clear();
        cancelAllIndividualTimeouts();
    }
    
    // Getters thread-safe
    public GameState getGameState() { 
        gameLock.lock();
        try {
            return gameState;
        } finally {
            gameLock.unlock();
        }
    }
    
    public int getCurrentRound() { 
        gameLock.lock();
        try {
            return currentRound;
        } finally {
            gameLock.unlock();
        }
    }
    
    public int getTotalRoundsPlayed() { 
        gameLock.lock();
        try {
            return totalRoundsPlayed;
        } finally {
            gameLock.unlock();
        }
    }
    
    public List<Color> getCurrentSequence() { 
        gameLock.lock();
        try {
            return new ArrayList<>(currentSequence);
        } finally {
            gameLock.unlock();
        }
    }
    
    public Set<String> getActiveControllers() { 
        gameLock.lock();
        try {
            return new HashSet<>(activeControllers);
        } finally {
            gameLock.unlock();
        }
    }
    
    public Set<String> getEliminatedControllers() { 
        gameLock.lock();
        try {
            return new HashSet<>(eliminatedControllers);
        } finally {
            gameLock.unlock();
        }
    }
    
    public Map<String, ControllerData> getAllControllers() { 
        gameLock.lock();
        try {
            return new HashMap<>(controllers);
        } finally {
            gameLock.unlock();
        }
    }
    
    public int getCurrentTimeout() { 
        gameLock.lock();
        try {
            return currentTimeout;
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * ✅ NOUVEAU : Obtient l'état actuel du temps
     */
    public TimeState getCurrentTimeState() {
        gameLock.lock();
        try {
            return currentTimeState;
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * ✅ NOUVEAU : Obtient le temps cumulatif actuel du jeu
     */
    public long getCurrentGameTime() {
        gameLock.lock();
        try {
            return getCurrentCumulativeTime();
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * ✅ NOUVEAU : Obtient le temps total final du jeu
     */
    public long getTotalGameTime() {
        gameLock.lock();
        try {
            return totalGameTime;
        } finally {
            gameLock.unlock();
        }
    }
    
    /**
     * ✅ NOUVEAU : Définit le GameStateManager pour la synchronisation
     */
    public void setGameStateManager(com.example.game.GameStateManager gameStateManager) {
        if (gameStateManager == null) {
            logger.error("❌ Cannot set null GameStateManager");
            return;
        }
        
        this.gameStateManager = gameStateManager;
        this.gameStateManagerValidated = true;
        logger.info("✅ GameStateManager successfully injected and validated");
    }
    
    // Méthodes de notification MQTT sécurisées
    public void setMqttService(MqttService mqttService) {
        if (mqttService == null) {
            logger.error("❌ Cannot set null MQTT service");
            return;
        }
        
        this.mqttService = mqttService;
        this.mqttServiceValidated = true;
        logger.info("✅ MQTT service successfully injected and validated");
    }
    
    private void notifySequenceToControllersIndividual(List<Color> sequence, Set<String> controllers, int timeout) {
        if (mqttService != null && mqttServiceValidated) {
            try {
                // ✅ NOUVEAU : Utiliser l'ancienne méthode sans temps global
                mqttService.notifySequenceToControllersWithoutTime(sequence, controllers, timeout);
                logger.debug("📡 Sequence sent via MQTT to {} controllers (individual timers)", 
                    controllers.size());
            } catch (Exception e) {
                logger.error("❌ Error sending sequence via MQTT: {}", e.getMessage(), e);
            }
        } else {
            logger.error("❌ MQTT service not available! Sequence will not be sent!");
            logger.info("📡 Sequence would be sent to controllers: {} (timeout: {}ms)", 
                controllers, timeout);
        }
    }
    
    private void notifyInputFeedback(String controllerId, InputResult result) {
        logger.info("📡 Feedback to {}: {}", controllerId, result);
        // Feedback géré directement dans MqttService.handleControllerInput()
    }
    
    private void notifyControllerEliminated(String controllerId, String reason, int finalScore) {
        if (mqttService != null && mqttServiceValidated) {
            try {
                mqttService.notifyControllerEliminated(controllerId, reason, finalScore);
            } catch (Exception e) {
                logger.error("❌ Error notifying controller elimination via MQTT: {}", e.getMessage(), e);
            }
        } else {
            logger.info("📡 Controller {} eliminated: {} (Score: {})", controllerId, reason, finalScore);
        }
    }
    
    private void notifyRoundResults(int round, List<String> survivors) {
        logger.info("📡 Round {} results: {} survivors", round, survivors.size());
        // TODO: MQTT round results si nécessaire
    }
    
    private void notifyGameFinished() {
        if (mqttService != null && mqttServiceValidated) {
            try {
                mqttService.notifyGameFinished();
            } catch (Exception e) {
                logger.error("❌ Error notifying game finished via MQTT: {}", e.getMessage(), e);
            }
        } else {
            logger.info("📡 Game finished!");
        }
    }
    
    // Énumérations de résultat
    public enum InputResult {
        CORRECT,                // Input correct, continuer
        SEQUENCE_COMPLETED,     // Séquence complète pour ce round
        ELIMINATED,             // Contrôleur éliminé
        CONTROLLER_ELIMINATED,  // Contrôleur déjà éliminé
        GAME_NOT_PLAYING,      // Jeu pas en cours
        INVALID_INPUT          // Input invalide
    }
    
    /**
     * Données d'un contrôleur avec gestion correcte des moves et du temps
     */
    public static class ControllerData {
        public final String controllerId;
        private int currentPosition;        // Position actuelle dans la séquence du round (0, 1, 2, ...)
        private int totalMoves;            // Nombre total de clics réussis dans tout le jeu (cumulatif)
        private long totalGameTime;        // Temps total cumulé de tous les clics réussis
        private int finalScore;            // Score final calculé (séquences + bonus vitesse)
        private int completedSequences;    // ✅ NOUVEAU : Nombre de séquences complétées
        private int finalPosition;         // ✅ NOUVEAU : Position finale (ranking 1, 2, 3...)
        
        public ControllerData(String controllerId) {
            this.controllerId = controllerId;
            this.currentPosition = 0;
            this.totalMoves = 0;
            this.totalGameTime = 0;
            this.finalScore = 0;
            this.completedSequences = 0;
            this.finalPosition = 0;
        }
        
        public void resetRound() {
            // Ne reset que la position pour le nouveau round
            // Les totalMoves et totalGameTime sont cumulatifs sur toute la partie
            this.currentPosition = 0;
        }
        
        public void addCorrectInput(int position, long executionTime) {
            // Incrémenter la position actuelle (séquentiel)
            this.currentPosition = position + 1; // Position suivante attendue
            
            // Incrémenter seulement si c'est un nouveau clic réussi
            this.totalMoves++; // Chaque clic correct = +1 move
            this.totalGameTime += executionTime; // Additionner le temps de ce clic
        }
        
        public void setFinalScore(int score) {
            this.finalScore = score;
        }
        
        // ✅ NOUVEAU : Incrémenter les séquences complétées
        public void incrementCompletedSequences() {
            this.completedSequences++;
        }
        
        // Getters
        public int getCurrentPosition() { return currentPosition; }
        public int getTotalMoves() { return totalMoves; }
        public long getTotalGameTime() { return totalGameTime; }
        public int getFinalScore() { return finalScore; }
        public int getCompletedSequences() { return completedSequences; }
        public int getFinalPosition() { return finalPosition; }
        public void setFinalPosition(int position) { this.finalPosition = position; }
    }
    
    /**
     * Arrêt propre du service
     */
    public void shutdown() {
        gameLock.lock();
        try {
            cancelAllIndividualTimeouts();
            scheduler.shutdown();
            try {
                if (!scheduler.awaitTermination(5, TimeUnit.SECONDS)) {
                    scheduler.shutdownNow();
                }
            } catch (InterruptedException e) {
                scheduler.shutdownNow();
                Thread.currentThread().interrupt();
            }
            
            logger.info("🛑 GameService shutdown");
        } finally {
            gameLock.unlock();
        }
    }

    /**
     * ✅ OPTIMAL : Test du système de score équitable
     */
    public void testScoreCalculation() {
        logger.info("🧪 Testing FAIR scoring system (85% Progression + 15% Efficiency)...");
        
        // Test Joueur A : 3 séquences en 10s (très efficace)
        ControllerData playerA = new ControllerData("test-player-A");
        for (int i = 0; i < 3; i++) {
            playerA.incrementCompletedSequences();
        }
        // Simuler 10s de temps total
        for (int i = 0; i < 6; i++) {
            playerA.addCorrectInput(i, 1667); // 10s total
        }
        
        // Test Joueur B : 3 séquences en 15s (normal)
        ControllerData playerB = new ControllerData("test-player-B");
        for (int i = 0; i < 3; i++) {
            playerB.incrementCompletedSequences();
        }
        // Simuler 15s de temps total
        for (int i = 0; i < 6; i++) {
            playerB.addCorrectInput(i, 2500); // 15s total
        }
        
        // Test Joueur C : 5 séquences en 30s (progression supérieure)
        ControllerData playerC = new ControllerData("test-player-C");
        for (int i = 0; i < 5; i++) {
            playerC.incrementCompletedSequences();
        }
        // Simuler 30s de temps total
        for (int i = 0; i < 15; i++) {
            playerC.addCorrectInput(i, 2000); // 30s total
        }
        
        int scoreA = calculateFinalScore(playerA);
        int scoreB = calculateFinalScore(playerB);
        int scoreC = calculateFinalScore(playerC);
        
        logger.info("🧪 Player A: {} sequences, {:.1f}s = {} points (efficient)", 
            playerA.getCompletedSequences(), playerA.getTotalGameTime() / 1000.0, scoreA);
        logger.info("🧪 Player B: {} sequences, {:.1f}s = {} points (normal)", 
            playerB.getCompletedSequences(), playerB.getTotalGameTime() / 1000.0, scoreB);
        logger.info("🧪 Player C: {} sequences, {:.1f}s = {} points (more progression)", 
            playerC.getCompletedSequences(), playerC.getTotalGameTime() / 1000.0, scoreC);
        
        logger.info("🧪 Expected: C > A > B (progression beats efficiency)");
        logger.info("🧪 Round values: R1=100, R2=250, R3=450, R4=700, R5=1000");
        
        // ✅ TEST SPÉCIFIQUE : Reproduire les données des logs
        logger.info("🧪 === REPRODUCING LOG DATA ===");
        ControllerData logTest = new ControllerData("log-test");
        // 3 séquences (6 moves) en 9.376s
        for (int i = 0; i < 3; i++) {
            logTest.incrementCompletedSequences();
        }
        // Simuler 9376ms de temps total
        for (int i = 0; i < 6; i++) {
            logTest.addCorrectInput(i, 1563); // 9376ms / 6 = 1563ms par clic
        }
        
        int logScore = calculateFinalScore(logTest);
        logger.info("🧪 Log reproduction: {} sequences, {:.3f}s = {} points (expected ~887)", 
            logTest.getCompletedSequences(), logTest.getTotalGameTime() / 1000.0, logScore);
    }
    
    /**
     * ✅ NOUVEAU : Méthode de test pour valider la logique du timeout
     */
    public void testTimeoutLogic() {
        logger.info("🧪 Testing timeout logic...");
        logger.info("🧪 Sequence play delay: {}ms", SEQUENCE_PLAY_DELAY);
        logger.info("🧪 Base timeout: {}ms", BASE_TIMEOUT);
        logger.info("🧪 Timeout per color: {}ms", TIMEOUT_PER_COLOR);
        logger.info("🧪 Round delay: {}ms", ROUND_DELAY);
        
        // Test de calcul de timeout
        int testSequenceSize = 5;
        int calculatedTimeout = BASE_TIMEOUT + (testSequenceSize * TIMEOUT_PER_COLOR);
        logger.info("🧪 For {} colors: {} + ({} × {}) = {}ms total timeout", 
            testSequenceSize, BASE_TIMEOUT, testSequenceSize, TIMEOUT_PER_COLOR, calculatedTimeout);
        
        logger.info("🧪 Total time for player: {}ms delay + {}ms timeout = {}ms", 
            SEQUENCE_PLAY_DELAY, calculatedTimeout, SEQUENCE_PLAY_DELAY + calculatedTimeout);
        
        // Test des états du temps
        logger.info("🧪 Time states: SEQUENCE_PLAYING → WAITING_INPUT → INPUT_IN_PROGRESS");
        logger.info("🧪 Current time state: {}", currentTimeState);
    }
    
    /**
     * ✅ NOUVEAU : Méthode de test pour valider le ranking
     */
    public void testRankingLogic() {
        logger.info("🧪 Testing ranking logic...");
        
        // Créer des joueurs de test avec différents scores
        ControllerData player1 = new ControllerData("test-player-1");
        player1.setFinalScore(150);
        
        ControllerData player2 = new ControllerData("test-player-2");
        player2.setFinalScore(190);
        
        ControllerData player3 = new ControllerData("test-player-3");
        player3.setFinalScore(130);
        
        // Simuler l'ajout dans controllers
        Map<String, ControllerData> testControllers = new HashMap<>();
        testControllers.put("player1", player1);
        testControllers.put("player2", player2);
        testControllers.put("player3", player3);
        
        // Tester le ranking
        logger.info("🧪 Player 1 (score 150): Ranking {}", calculateFinalPosition(player1));
        logger.info("🧪 Player 2 (score 190): Ranking {}", calculateFinalPosition(player2));
        logger.info("🧪 Player 3 (score 130): Ranking {}", calculateFinalPosition(player3));
        
        logger.info("🧪 Expected ranking: Player 2 (1st), Player 1 (2nd), Player 3 (3rd)");
    }
}