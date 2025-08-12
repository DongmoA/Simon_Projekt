package com.example.mqtt;

import io.vertx.core.Vertx;
import io.vertx.core.json.JsonObject;
import io.vertx.core.json.JsonArray;
import io.vertx.mqtt.MqttClient;
import io.netty.handler.codec.mqtt.MqttQoS;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.example.player.PlayerService;
import com.example.Logic.GameService;
import com.example.Logic.GameService.*;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import java.util.Set;

/**
 * MQTT Service - Intégration avec GameService
 */
public class MqttService {
    private static final Logger logger = LoggerFactory.getLogger(MqttService.class);
    
    private final PlayerService playerService;
    private final GameService gameService;
    private final MqttClient mqttClient;
    
    private final List<String> registeredControllers = new ArrayList<>();
    
   public MqttService(Vertx vertx, MqttClient mqttClient) {
    this.playerService = PlayerService.getInstance();
    this.playerService.setVertx(vertx);
    this.gameService = new GameService();
    this.mqttClient = mqttClient;
    
    // ✅ AJOUTEZ CETTE LIGNE CRUCIALE :
    this.gameService.setMqttService(this);
    
    logger.info("🎮 MqttService initialized with GameService integration");
}
    
    /**
     * Handle controller ready message
     */
    public void handleControllerReady(String controllerId, boolean isReady) {
        logger.info("Controller {} ready status: {}", controllerId, isReady);
        
        if (isReady) {
            logger.info("✅ {} is ready to play", controllerId);
            
            // Vérifier si on peut démarrer le jeu automatiquement
            checkAndStartGame();
        } else {
            logger.info("❌ {} is not ready", controllerId);
        }
    }
    
    /**
     * Handle controller register message
     */
    public List<String> controllers = new ArrayList<>();

    public void handleControllerRegister(String controllerId, boolean register) {
        if (register) {
            // Éviter les doublons
            if (!registeredControllers.contains(controllerId)) {
                playerService.addControllers(controllerId);
                controllers.add(controllerId);
                registeredControllers.add(controllerId);
                logger.info("🎮 {} has registered (total: {})", controllerId, registeredControllers.size());
                checkAndStartGame();
            } else {
                logger.debug("🔄 {} already registered, confirming", controllerId);
            }
            // Toujours envoyer confirmation
            sendRegistrationConfirmation(controllerId, true);
            
        } else {
            // Nettoyage complet
            boolean wasRegistered = registeredControllers.contains(controllerId);
            playerService.removeControllers(controllerId);
            controllers.remove(controllerId);
            registeredControllers.remove(controllerId);
            
            if (wasRegistered) {
                logger.info("🚪 {} has logged out (remaining: {})", controllerId, registeredControllers.size());
            } else {
                logger.debug("🚪 {} logout ignored (not registered)", controllerId);
            }
            
            sendRegistrationConfirmation(controllerId, false);
        }
    }
    
    /**
     * Handle controller input (color + position + time)
     */
    public void handleControllerInput(String controllerId, JsonObject inputData) {
        try {
            String color = inputData.getString("color");
            int position = inputData.getInteger("position");
            long executionTime = inputData.getLong("executionTime");
            
            logger.info("🎮 Processing input from {}: {} at position {} ({}ms)", 
                controllerId, color, position, executionTime);
            
            // Traiter l'input via GameService
            InputResult result = gameService.processInput(controllerId, color, position, executionTime);
            
            // Envoyer feedback au contrôleur
            sendInputFeedback(controllerId, result);
            
            // Vérifier l'état du jeu et agir en conséquence
            handleGameStateChange();
            
        } catch (Exception e) {
            logger.error("❌ Error processing input from {}: {}", controllerId, e.getMessage());
            sendInputFeedback(controllerId, InputResult.ELIMINATED);
        }
    }
    
    /**
     * Handle game start command
     */
    public void handleGameStart() {
        logger.info("🚀 Game start command received");
        
        if (controllers.size() < 2) {
            logger.warn("⚠️ Not enough controllers to start game: {}", controllers.size());
            sendGameError("Not enough controllers (minimum 2 required)");
            return;
        }
        
        // Démarrer le jeu via GameService
        boolean started = gameService.startGame(controllers);
        
        if (started) {
            logger.info("✅ Game started successfully with {} controllers", controllers.size());
            sendGameStatus("PLAYING", registeredControllers);
        } else {
            logger.error("❌ Failed to start game");
            sendGameError("Failed to start game");
        }
    }
    
    /**
     * Handle game stop command
     */
    public void handleGameStop() {
        logger.info("🛑 Game stop command received");
        
        gameService.resetGame();
        sendGameStatus("WAITING", List.of());
    }
    
