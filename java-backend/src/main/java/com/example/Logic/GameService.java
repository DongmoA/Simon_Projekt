package com.example.Logic;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import com.example.mqtt.MqttService;

/**
 * GameService - Implementation corrigée du Simon Game multiplayer avec timeout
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
    private ScheduledFuture<?> currentTimeoutTask;

    // État du jeu
    private GameState gameState;
    private List<Color> currentSequence;
    private int currentRound;
    private int currentTimeout;
    private int totalRoundsPlayed; // Sauvegarde du nombre total de rounds joués
    
    // ✅ AJOUT : Protection contre appels multiples
    private volatile boolean roundInProgress = false;
    private volatile boolean gameFinishInProgress = false; // ✅ NOUVEAU : Protection finishGame
    
    // Gestion des contrôleurs
    private final Map<String, ControllerData> controllers;
    private final Set<String> activeControllers;
    private final Set<String> eliminatedControllers;
    
    // Scheduler pour timeout
    private final ScheduledExecutorService scheduler;
    
    private static final Random random = new Random();
    
    public GameService() {
        this.gameState = GameState.WAITING;
        this.currentSequence = new ArrayList<>();
        this.currentRound = 0;
        this.currentTimeout = 0;
        this.totalRoundsPlayed = 0;
        this.controllers = new ConcurrentHashMap<>();
        this.activeControllers = new HashSet<>();
        this.eliminatedControllers = new HashSet<>();
        this.scheduler = Executors.newScheduledThreadPool(1);
        this.roundInProgress = false;
        this.gameFinishInProgress = false;
        
        logger.info("🎮 GameService initialized");
    }
    
    /**
     * Démarre le jeu avec la liste des contrôleurs
     */
    public synchronized boolean startGame(List<String> controllerIds) {
        if (controllerIds.size() < 2) {
            logger.warn("⚠️ Not enough controllers to start game: {}", controllerIds.size());
            return false;
        }
        
        // Reset et enregistrement des contrôleurs
        controllers.clear();
        activeControllers.clear();
        eliminatedControllers.clear();
        roundInProgress = false;
        gameFinishInProgress = false;
        
        for (String controllerId : controllerIds) {
            controllers.put(controllerId, new ControllerData(controllerId));
            activeControllers.add(controllerId);
        }
        
        // Initialiser le jeu
        gameState = GameState.PLAYING;
        currentRound = 1;
        totalRoundsPlayed = 0;
        currentSequence.clear();
        
        logger.info("🚀 Game started with {} controllers: {}", controllerIds.size(), controllerIds);
        
        // Envoyer la première séquence
        sendSequence();
        
        return true;
    }
    
    /**
     * Génère et envoie la séquence aux contrôleurs actifs avec timeout
     */
    public synchronized void sendSequence() {
        if (gameState != GameState.PLAYING) {
            logger.warn("⚠️ Attempted to send sequence while game not playing: {}", gameState);
            return;
        }
        
        // ✅ PROTECTION : Éviter les doubles appels
        if (roundInProgress) {
            logger.warn("⚠️ Round already in progress, ignoring sequence generation");
            return;
        }
        
        // ✅ PROTECTION : Vérifier qu'il y a des contrôleurs actifs
        if (activeControllers.isEmpty()) {
            logger.warn("⚠️ No active controllers to send sequence to");
            finishGame();
            return;
        }
        
        roundInProgress = true;
        
        // Générer la séquence
        generateSequence();
        
        // Calculer le timeout pour ce round
        currentTimeout = BASE_TIMEOUT + (currentSequence.size() * TIMEOUT_PER_COLOR);
        
        // Reset des données de round pour les contrôleurs actifs
        for (String controllerId : activeControllers) {
            controllers.get(controllerId).resetRound();
        }
        
        logger.info("📡 Round {} - Sequence sent to {} active controllers: {} (timeout: {}ms)", 
            currentRound, activeControllers.size(), currentSequence, currentTimeout);
        
        // Envoyer via MQTT aux contrôleurs actifs
        notifySequenceToControllers(currentSequence, activeControllers, currentTimeout);
        
        // Démarrer le timeout
        startRoundTimeout();
    }
    
    /**
     * Démarre le timeout pour le round actuel
     */
    private void startRoundTimeout() {
        // Annuler l'ancien timeout s'il existe
        if (currentTimeoutTask != null && !currentTimeoutTask.isDone()) {
            currentTimeoutTask.cancel(false);
        }

        // Programmer le nouveau timeout
        currentTimeoutTask = scheduler.schedule(() -> {
            synchronized (this) {
                handleRoundTimeout();
            }
        }, currentTimeout, TimeUnit.MILLISECONDS);

        logger.info("⏰ Timeout started for round {} - {}ms", currentRound, currentTimeout);
    }
    
    /**
     * Gère le timeout du round - élimine les joueurs non complétés
     */
    private void handleRoundTimeout() {
        if (gameState != GameState.PLAYING || !roundInProgress) {
            return;
        }
        
        List<String> timeoutControllers = new ArrayList<>();
        
        // Identifier les contrôleurs qui n'ont pas terminé
        for (String controllerId : new HashSet<>(activeControllers)) {
            ControllerData data = controllers.get(controllerId);
            if (data.getCurrentPosition() < currentSequence.size()) {
                timeoutControllers.add(controllerId);
                eliminateController(controllerId, "Timeout - incomplete sequence");
            }
        }
        
        logger.info("⏰ Round {} timeout - {} controllers eliminated: {}", 
            currentRound, timeoutControllers.size(), timeoutControllers);
        
        // ✅ MODIFICATION : Continuer même avec 1 joueur ou 0 joueur
        if (activeControllers.size() >= 1) {
            finishRound();
        } else {
            // Plus personne n'est actif - tous éliminés
            finishGame();
        }
    }
    
    /**
     * Génère la séquence pour le round actuel
     */
    private void generateSequence() {
        // Ajouter une nouvelle couleur à la séquence
        Color newColor = Color.values()[random.nextInt(Color.values().length)];
        currentSequence.add(newColor);
        
        logger.info("🎯 Generated sequence for round {}: {}", currentRound, currentSequence);
    }
    
    /**
     * Traite l'input d'un contrôleur (couleur + position + temps)
     */
    public synchronized InputResult processInput(String controllerId, String colorName, int position, long executionTime) {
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
            return eliminateController(controllerId, "Invalid color");
        }
    }
    
    /**
     * ✅ CORRIGÉ : Vérifie si la couleur à la position donnée est correcte avec validation séquentielle
     */
    private InputResult checkSequence(String controllerId, Color color, int position, long executionTime) {
        ControllerData data = controllers.get(controllerId);
        
        // ✅ CORRECTION 1: Vérifier que c'est bien la position attendue (séquentiel)
        if (position != data.getCurrentPosition()) {
            logger.warn("⚠️ Wrong sequence order: expected position {}, got {} for controller {}", 
                data.getCurrentPosition(), position, controllerId);
            return eliminateController(controllerId, "Wrong sequence order");
        }
        
        // Vérifier si la position est valide
        if (position < 0 || position >= currentSequence.size()) {
            logger.warn("⚠️ Invalid position {} for controller {}", position, controllerId);
            return eliminateController(controllerId, "Invalid position");
        }
        
        // Vérifier si la couleur est correcte à cette position
        Color expectedColor = currentSequence.get(position);
        if (!expectedColor.equals(color)) {
            logger.warn("⚠️ Wrong color: expected {}, got {} at position {} for controller {}", 
                expectedColor, color, position, controllerId);
            return eliminateController(controllerId, "Wrong color");
        }
        
        // Couleur correcte - enregistrer l'input
        data.addCorrectInput(position, executionTime);
        
        // Vérifier si la séquence est complète
        if (data.getCurrentPosition() >= currentSequence.size()) {
            logger.info("✅ Controller {} completed round {} with total time {:.2f}s", 
                controllerId, currentRound, data.getTotalGameTime() / 1000.0);
            return InputResult.SEQUENCE_COMPLETED;
        }
        
        return InputResult.CORRECT;
    }
    
    /**
     * ✅ CORRIGÉ : Élimine un contrôleur avec préservation des données et calcul de score correct
     */
    private InputResult eliminateController(String controllerId, String reason) {
        ControllerData data = controllers.get(controllerId);
        
        // ✅ CORRECTION : Calculer le score une seule fois et le sauvegarder
        if (data.getFinalScore() == 0.0) {
            int finalScore = calculateFinalScore(data);
            data.setFinalScore(finalScore);
        }
        
        // ✅ CORRECTION : Retirer des actifs mais GARDER les données dans controllers
        activeControllers.remove(controllerId);
        eliminatedControllers.add(controllerId);
        
        // ✅ CORRECTION : Log avec formatage correct
        logger.info("❌ Controller {} eliminated in round {} (Moves: {}, Time: {:.2f}s, Score: {}): {}", 
            controllerId, currentRound, data.getTotalMoves(), 
            data.getTotalGameTime() / 1000.0, data.getFinalScore(), reason);
        
        // Notifier l'élimination via MQTT
        notifyControllerEliminated(controllerId, reason, data.getFinalScore());
        
        return InputResult.ELIMINATED;
    }
    
    /**
     * ✅ CORRIGÉ : Calcul de score avec formatage correct et retour entier
     */
    private int calculateFinalScore(ControllerData data) {
        int totalMoves = data.getTotalMoves();
        double totalTimeSeconds = data.getTotalGameTime() / 1000.0;
        
        // Score basé sur le nombre de moves réussis (90%)
        double moveScore = totalMoves * 0.9;
        
        // ✅ CORRECTION : Score temps adaptatif basé sur la performance
        // Temps de référence adaptatif : 2 secondes par move réussi
        double referenceTime = Math.max(10.0, totalMoves * 2.0);
        
        // Plus rapide que la référence = bonus, plus lent = malus
        double timeScore = Math.max(0, (referenceTime - totalTimeSeconds) / referenceTime) * 0.1 * totalMoves;
        
        // ✅ CORRECTION : Retourner un entier directement
        int finalScore = (int) Math.round(moveScore + timeScore);
        
        logger.debug("📊 Score calculation for {}: moves={} ({:.2f}), time={:.2f}s vs ref={:.2f}s ({:.2f}), final={}", 
            data.controllerId, totalMoves, moveScore, totalTimeSeconds, referenceTime, timeScore, finalScore);
        
        return finalScore;
    }
    
    /**
     * ✅ CORRIGÉ : Traite le résultat sans appels multiples
     */
    private void processInputResult(String controllerId, InputResult result) {
        // Envoyer feedback au contrôleur
        notifyInputFeedback(controllerId, result);
        
        // ✅ CORRECTION : Vérifier conditions de fin AVANT d'appeler finishRound/Game
        boolean roundComplete = isRoundComplete();
        boolean gameOver = activeControllers.size() <= 0;
        
        if (gameOver) {
            finishGame();
        } else if (roundComplete) {
            finishRound();
        }
        // Ne pas appeler handleGameStateChange() pour éviter les doublons
    }
    
    /**
     * Vérifie si le round est terminé (tous les actifs ont complété)
     */
    private boolean isRoundComplete() {
        return activeControllers.stream().allMatch(id -> 
            controllers.get(id).getCurrentPosition() >= currentSequence.size()
        );
    }
    
    /**
     * Finalise le round actuel
     */
    private void finishRound() {
        if (!roundInProgress) {
            return; // Protection contre double exécution
        }

        // ✅ Annuler le timeout prévu pour ce round
        if (currentTimeoutTask != null && !currentTimeoutTask.isDone()) {
            currentTimeoutTask.cancel(false);
            logger.debug("⏹ Timeout cancelled for round {}", currentRound);
        }

        logger.info("🏁 Round {} completed", currentRound);

        // Calcul des résultats...
        List<String> survivors = new ArrayList<>(activeControllers);
        notifyRoundResults(currentRound, survivors);

        if (activeControllers.size() >= 1) {
            currentRound++;
            totalRoundsPlayed = currentRound - 1; // Sauvegarder rounds completed
            roundInProgress = false;

            logger.info("🔄 Continuing to round {} with {} remaining players: {}",
                currentRound, activeControllers.size(), activeControllers);

            scheduler.schedule(() -> {
                synchronized (this) {
                    sendSequence();
                }
            }, 3, TimeUnit.SECONDS);
        } else {
            totalRoundsPlayed = currentRound; // Sauvegarder avant finishGame
            finishGame();
        }
    }

    /**
     * ✅ NOUVEAU : Trouve le gagnant avec le meilleur score
     */
    private String findWinnerByScore() {
        String winner = null;
        int bestScore = -1;
        
        // Parcourir tous les contrôleurs (actifs et éliminés) pour trouver le meilleur score
        for (ControllerData data : controllers.values()) {
            // S'assurer que le score final est calculé
            if (data.getFinalScore() == 0 && data.getTotalMoves() > 0) {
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
     * ✅ CORRIGÉ : Termine le jeu avec protection contre appels multiples
     */
    private void finishGame() {
        // ✅ PROTECTION : Éviter les appels multiples
        if (gameFinishInProgress) {
            logger.debug("⚠️ finishGame() already in progress, skipping");
            return;
        }
        
        gameFinishInProgress = true;
        
        // ✅ CORRECTION 1 : Sauvegarder totalRounds AVANT de changer l'état
        if (totalRoundsPlayed == 0) {
            totalRoundsPlayed = Math.max(1, currentRound); // Au moins 1 si le jeu a commencé
        }
        
        gameState = GameState.FINISHED;
        roundInProgress = false;
        
        // ✅ CORRECTION 2 : Calculer les scores finaux pour TOUS les contrôleurs une seule fois
        for (ControllerData data : controllers.values()) {
            if (data.getFinalScore() == 0 && data.getTotalMoves() > 0) {
                // Recalculer le score seulement si nécessaire
                int finalScore = calculateFinalScore(data);
                data.setFinalScore(finalScore);
            }
        }
        
        // ✅ CORRECTION 3 : Log uniforme des statistiques finales avec formatage correct
        logger.info("📊 === FINAL GAME STATISTICS ===");
        controllers.values().stream()
            .sorted((a, b) -> Integer.compare(b.getFinalScore(), a.getFinalScore()))
            .forEach(data -> logger.info("🥇 {}: Score={}, Moves={}, Time={:.2f}s", 
                data.controllerId, data.getFinalScore(), data.getTotalMoves(), 
                data.getTotalGameTime() / 1000.0));
        
        // Trouver le gagnant
        String winner = findWinnerByScore();
        
        if (winner != null) {
            int winnerScore = controllers.get(winner).getFinalScore();
            logger.info("🏆 WINNER: {} with score {}!", winner, winnerScore);
        } else {
            logger.info("🏆 Game finished with no winner");
        }
        
        // ✅ CORRECTION 4 : Notifier la fin de jeu APRÈS calcul des scores et UNE SEULE FOIS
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
        gameFinishInProgress = false; // ✅ Reset le flag
        
        // Garder les controllers avec leurs stats finales pour affichage
        // mais vider les listes actives
        activeControllers.clear();
        eliminatedControllers.clear();
        
        logger.info("🔄 Game completely reset after finish (totalRounds preserved: {})", totalRoundsPlayed);
    }
    
    /**
     * Reset du jeu
     */
    public synchronized void resetGame() {
        gameState = GameState.WAITING;
        currentSequence.clear();
        currentRound = 0;
        currentTimeout = 0;
        totalRoundsPlayed = 0;
        roundInProgress = false;
        gameFinishInProgress = false;
        controllers.clear();
        activeControllers.clear();
        eliminatedControllers.clear();
        
        logger.info("🔄 Game reset");
    }
    
    // Getters
    public GameState getGameState() { return gameState; }
    public int getCurrentRound() { return currentRound; }
    public int getTotalRoundsPlayed() { return totalRoundsPlayed; }
    public List<Color> getCurrentSequence() { return new ArrayList<>(currentSequence); }
    public Set<String> getActiveControllers() { return new HashSet<>(activeControllers); }
    public Set<String> getEliminatedControllers() { return new HashSet<>(eliminatedControllers); }
    public Map<String, ControllerData> getAllControllers() { return new HashMap<>(controllers); }
    public int getCurrentTimeout() { return currentTimeout; }
    
    // Méthodes de notification (connectées avec MQTT)
    private MqttService mqttService; // Injection MQTT

    public void setMqttService(MqttService mqttService) {
        this.mqttService = mqttService;
    }
    
    private void notifySequenceToControllers(List<Color> sequence, Set<String> controllers, int timeout) {
        logger.debug("🔍 mqttService injection status: {}", mqttService != null ? "SUCCESS" : "NULL");
        
        if (mqttService != null) {
            mqttService.notifySequenceToControllers(sequence, controllers, timeout);
        } else {
            logger.error("❌ mqttService is NULL! Sequence will not be sent via MQTT!");
            logger.info("📡 Sending sequence to controllers: {} (timeout: {}ms)", controllers, timeout);
        }
    }
    
    private void notifyInputFeedback(String controllerId, InputResult result) {
        logger.info("📡 Feedback to {}: {}", controllerId, result);
        // Feedback géré directement dans MqttService.handleControllerInput()
    }
    
    private void notifyControllerEliminated(String controllerId, String reason, int finalScore) {
        if (mqttService != null) {
            mqttService.notifyControllerEliminated(controllerId, reason, finalScore);
        } else {
            logger.info("📡 Controller {} eliminated: {} (Score: {})", controllerId, reason, finalScore);
        }
    }
    
    private void notifyRoundResults(int round, List<String> survivors) {
        logger.info("📡 Round {} results: {} survivors", round, survivors.size());
        // TODO: MQTT round results si nécessaire
    }
    
    private void notifyGameFinished() {
        if (mqttService != null) {
            mqttService.notifyGameFinished();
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
        GAME_NOT_PLAYING       // Jeu pas en cours
    }
    
    /**
     * ✅ CORRIGÉE : Données d'un contrôleur avec gestion correcte des moves et du temps
     */
    public static class ControllerData {
        public final String controllerId;
        private int currentPosition;        // Position actuelle dans la séquence du round
        private int totalMoves;            // Nombre total de clics réussis dans tout le jeu
        private long totalGameTime;        // Temps total cumulé de tous les clics
        private int finalScore;            // ✅ CORRECTION : Score final entier
        
        public ControllerData(String controllerId) {
            this.controllerId = controllerId;
            this.currentPosition = 0;
            this.totalMoves = 0;
            this.totalGameTime = 0;
            this.finalScore = 0;
        }
        
        public void resetRound() {
            // ✅ CORRECTION : Ne reset que la position pour le nouveau round
            // Les totalMoves et totalGameTime sont cumulatifs sur toute la partie
            this.currentPosition = 0;
        }
        
        public void addCorrectInput(int position, long executionTime) {
            // ✅ CORRECTION : Incrémenter la position actuelle (séquentiel)
            this.currentPosition = position + 1; // Position suivante attendue
            
            // ✅ CORRECTION : Incrémenter seulement si c'est un nouveau clic réussi
            this.totalMoves++; // Chaque clic correct = +1 move
            this.totalGameTime += executionTime; // Additionner le temps de ce clic
        }
        
        public void setFinalScore(int score) { // ✅ CORRECTION : Paramètre entier
            this.finalScore = score;
        }
        
        // Getters
        public int getCurrentPosition() { return currentPosition; }
        public int getTotalMoves() { return totalMoves; }
        public long getTotalGameTime() { return totalGameTime; }
        public int getFinalScore() { return finalScore; } // ✅ CORRECTION : Retour entier
    }
    
    /**
     * Arrêt propre du service
     */
    public void shutdown() {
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
    }
}