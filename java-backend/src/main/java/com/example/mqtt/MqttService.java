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
import java.util.HashMap;
import com.example.game.GameStateManager;
import io.vertx.core.buffer.Buffer;

/**
 * MQTT Service - Intégration avec GameService + Lobby System
 * 🎮 Version mergée : Logique de jeu (Alex) + Système lobby (Ami)
 */
public class MqttService {
    private static final Logger logger = LoggerFactory.getLogger(MqttService.class);
    
    private final PlayerService playerService;
    private final GameService gameService;
    private final MqttClient mqttClient;
    private final Vertx vertx; // Référence à Vertx (ami)
    
    // 🎮 ALEX : Liste pour GameService
    public List<String> controllers = new ArrayList<>();
    
    // 🔵 AMI : Système de connexion avancé
    private final List<String> registeredControllers = new ArrayList<>();
    private final Map<String, Long> controllerLastSeen = new HashMap<>();
    private final long CONTROLLER_TIMEOUT = 60000; // 60 secondes
    
    public MqttService(Vertx vertx, MqttClient mqttClient) {
        this.playerService = PlayerService.getInstance();
        this.playerService.setVertx(vertx);
        this.gameService = new GameService();
        this.mqttClient = mqttClient;
        this.vertx = vertx; // Initialiser vertx
        
        // ✅ ALEX : Ligne cruciale pour GameService
        this.gameService.setMqttService(this);
        
        // 🔵 AMI : Intégration GameStateManager
        GameStateManager gameStateManager = GameStateManager.getInstance(vertx);
        gameStateManager.setMqttService(this);
        
        // ✅ NOUVEAU : Connecter GameService à GameStateManager
        this.gameService.setGameStateManager(gameStateManager);
        
        // 🔵 AMI : Démarrer systèmes avancés
        startControllerCleanupTimer();
        registerEventBusConsumers();
        
        logger.info("🎮 MqttService initialized with GameService integration + Lobby system + GameStateManager sync");
    }
    
    /**
     * Handle controller ready message
     * 🔵 AMI : Version avec GameStateManager + 🎮 ALEX : checkAndStartGame
     */
    public void handleControllerReady(String controllerId, boolean isReady) {
        logger.info("🎮 Controller {} ready status: {}", controllerId, isReady);
        
        // 🔵 AMI : Mettre à jour le statut du joueur dans GameStateManager
        GameStateManager gameStateManager = GameStateManager.getInstance(vertx);
        Integer playerId = gameStateManager.getPlayerForController(controllerId);
        
        if (playerId != null) {
            gameStateManager.updatePlayerStatus(playerId, isReady)
                .onSuccess(sessionInfo -> {
                    logger.info("✅ Player {} (controller: {}) status updated to: {}", 
                        playerId, controllerId, isReady ? "READY" : "WAITING");
                    publishLobbyUpdate();
                })
                .onFailure(error -> {
                    logger.error("❌ Failed to update player status: {}", error.getMessage());
                });
        } else {
            logger.warn("⚠️ No player found for controller: {}", controllerId);
        }
        
        // 🎮 ALEX : Logique de démarrage automatique
        if (isReady) {
            logger.info("✅ {} is ready to play", controllerId);
            checkAndStartGame();
        } else {
            logger.info("❌ {} is not ready", controllerId);
        }
    }
    
    /**
     * 🔵 AMI : Publier les mises à jour du lobby via MQTT
     */
    private void publishLobbyUpdate() {
        try {
            GameStateManager gameStateManager = GameStateManager.getInstance(vertx);
            JsonObject sessionInfo = gameStateManager.getSessionInfo();
            
            JsonObject playerUpdate = new JsonObject()
                .put("type", "player_list_update")
                .put("players", sessionInfo.getJsonArray("players"))
                .put("playerCount", sessionInfo.getInteger("playerCount"))
                .put("timestamp", System.currentTimeMillis());
            
            publishMessage("group-53/lobby/players", playerUpdate);
            
            logger.debug("📡 Published lobby update: {} players", 
                sessionInfo.getInteger("playerCount"));
                
        } catch (Exception e) {
            logger.error("❌ Error publishing lobby update: {}", e.getMessage());
        }
    }

