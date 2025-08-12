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
 * MQTT Service - Intégration avec GameService
 */
public class MqttService {
    private static final Logger logger = LoggerFactory.getLogger(MqttService.class);
    
    private final PlayerService playerService;
    private final GameService gameService;
    private final MqttClient mqttClient;
    private final Vertx vertx; // Nouveau: référence à Vertx
    
    private final List<String> registeredControllers = new ArrayList<>();
    private final Map<String, Long> controllerLastSeen = new HashMap<>(); // Nouveau: timestamp de dernière activité
    
    // Nouveau: Timer pour nettoyer les contrôleurs inactifs
    private final long CONTROLLER_TIMEOUT = 60000; // 60 secondes au lieu de 10
    
   public MqttService(Vertx vertx, MqttClient mqttClient) {
    this.playerService = PlayerService.getInstance();
    this.playerService.setVertx(vertx);
    this.gameService = new GameService();
    this.mqttClient = mqttClient;
    this.vertx = vertx; // Initialiser vertx
    
    // ✅ AJOUTEZ CETTE LIGNE CRUCIALE :
    this.gameService.setMqttService(this);
    
    // Nouveau: Définir le MqttService dans le GameStateManager
    GameStateManager gameStateManager = GameStateManager.getInstance(vertx);
    gameStateManager.setMqttService(this);
    
    // Nouveau: Démarrer le timer de nettoyage des contrôleurs inactifs
    startControllerCleanupTimer();
    
    // Nouveau: Enregistrer l'EventBus consumer pour les demandes de contrôleurs
    registerEventBusConsumers();
    
    logger.info("🎮 MqttService initialized with GameService integration");
}
    
    /**
     * Handle controller ready message
     */
    public void handleControllerReady(String controllerId, boolean isReady) {
        logger.info("🎮 Controller {} ready status: {}", controllerId, isReady);
        
        // Mettre à jour le statut du joueur dans GameStateManager
        GameStateManager gameStateManager = GameStateManager.getInstance(vertx);
        Integer playerId = gameStateManager.getPlayerForController(controllerId);
        
        if (playerId != null) {
            // Mettre à jour le statut du joueur
            gameStateManager.updatePlayerStatus(playerId, isReady)
                .onSuccess(sessionInfo -> {
                    logger.info("✅ Player {} (controller: {}) status updated to: {}", 
                        playerId, controllerId, isReady ? "READY" : "WAITING");
                    
                    // Publier la mise à jour du lobby
                    publishLobbyUpdate();
                })
                .onFailure(error -> {
                    logger.error("❌ Failed to update player status: {}", error.getMessage());
                });
        } else {
            logger.warn("⚠️ No player found for controller: {}", controllerId);
        }
        
        if (isReady) {
            logger.info("✅ {} is ready to play", controllerId);
            
            // Vérifier si on peut démarrer le jeu automatiquement
            checkAndStartGame();
        } else {
            logger.info("❌ {} is not ready", controllerId);
        }
    }
    
