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
    // CORRECTION 1: Utiliser org.slf4j.Logger au lieu de java.util.logging.Logger
    private static final Logger logger = LoggerFactory.getLogger(MqttService.class);
    
    private final PlayerService playerService;
    private final GameService gameService;
    private final MqttClient mqttClient;
    
    // CORRECTION 2: Déclarer la variable registeredControllers manquante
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
        // CORRECTION 3: Utiliser logger.info avec un seul argument formaté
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
            playerService.addControllers(controllerId);
            controllers.add(controllerId);
            registeredControllers.add(controllerId); // Ajouter aussi à registeredControllers
            logger.info("🎮 {} has registered", controllerId);
            checkAndStartGame();
            // Envoyer confirmation d'enregistrement
            sendRegistrationConfirmation(controllerId, true);
            
        } else {
            playerService.removeControllers(controllerId);
            controllers.remove(controllerId);
            registeredControllers.remove(controllerId); // Retirer aussi de registeredControllers
            logger.info("{} has logged out", controllerId);
            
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
            
            // CORRECTION 4: Formater le message en une seule chaîne
            logger.info("🎮 Processing input from {}: {} at position {} ({}ms)", 
                controllerId, color, position, executionTime);
            
            // Traiter l'input via GameService
            InputResult result = gameService.processInput(controllerId, color, position, executionTime);
            
            // Envoyer feedback au contrôleur
            sendInputFeedback(controllerId, result);
            
            // Vérifier l'état du jeu et agir en conséquence
            handleGameStateChange();
            
        } catch (Exception e) {
            // CORRECTION 5: Utiliser logger.error au lieu de logger.error avec 3 paramètres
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
            // CORRECTION 6: Utiliser logger.warn avec formatage correct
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
            // CORRECTION 7: Utiliser logger.error simple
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
                handleGameStart();
            }
        } else {
            // CORRECTION 8: Formater correctement le message de log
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
    public void sendSequenceToControllers(List<Color> sequence, Set<String> activeControllers, int timeout) {
        JsonArray sequenceArray = new JsonArray();
        for (Color color : sequence) {
            sequenceArray.add(color.toString());
        }
        
        JsonObject message = new JsonObject()
            .put("sequence", sequenceArray)
            .put("round", gameService.getCurrentRound())
            .put("timeout", timeout)
            .put("timestamp", System.currentTimeMillis());
        
        // Publier sur le topic global game/sequence
        publishMessage(MqttTopics.GAME_SEQUENCE, message);
        
        // CORRECTION 9: Formater correctement le message de log
        logger.info("📡 Sent sequence to {} controllers via global topic: {} (timeout: {}ms)", 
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
        
        // CORRECTION 10: Utiliser logger.warn simple
        logger.warn("📡 Sent game error: {}", errorMessage);
    }
    
    /**
     * Envoie résultats finaux
     */
    private void sendFinalResults() {
        Map<String, ControllerData> allControllers = gameService.getAllControllers();
        
        JsonObject results = new JsonObject();
        JsonArray controllersArray = new JsonArray();
        
        for (ControllerData data : allControllers.values()) {
            JsonObject controllerResult = new JsonObject()
                .put("controllerId", data.controllerId)
                .put("finalScore", data.getFinalScore())
                .put("totalTime", data.getTotalGameTime())
                .put("finalPosition", data.getCurrentPosition());
            
            controllersArray.add(controllerResult);
        }
        
        results.put("controllers", controllersArray)
               .put("totalRounds", gameService.getCurrentRound())
               .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.GAME_RESULTS_FINAL, results);
        
        logger.info("📡 Sent final results for {} controllers", allControllers.size());
    }
    
    /**
     * Publier un message MQTT
     *//**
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
    public void notifySequenceToControllers(List<Color> sequence, Set<String> activeControllers, int timeout) {
        sendSequenceToControllers(sequence, activeControllers, timeout);
    }
    
    /**
     * Méthode appelée par GameService pour notifier élimination
     */
    public void notifyControllerEliminated(String controllerId, String reason, double finalScore) {
        JsonObject message = new JsonObject()
            .put("eliminated", true)
            .put("reason", reason)
            .put("finalScore", finalScore)
            .put("timestamp", System.currentTimeMillis());
        
        String topic = MqttTopics.getControllerFeedbackTopic(controllerId);
        publishMessage(topic, message);
        
        // CORRECTION 12: Formater correctement le message de log
        
logger.info("📡 Notified elimination: {} - {} (Score: {})", controllerId, reason, String.format("%.2f", finalScore));
    }
    
    /**
     * Méthode appelée par GameService pour notifier fin de jeu
     */
    public void notifyGameFinished() {
        sendFinalResults();
        sendGameStatus("FINISHED", List.copyOf(gameService.getActiveControllers()));
    }
}