    /**
     * Handle controller register message
     * 🔵 AMI : Système avancé + 🎮 ALEX : Synchronisation avec controllers list
     */
    public void handleControllerRegister(String controllerId, boolean register) {
        if (register) {
            // 🔵 AMI : Mettre à jour le timestamp de dernière activité
            controllerLastSeen.put(controllerId, System.currentTimeMillis());
            
            // Ajouter seulement si pas déjà présent
            if (!registeredControllers.contains(controllerId)) {
                // 🔵 AMI : Enregistrement standard
                playerService.addControllers(controllerId);
                registeredControllers.add(controllerId);
                
                // 🎮 ALEX : Synchroniser avec ta liste controllers
                controllers.add(controllerId);
                
                logger.info("🎮 {} has registered (Total: {})", controllerId, registeredControllers.size());
                
                // 🔵 AMI : Système lobby
                sendRegistrationConfirmation(controllerId, true);
                publishControllerListUpdate();
            } else {
                logger.debug("🎮 {} already registered, updating timestamp", controllerId);
            }
            
            // 🎮 ALEX : Vérification démarrage automatique
            checkAndStartGame();
            
        } else {
            logger.info("🔌 Explicit disconnect received from: {}", controllerId);
            removeController(controllerId);
        }
    }
    
    /**
     * 🔵 AMI : Gérer les messages de heartbeat
     */
    public void handleControllerHeartbeat(String controllerId) {
        controllerLastSeen.put(controllerId, System.currentTimeMillis());
        logger.debug("💓 Heartbeat received from: {}", controllerId);
    }
    
    /**
     * 🔵 AMI : Supprimer un contrôleur proprement + 🎮 ALEX : Sync controllers
     */
    private void removeController(String controllerId) {
        // 🔵 AMI : Nettoyage standard
        playerService.removeControllers(controllerId);
        registeredControllers.remove(controllerId);
        controllerLastSeen.remove(controllerId);
        
        // 🎮 ALEX : Synchroniser avec ta liste
        controllers.remove(controllerId);
        
        logger.info("🔌 {} has disconnected (Total: {})", controllerId, registeredControllers.size());
        
        // 🔵 AMI : Notifications lobby
        sendRegistrationConfirmation(controllerId, false);
        publishControllerListUpdate();
    }
    
    /**
     * 🔵 AMI : Timer de nettoyage des contrôleurs inactifs
     */
    private void startControllerCleanupTimer() {
        vertx.setPeriodic(30000, timerId -> {
            long currentTime = System.currentTimeMillis();
            List<String> inactiveControllers = new ArrayList<>();
            
            for (Map.Entry<String, Long> entry : controllerLastSeen.entrySet()) {
                String controllerId = entry.getKey();
                long lastSeen = entry.getValue();
                
                if (currentTime - lastSeen > CONTROLLER_TIMEOUT) {
                    inactiveControllers.add(controllerId);
                    logger.warn("⏰ Controller {} inactive for {} seconds, marking for removal", 
                        controllerId, (currentTime - lastSeen) / 1000);
                }
            }
            
            for (String controllerId : inactiveControllers) {
                logger.info("⏰ Removing inactive controller: {}", controllerId);
                removeController(controllerId);
            }
        });
        
        logger.info("⏰ Controller cleanup timer started (timeout: {}ms, check every 30s)", CONTROLLER_TIMEOUT);
    }
    