    /**
     * Publier les mises à jour du lobby via MQTT
     */
    private void publishLobbyUpdate() {
        try {
            GameStateManager gameStateManager = GameStateManager.getInstance(vertx);
            JsonObject sessionInfo = gameStateManager.getSessionInfo();
            
            // Publier la liste des joueurs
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
     */
    public void handleControllerRegister(String controllerId, boolean register) {
        if (register) {
            // Mettre à jour le timestamp de dernière activité
            controllerLastSeen.put(controllerId, System.currentTimeMillis());
            
            // Ajouter seulement si pas déjà présent
            if (!registeredControllers.contains(controllerId)) {
                playerService.addControllers(controllerId);
                registeredControllers.add(controllerId);
                logger.info("🎮 {} has registered (Total: {})", controllerId, registeredControllers.size());
                
                // Envoyer confirmation d'enregistrement
                sendRegistrationConfirmation(controllerId, true);
                
                // Publier la liste mise à jour des contrôleurs
                publishControllerListUpdate();
            } else {
                // Mettre à jour le timestamp même si déjà enregistré
                logger.debug("🎮 {} already registered, updating timestamp", controllerId);
            }
            
            checkAndStartGame();
            
        } else {
            // Déconnexion explicite - supprimer immédiatement
            logger.info("🔌 Explicit disconnect received from: {}", controllerId);
            removeController(controllerId);
        }
    }
    
    /**
     * Nouveau: Gérer les messages de heartbeat
     */
    public void handleControllerHeartbeat(String controllerId) {
        // Mettre à jour le timestamp de dernière activité
        controllerLastSeen.put(controllerId, System.currentTimeMillis());
        logger.debug("💓 Heartbeat received from: {}", controllerId);
    }
    
    /**
     * Nouveau: Supprimer un contrôleur proprement
     */
    private void removeController(String controllerId) {
        playerService.removeControllers(controllerId);
        registeredControllers.remove(controllerId);
        controllerLastSeen.remove(controllerId);
        
        logger.info("🔌 {} has disconnected (Total: {})", controllerId, registeredControllers.size());
        
        // Envoyer confirmation de déconnexion
        sendRegistrationConfirmation(controllerId, false);
        
        // Publier la liste mise à jour des contrôleurs
        publishControllerListUpdate();
    }
    
    /**
     * Nouveau: Timer de nettoyage des contrôleurs inactifs
     */
    private void startControllerCleanupTimer() {
        vertx.setPeriodic(30000, timerId -> { // Vérifier toutes les 30 secondes au lieu de 5
            long currentTime = System.currentTimeMillis();
            List<String> inactiveControllers = new ArrayList<>();
            
            for (Map.Entry<String, Long> entry : controllerLastSeen.entrySet()) {
                String controllerId = entry.getKey();
                long lastSeen = entry.getValue();
                
                // Seulement supprimer si vraiment inactif pendant longtemps
                if (currentTime - lastSeen > CONTROLLER_TIMEOUT) {
                    inactiveControllers.add(controllerId);
                    logger.warn("⏰ Controller {} inactive for {} seconds, marking for removal", 
                        controllerId, (currentTime - lastSeen) / 1000);
                }
            }
            
            // Supprimer les contrôleurs inactifs
            for (String controllerId : inactiveControllers) {
                logger.info("⏰ Removing inactive controller: {}", controllerId);
                removeController(controllerId);
            }
        });
        
        logger.info("⏰ Controller cleanup timer started (timeout: {}ms, check every 30s)", CONTROLLER_TIMEOUT);
    }
    
    /**
     * Nouveau: Enregistrer les EventBus consumers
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
     * Nouveau: Publier la liste mise à jour des contrôleurs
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
        logger.info("🚀 Game start command received with {} controllers", registeredControllers.size());
        
        if (registeredControllers.size() < 2) {
            logger.warn("⚠️ Not enough controllers to start game: {}", registeredControllers.size());
            sendGameError("Not enough controllers (minimum 2 required)");
            return;
        }
        
        // Démarrer le jeu via GameService
        boolean started = gameService.startGame(registeredControllers);
        
        if (started) {
            logger.info("✅ Game started successfully with {} controllers", registeredControllers.size());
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
            if (registeredControllers.size() >= 2) {
                // Auto-démarrage si assez de contrôleurs
               // handleGameStart();
            }
        } else {
            logger.info("❌ Game failed with {} controllers, gamestate: {}", 
                registeredControllers.size(), gameService.getGameState());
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
                // ✅ CORRECTION 3 : finalPosition = nombre de moves réussis
                .put("finalPosition", data.getTotalMoves())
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
     * Publish message to MQTT topic
     */
    public void publishMessage(String topic, JsonObject message) {
        if (mqttClient != null && mqttClient.isConnected()) {
            String payload = message.encode();
            mqttClient.publish(topic, Buffer.buffer(payload), MqttQoS.AT_LEAST_ONCE, false, false, ar -> {
                if (ar.succeeded()) {
                    logger.debug("✅ Published to {}: {}", topic, payload);
                } else {
                    logger.error("❌ Failed to publish to {}: {}", topic, ar.cause().getMessage());
                }
            });
        } else {
            logger.warn("⚠️ MQTT client not connected, cannot publish to {}", topic);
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
    
    /**
     * Nouveau: Obtenir la liste des contrôleurs enregistrés
     */
    public List<String> getRegisteredControllers() {
        return new ArrayList<>(registeredControllers);
    }
    
    /**
     * Nouveau: Obtenir le nombre de contrôleurs enregistrés
     */
    public int getRegisteredControllersCount() {
        return registeredControllers.size();
    }
}