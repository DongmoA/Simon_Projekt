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
 * GameService - Implementation simple et efficace du Simon Game multiplayer avec timeout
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
    
    // ✅ AJOUT : Protection contre double appel
    private volatile boolean roundInProgress = false;
    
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
        this.controllers = new ConcurrentHashMap<>();
        this.activeControllers = new HashSet<>();
        this.eliminatedControllers = new HashSet<>();
        this.scheduler = Executors.newScheduledThreadPool(1);
        this.roundInProgress = false;
        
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
        
        for (String controllerId : controllerIds) {
            controllers.put(controllerId, new ControllerData(controllerId));
            activeControllers.add(controllerId);
        }
        
        // Initialiser le jeu
        gameState = GameState.PLAYING;
        currentRound = 1;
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
     * Vérifie si la couleur à la position donnée est correcte
     */
    private InputResult checkSequence(String controllerId, Color color, int position, long executionTime) {
        ControllerData data = controllers.get(controllerId);
        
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
            logger.info("✅ Controller {} completed round {} with total time {}ms", 
                controllerId, currentRound, data.getTotalGameTime());
            return InputResult.SEQUENCE_COMPLETED;
        }
        
        return InputResult.CORRECT;
    }
    
    /**
     * Élimine un contrôleur et calcule son score final
     */
    private InputResult eliminateController(String controllerId, String reason) {
        ControllerData data = controllers.get(controllerId);
        
        // Calculer le score final : 90% moves + 10% temps
        double finalScore = calculateFinalScore(data.getTotalMoves(), data.getTotalGameTime());
        data.setFinalScore(finalScore);
        
        activeControllers.remove(controllerId);
        eliminatedControllers.add(controllerId);
        
        // ✅ CORRECTION : Formatage correct des logs
        logger.info("❌ Controller {} eliminated in round {} with {} total moves: {} (Final Score: {:.2f})", 
            controllerId, currentRound, data.getTotalMoves(), reason, finalScore);
        
        // Notifier l'élimination via MQTT
        notifyControllerEliminated(controllerId, reason, finalScore);
        
        return InputResult.ELIMINATED;
    }
    
    /**
     * Calcule le score final : 90% pour les moves + 10% pour le temps
     */
    private double calculateFinalScore(int totalMoves, long totalTime) {
        // Score basé sur le nombre de moves réussis (plus = mieux)
        double moveScore = totalMoves * 0.9;
        
        // Score basé sur le temps (plus rapide = mieux) 
        // Normaliser le temps (diviser par 1000 pour éviter les gros nombres)
        double timeScore = Math.max(0, 10.0 - (totalTime / 1000.0)) * 0.1;
        
        return moveScore + timeScore;
    }
    
    /**
     * Traite le résultat de l'input
     */
    private void processInputResult(String controllerId, InputResult result) {
        // Envoyer feedback au contrôleur
        notifyInputFeedback(controllerId, result);
        
        // Vérifier si le round est terminé
        if (isRoundComplete()) {
            finishRound();
        }
        
        // ✅ MODIFICATION : Vérifier fin de jeu seulement si plus personne n'est actif
        if (activeControllers.size() <= 0) {
            finishGame();
        }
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
        roundInProgress = false;

        logger.info("🔄 Continuing to round {} with {} remaining players: {}",
            currentRound, activeControllers.size(), activeControllers);

        scheduler.schedule(() -> {
            synchronized (this) {
                sendSequence();
            }
        }, 3, TimeUnit.SECONDS);
    } else {
        finishGame();
    }
}

    /**
     * ✅ NOUVELLE MÉTHODE : Trouve le gagnant avec le meilleur score
     */
    private String findWinnerByScore() {
        String winner = null;
        double bestScore = -1.0;
        
        // Parcourir tous les contrôleurs (actifs et éliminés) pour trouver le meilleur score
        for (ControllerData data : controllers.values()) {
            // S'assurer que le score final est calculé
            if (data.getFinalScore() == 0.0) {
                double finalScore = calculateFinalScore(data.getTotalMoves(), data.getTotalGameTime());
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
     * Termine le jeu complètement
     */
    private void finishGame() {
        gameState = GameState.FINISHED;
        roundInProgress = false; // ✅ Reset le flag
        
        // Calculer les statistiques finales pour tous les contrôleurs
        for (ControllerData data : controllers.values()) {
            // Calculer le score final si pas encore fait
            if (data.getFinalScore() == 0.0) {
                double finalScore = calculateFinalScore(data.getTotalMoves(), data.getTotalGameTime());
                data.setFinalScore(finalScore);
            }
            
            // ✅ CORRECTION : Formatage correct des logs
            logger.info("📊 Final stats for {}: Score={:.2f}, Moves={}, Time={}ms", 
                data.controllerId, data.getFinalScore(), data.getTotalMoves(), data.getTotalGameTime());
        }
        
        // ✅ MODIFICATION : Trouver le gagnant avec le meilleur score
        String winner = findWinnerByScore();
        
        if (winner != null) {
            double winnerScore = controllers.get(winner).getFinalScore();
            // ✅ CORRECTION : Formatage correct
            logger.info("🏆 Game finished! Winner: {} with highest score: {:.2f}", winner, winnerScore);
            
            // Log du classement complet
            controllers.values().stream()
                .sorted((a, b) -> Double.compare(b.getFinalScore(), a.getFinalScore()))
                // ✅ CORRECTION : Formatage correct
                .forEach(data -> logger.info("🥇 Ranking: {} - Score: {:.2f}, Moves: {}, Time: {}ms",
                    data.controllerId, data.getFinalScore(), data.getTotalMoves(), data.getTotalGameTime()));
        } else {
            logger.info("🏆 Game finished! No winner - no players");
        }
        
        // Notifier la fin de jeu avec toutes les statistiques
        //notifyGameFinished();
        
        // Reset complet du jeu après notification
        resetGameAfterFinish();
    }
    
    /**
     * Reset complet après fin de jeu
     */
    private void resetGameAfterFinish() {
        // Arrêter tous les schedulers en cours
        // (les timeouts en cours sont automatiquement annulés car gameState != PLAYING)
        
        // Reset état
        currentSequence.clear();
        currentRound = 0;
        currentTimeout = 0;
        roundInProgress = false;
        
        // Garder les controllers avec leurs stats finales pour affichage
        // mais vider les listes actives
        activeControllers.clear();
        eliminatedControllers.clear();
        
        logger.info("🔄 Game completely reset after finish");
    }
    
    /**
     * Reset du jeu
     */
    public synchronized void resetGame() {
        gameState = GameState.WAITING;
        currentSequence.clear();
        currentRound = 0;
        currentTimeout = 0;
        roundInProgress = false;
        controllers.clear();
        activeControllers.clear();
        eliminatedControllers.clear();
        
        logger.info("🔄 Game reset");
    }
    
    // Getters
    public GameState getGameState() { return gameState; }
    public int getCurrentRound() { return currentRound; }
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
    // ✅ AJOUTEZ CE LOG POUR VÉRIFIER :
    logger.info("🔍 mqttService injection status: {}", mqttService != null ? "SUCCESS" : "NULL - PROBLEM!");
    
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
    
    private void notifyControllerEliminated(String controllerId, String reason, double finalScore) {
        if (mqttService != null) {
            mqttService.notifyControllerEliminated(controllerId, reason, finalScore);
        } else {
            logger.info("📡 Controller {} eliminated: {} (Score: {:.2f})", controllerId, reason, finalScore);
        }
    }
    
    private void notifyRoundResults(int round, List<String> survivors) {
        logger.info("📡 Round {} results: {} survivors", round, survivors.size());
        // TODO: MQTT round results si nécessaire
    }
    
    private void notifyGameFinished(Map<String, Double> finalScores) {
        if (mqttService != null) {
            mqttService.notifyGameFinished();
        } else {
            logger.info("📡 Game finished with final scores: {}", finalScores);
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
     * Données simplifiées d'un contrôleur
     */
    public static class ControllerData {
        public final String controllerId;
        private int currentPosition;        // Position actuelle dans la séquence
        private int totalMoves;            // Nombre total de clics réussis
        private long totalGameTime;        // Temps total cumulé
        private double finalScore;         // Score final calculé
        
        public ControllerData(String controllerId) {
            this.controllerId = controllerId;
            this.currentPosition = 0;
            this.totalMoves = 0;
            this.totalGameTime = 0;
            this.finalScore = 0.0;
        }
        
        public void resetRound() {
            // Ne reset que la position pour le nouveau round
            this.currentPosition = 0;
        }
        
        public void addCorrectInput(int position, long executionTime) {
            this.currentPosition = position + 1; // Position suivante attendue
            this.totalMoves++; // Incrémenter le nombre total de clics réussis
            this.totalGameTime += executionTime;
        }
        
        public void setFinalScore(double score) {
            this.finalScore = score;
        }
        
        // Getters
        public int getCurrentPosition() { return currentPosition; }
        public int getTotalMoves() { return totalMoves; }
        public long getTotalGameTime() { return totalGameTime; }
        public double getFinalScore() { return finalScore; }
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