    /**
     * 🔵 AMI : Enregistrer les EventBus consumers
     */
    private void registerEventBusConsumers() {
        // Consumer pour obtenir la liste des contrôleurs
        vertx.eventBus().consumer("mqtt.getControllers", message -> {
            JsonObject response = new JsonObject()
                .put("controllers", new JsonArray(registeredControllers))
                .put("count", registeredControllers.size())
                .put("timestamp", System.currentTimeMillis());
            
            message.reply(response);
            logger.debug("📡 EventBus: Sent controller list ({})", registeredControllers.size());
        });
        
        // Consumer pour les demandes de contrôleurs
        vertx.eventBus().consumer("player.controllers.request", message -> {
            logger.info("📡 Received controllers request via EventBus");
            List<String> controllers = getRegisteredControllers();
            message.reply(new JsonObject().put("controllers", new JsonArray(controllers)));
        });
        
        // Consumer pour démarrer le jeu
        vertx.eventBus().consumer("mqtt.game.start", message -> {
            logger.info("🎮 Received game start request via EventBus");
            try {
                handleGameStart();
                message.reply(new JsonObject().put("success", true).put("message", "Game started"));
            } catch (Exception e) {
                logger.error("❌ Error starting game: {}", e.getMessage());
                message.fail(500, "Failed to start game: " + e.getMessage());
            }
        });
        
        logger.info("📡 EventBus consumers registered");
    }
    
    /**
     * 🔵 AMI : Publier la liste mise à jour des contrôleurs
     */
    private void publishControllerListUpdate() {
        JsonObject message = new JsonObject()
            .put("type", "controller_list_update")
            .put("controllers", new JsonArray(registeredControllers))
            .put("count", registeredControllers.size())
            .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.CONNECTION_STATUS, message);
        