    /**
     * Vérifier et démarrer automatiquement le jeu si conditions remplies
     */
    private void checkAndStartGame() {
        if (gameService.getGameState() == GameState.WAITING) {
            logger.info("🚀 Game start command send");
            if (controllers.size() >= 2) {
                // Auto-démarrage si assez de contrôleurs
               // handleGameStart();
            }
        } else {
            logger.info("❌ Game failed with {} controllers, gamestate: {}", 
                controllers.size(), gameService.getGameState());
        }
    }
    
    /**
     * Gérer les changements d'état du jeu
     */
    private void handleGameStateChange() {
        GameState currentState = gameService.getGameState();
        
        switch (currentState) {
            case FINISHED:
                // Jeu terminé - envoyer résultats finaux
                sendFinalResults();
                break;
            case PLAYING:
                // Continuer à jouer - rien de spécial à faire
                break;
            default:
                break;
        }
    }
    
    // ========== MÉTHODES D'ENVOI MQTT ==========
    
    /**
     * Envoie confirmation d'enregistrement
     */
    private void sendRegistrationConfirmation(String controllerId, boolean registered) {
        JsonObject message = new JsonObject()
            .put("controllerId", controllerId)
            .put("registered", registered)
            .put("timestamp", System.currentTimeMillis());
        
        String topic = MqttTopics.getControllerFeedbackTopic(controllerId);
        publishMessage(topic, message);
    }
    
    /**
     * Envoie feedback sur l'input
     */
    private void sendInputFeedback(String controllerId, InputResult result) {
        JsonObject message = new JsonObject()
            .put("result", result.toString())
            .put("timestamp", System.currentTimeMillis());
        
        String topic = MqttTopics.getControllerFeedbackTopic(controllerId);
        publishMessage(topic, message);
        
        logger.info("📡 Sent feedback to {}: {}", controllerId, result);
    }
    
    /**
     * Envoie séquence aux contrôleurs actifs via topic global
     */
    public void sendSequenceToControllers(List<Color> sequence, Set<String> activeControllers, int timeout, long cumulativeTime) {
        JsonArray sequenceArray = new JsonArray();
        for (Color color : sequence) {
            sequenceArray.add(color.toString());
        }
        
        JsonObject message = new JsonObject()
            .put("sequence", sequenceArray)
            .put("round", gameService.getCurrentRound())
            .put("timeout", timeout)
            .put("cumulativeTime", cumulativeTime)  // ✅ NOUVEAU : Temps cumulatif
            .put("timestamp", System.currentTimeMillis());
        
        // Publier sur le topic global game/sequence
        publishMessage(MqttTopics.GAME_SEQUENCE, message);
        
        logger.info("📡 Sent sequence to {} controllers via global topic: {} (timeout: {}ms, cumulative: {}ms)", 
            activeControllers.size(), sequence, timeout, cumulativeTime);
    }
    
    /**
     * ✅ NOUVEAU : Envoie séquence sans temps global - chaque joueur gère son propre timer
     */
    public void sendSequenceToControllersIndividual(List<Color> sequence, Set<String> activeControllers, int timeout) {
        JsonArray sequenceArray = new JsonArray();
        for (Color color : sequence) {
            sequenceArray.add(color.toString());
        }
        
        JsonObject message = new JsonObject()
            .put("sequence", sequenceArray)
            .put("round", gameService.getCurrentRound())
            .put("timeout", timeout)
            // ✅ PAS de cumulativeTime - chaque joueur gère son propre timer
            .put("timestamp", System.currentTimeMillis());
        
        // Publier sur le topic global game/sequence
        publishMessage(MqttTopics.GAME_SEQUENCE, message);
        
        logger.info("📡 Sent sequence to {} controllers (individual timers): {} (timeout: {}ms)", 
            activeControllers.size(), sequence, timeout);
    }
    
    /**
     * Envoie statut du jeu
     */
    private void sendGameStatus(String status, List<String> controllers) {
        JsonObject message = new JsonObject()
            .put("status", status)
            .put("controllers", new JsonArray(controllers))
            .put("round", gameService.getCurrentRound())
            .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.GAME_STATUS, message);
        