        logger.info("📡 Published controller list update: {} controllers", registeredControllers.size());
    }
    
    /**
     * 🎮 ALEX : Handle controller input (unchanged - ta logique complète)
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
     * 🎮 ALEX : Handle game start command (ta logique avec controllers)
     */
    public void handleGameStart() {
        logger.info("🚀 Game start command received with {} controllers", controllers.size());
        
        if (controllers.size() < 2) {
            logger.warn("⚠️ Not enough controllers to start game: {}", controllers.size());
            sendGameError("Not enough controllers (minimum 2 required)");
            return;
        }
        
        // 🎮 ALEX : Démarrer le jeu via GameService avec TA liste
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
     * 🎮 ALEX : Handle game stop command (unchanged)
     */
    public void handleGameStop() {
        logger.info("🛑 Game stop command received");
        
        gameService.resetGame();
        sendGameStatus("WAITING", List.of());
    }
    
    /**
     * 🎮 ALEX : Vérifier et démarrer automatiquement le jeu (ta logique)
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
     * 🎮 ALEX : Gérer les changements d'état du jeu (unchanged)
     */
    private void handleGameStateChange() {
        GameState currentState = gameService.getGameState();
        
        switch (currentState) {
            case FINISHED:
                sendFinalResults();
                break;
            case PLAYING:
                break;
            default:
                break;
        }
    }
    
    // ========== MÉTHODES D'ENVOI MQTT ==========
    
    /**
     * 🔵 AMI : Envoie confirmation d'enregistrement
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
     * 🎮 ALEX : Envoie feedback sur l'input (unchanged)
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
     * 🎮 ALEX : Envoie séquence avec cumulativeTime (ta version avancée)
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
            .put("cumulativeTime", cumulativeTime)  // ✅ Ta logique avancée
            .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.GAME_SEQUENCE, message);
        
        logger.info("📡 Sent sequence to {} controllers via global topic: {} (timeout: {}ms, cumulative: {}ms)", 
            activeControllers.size(), sequence, timeout, cumulativeTime);
    }
    
    /**
     * 🎮 ALEX : Envoie séquence sans temps global (ta méthode unique)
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
            .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.GAME_SEQUENCE, message);
        
        logger.info("📡 Sent sequence to {} controllers (individual timers): {} (timeout: {}ms)", 
            activeControllers.size(), sequence, timeout);
    }
    
    /**
     * 🎮 ALEX : Envoie statut du jeu (unchanged)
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
     * 🎮 ALEX : Envoie erreur de jeu (unchanged)
     */
    private void sendGameError(String errorMessage) {
        JsonObject message = new JsonObject()
            .put("error", errorMessage)
            .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.ERROR_GAME, message);
        
        logger.warn("📡 Sent game error: {}", errorMessage);
    }
    
    /**
     * 🎮 ALEX : Envoie résultats finaux (ta version avec détails avancés)
     */
    private void sendFinalResults() {
        Map<String, ControllerData> allControllers = gameService.getAllControllers();
        
        JsonObject results = new JsonObject();
        JsonArray controllersArray = new JsonArray();
        
        String winnerId = findWinner(allControllers);
        double winnerScore = winnerId != null ? allControllers.get(winnerId).getFinalScore() : 0.0;
        
        for (ControllerData data : allControllers.values()) {
            JsonObject controllerResult = new JsonObject()
                .put("controllerId", data.controllerId)
                .put("finalScore", Math.round(data.getFinalScore()))
                .put("totalTime", String.format("%.3fs", data.getTotalGameTime() / 1000.0))
                // 🎮 ALEX : Tes métriques détaillées
                .put("finalPosition", data.getFinalPosition())
                .put("completedRounds", data.getCompletedSequences())
                .put("totalMoves", data.getTotalMoves())
                .put("isWinner", data.controllerId.equals(winnerId));
            
            controllersArray.add(controllerResult);
        }
        
        results.put("controllers", controllersArray)
               .put("totalRounds", gameService.getTotalRoundsPlayed())
               .put("winner", winnerId != null ? winnerId : "No winner")
               .put("winnerScore", Math.round(winnerScore))
               .put("timestamp", System.currentTimeMillis());
        
        publishMessage(MqttTopics.GAME_RESULTS_FINAL, results);
        
        logger.info("📡 Sent final results for {} controllers - Winner: {} with score: {}", 
            allControllers.size(), winnerId, Math.round(winnerScore));
    }
    
    /**
     * 🎮 ALEX : Trouve le gagnant avec le meilleur score (unchanged)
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
     * 🎮 ALEX : Publier un message MQTT - Version avec debug (ta version détaillée)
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
     * 🎮 ALEX : Méthode appelée par GameService (avec cumulativeTime)
     */
    public void notifySequenceToControllers(List<Color> sequence, Set<String> activeControllers, int timeout, long cumulativeTime) {
        sendSequenceToControllers(sequence, activeControllers, timeout, cumulativeTime);
    }
    
    /**
     * 🎮 ALEX : Méthode pour envoyer séquence sans temps global (ta méthode unique)
     */
    public void notifySequenceToControllersWithoutTime(List<Color> sequence, Set<String> activeControllers, int timeout) {
        sendSequenceToControllersIndividual(sequence, activeControllers, timeout);
    }
    
    /**
     * 🎮 ALEX : Méthode appelée par GameService pour notifier élimination (unchanged)
     */
    public void notifyControllerEliminated(String controllerId, String reason, double finalScore) {
        JsonObject message = new JsonObject()
            .put("eliminated", true)
            .put("reason", reason)
            .put("finalScore", Math.round(finalScore))
            .put("timestamp", System.currentTimeMillis());
        
        String topic = MqttTopics.getControllerFeedbackTopic(controllerId);
        publishMessage(topic, message);
        
        logger.info("📡 Notified elimination: {} - {} (Score: {})", 
            controllerId, reason, Math.round(finalScore));
    }
    
    /**
     * 🎮 ALEX : Méthode appelée par GameService pour notifier fin de jeu (unchanged)
     */
    public void notifyGameFinished() {
        sendFinalResults();
        sendGameStatus("FINISHED", List.copyOf(gameService.getActiveControllers()));
    }
    
    /**
     * 🔵 AMI : Obtenir la liste des contrôleurs enregistrés
     */
    public List<String> getRegisteredControllers() {
        return new ArrayList<>(registeredControllers);
    }
    
    /**
     * 🔵 AMI : Obtenir le nombre de contrôleurs enregistrés
     */
    public int getRegisteredControllersCount() {
        return registeredControllers.size();
    }
    
    /**
     * 🔵 AMI : Méthode publique pour publier des messages MQTT depuis GameStateManager
     */
    public void publishLobbyMessage(String topic, JsonObject message) {
        publishMessage(topic, message);
    }
}