        logger.info("📡 Sent game status: {} with {} controllers", status, controllers.size());
    }
    
    /**
     * Envoie erreur de jeu
     */
    private void sendGameError(String errorMessage) {
        JsonObject message = new JsonObject()
            .put("error", errorMessage)
            .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.ERROR_GAME, message);
        
        logger.warn("📡 Sent game error: {}", errorMessage);
    }
    
    /**
     * ✅ CORRIGÉ : Envoie résultats finaux avec score entier, temps en secondes, et gagnant
     */
    private void sendFinalResults() {
        Map<String, ControllerData> allControllers = gameService.getAllControllers();
        
        JsonObject results = new JsonObject();
        JsonArray controllersArray = new JsonArray();
        
        // ✅ CORRECTION : Trouver le gagnant
        String winnerId = findWinner(allControllers);
        double winnerScore = winnerId != null ? allControllers.get(winnerId).getFinalScore() : 0.0;
        
        for (ControllerData data : allControllers.values()) {
            JsonObject controllerResult = new JsonObject()
                .put("controllerId", data.controllerId)
                // ✅ CORRECTION 1 : Score entier (arrondi)
                .put("finalScore", Math.round(data.getFinalScore()))
                // ✅ CORRECTION 2 : Temps en secondes avec format "X.XXXs"
                .put("totalTime", String.format("%.3fs", data.getTotalGameTime() / 1000.0))
                // ✅ CORRECTION 3 : finalPosition = vrai ranking (1, 2, 3...)
                .put("finalPosition", data.getFinalPosition())
                // ✅ NOUVEAU : Informations détaillées de progression
                .put("completedRounds", data.getCompletedSequences())
                .put("totalMoves", data.getTotalMoves())
                // ✅ CORRECTION 4 : Indiquer si c'est le gagnant
                .put("isWinner", data.controllerId.equals(winnerId));
            
            controllersArray.add(controllerResult);
        }
        
        results.put("controllers", controllersArray)
               // ✅ CORRECTION 5 : Utiliser le nouveau getter getTotalRoundsPlayed()
               .put("totalRounds", gameService.getTotalRoundsPlayed())
               // ✅ CORRECTION 6 : Ajouter info du gagnant
               .put("winner", winnerId != null ? winnerId : "No winner")
               .put("winnerScore", Math.round(winnerScore))
               .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.GAME_RESULTS_FINAL, results);
        
        logger.info("📡 Sent final results for {} controllers - Winner: {} with score: {}", 
            allControllers.size(), winnerId, Math.round(winnerScore));
    }
    
    /**
     * ✅ NOUVEAU : Trouve le gagnant avec le meilleur score
     */
    private String findWinner(Map<String, ControllerData> controllers) {
        String winner = null;
        double bestScore = -1.0;
        
        for (ControllerData data : controllers.values()) {
            if (data.getFinalScore() > bestScore) {
                bestScore = data.getFinalScore();
                winner = data.controllerId;
            }
        }
        
        return winner;
    }
    

    
    /**
     * Publier un message MQTT - Version avec debug
     */
    private void publishMessage(String topic, JsonObject message) {
        logger.info("🔍 Attempting to publish to topic: '{}'", topic);
        logger.info("🔍 Message content: {}", message.encode());
        
        if (mqttClient == null) {
            logger.error("❌ mqttClient is NULL!");
            return;
        }
        
        if (!mqttClient.isConnected()) {
            logger.error("❌ MQTT client not connected!");
            return;
        }
        
        try {
            mqttClient.publish(topic, 
                io.vertx.core.buffer.Buffer.buffer(message.encode()), 
                MqttQoS.AT_LEAST_ONCE, 
                false, 
                false,
                result -> {
                    if (result.succeeded()) {
                        logger.info("✅ Message successfully published to: '{}'", topic);
                    } else {
                        logger.error("❌ Failed to publish to '{}': {}", topic, result.cause().getMessage());
                    }
                });
                
        } catch (Exception e) {
            logger.error("❌ Exception during publish: {}", e.getMessage());
        }
    }
    
    // ========== MÉTHODES APPELÉES PAR GAMESERVICE ==========
    
    /**
     * Méthode appelée par GameService pour envoyer la séquence
     */
    public void notifySequenceToControllers(List<Color> sequence, Set<String> activeControllers, int timeout, long cumulativeTime) {
        sendSequenceToControllers(sequence, activeControllers, timeout, cumulativeTime);
    }
    
    /**
     * ✅ NOUVEAU : Méthode pour envoyer séquence sans temps global (chaque joueur gère son timer)
     */
    public void notifySequenceToControllersWithoutTime(List<Color> sequence, Set<String> activeControllers, int timeout) {
        sendSequenceToControllersIndividual(sequence, activeControllers, timeout);
    }
    
    /**
     * ✅ CORRIGÉ : Méthode appelée par GameService pour notifier élimination avec score entier
     */
    public void notifyControllerEliminated(String controllerId, String reason, double finalScore) {
        JsonObject message = new JsonObject()
            .put("eliminated", true)
            .put("reason", reason)
            // ✅ CORRECTION : Score entier
            .put("finalScore", Math.round(finalScore))
            .put("timestamp", System.currentTimeMillis());
        
        String topic = MqttTopics.getControllerFeedbackTopic(controllerId);
        publishMessage(topic, message);
        
        logger.info("📡 Notified elimination: {} - {} (Score: {})", 
            controllerId, reason, Math.round(finalScore));
    }
    
    /**
     * Méthode appelée par GameService pour notifier fin de jeu
     */
    public void notifyGameFinished() {
        sendFinalResults();
        sendGameStatus("FINISHED", List.copyOf(gameService.getActiveControllers()));
    }
}