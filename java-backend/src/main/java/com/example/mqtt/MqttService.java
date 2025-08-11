package com.example.mqtt;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import io.netty.handler.codec.mqtt.MqttQoS;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;
import io.vertx.mqtt.MqttClient;
import java.time.Instant;
import java.util.List;

/**
 * MQTT Service layer for Simon Game - Cleaned Version
 * Handles all essential MQTT publishing operations
 * Keeps original methods + essential Simon Game methods only
 */
public class MqttService {
    private final MqttClient mqttClient;
    private static final Logger logger = LoggerFactory.getLogger(MqttService.class);
    final String mqttMessagePrefix = System.getenv("MQTT_MESSAGE_PREFIX") != null ? System.getenv("MQTT_MESSAGE_PREFIX") : "test/";

    public MqttService(MqttClient mqttClient) {
        this.mqttClient = mqttClient;
    }

    // ========== ORIGINAL METHODS (KEPT UNCHANGED) ==========
    
    public void publishGameStart() {
        JsonObject data = new JsonObject().put("action", "start");
        mqttClient.publish(mqttMessagePrefix + "simon/game/start", data.toBuffer(), MqttQoS.AT_MOST_ONCE, false, false);
        logger.info("📡 MQTT published game start: {}", data);
    }

    public void publishGameStop() {
        JsonObject data = new JsonObject().put("action", "stop");
        mqttClient.publish(mqttMessagePrefix + "simon/game/stop", data.toBuffer(), MqttQoS.AT_MOST_ONCE, false, false);
        logger.info("📡 MQTT published game stop: {}", data);
    }

    public void publishObjectCreated(String name) {
        JsonObject data = new JsonObject().put("name", name);
        mqttClient.publish(mqttMessagePrefix + "simon/game/object/created", data.toBuffer(), MqttQoS.AT_MOST_ONCE, false, false);
        logger.info("📡 MQTT published object created: {}", data);
    }

    public void publishDemoMessage(String message) {
        JsonObject data = new JsonObject().put("message", message);
        mqttClient.publish(mqttMessagePrefix + "demo/message", data.toBuffer(), MqttQoS.AT_MOST_ONCE, false, false);
        logger.info("📡 MQTT published demo message: {}", data);
    }

    // ========== ESSENTIAL SIMON GAME METHODS ==========
    
    /**
     * Private helper to publish message with QoS and retain settings
     */
    private void publishMessage(String topic, JsonObject message, MqttQoS qos, boolean retain) {
        mqttClient.publish(topic, message.toBuffer(), qos, false, retain);
        logger.debug("📡 MQTT Published to {}: {}", topic, message.encode());
    }

    private void publishMessage(String topic, JsonObject message, MqttQoS qos) {
        publishMessage(topic, message, qos, false);
    }

    // ========== CORE GAME METHODS ==========

    /**
     * Publishes current game status to all clients
     */
    public void publishGameStatus(String gameId, String state, int totalPlayers, 
            int activePlayers, int currentRound) {
        JsonObject message = new JsonObject()
            .put("gameId", gameId)
            .put("state", state)
            .put("totalPlayers", totalPlayers)
            .put("activePlayers", activePlayers)
            .put("currentRound", currentRound)
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.GAME_STATUS, message, MqttQoS.AT_LEAST_ONCE, true);
        logger.info("🎮 Game status published: {} - Round {}, Players: {}/{}", 
            state, currentRound, activePlayers, totalPlayers);
    }

    /**
     * Publishes game sequence for current round
     */
    public void publishGameSequence(String gameId, int round, List<String> sequence, int displaySpeed) {
        publishGameSequence(gameId, round, sequence, displaySpeed, null);
    }
    
    /**
     * Publishes game sequence for current round with active players filter
     */
    public void publishGameSequence(String gameId, int round, List<String> sequence, int displaySpeed, List<String> activePlayers) {
        JsonObject message = new JsonObject()
            .put("gameId", gameId)
            .put("round", round)
            .put("sequence", new JsonArray(sequence))
            .put("displaySpeed", displaySpeed)
            .put("timestamp", Instant.now().toString());
            
        // Add active players list if provided
        if (activePlayers != null && !activePlayers.isEmpty()) {
            message.put("activePlayers", new JsonArray(activePlayers));
            logger.info("🎯 Publishing sequence to {} active players: {}", activePlayers.size(), activePlayers);
        } else {
            logger.info("📤 Publishing sequence to all players (no active players filter)");
        }
            
        publishMessage(MqttTopics.GAME_SEQUENCE, message, MqttQoS.EXACTLY_ONCE);
        logger.info("🔄 Game sequence published: Round {} - {}", round, sequence);
    }

    /**
     * Publishes timer updates for memorization/input phases
     */
    public void publishGameTimer(String gameId, int seconds, String type) {
        JsonObject message = new JsonObject()
            .put("gameId", gameId)
            .put("seconds", seconds)
            .put("type", type) // "memorization", "input", "countdown"
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.GAME_TIMER, message, MqttQoS.AT_MOST_ONCE);
        logger.debug("⏰ Timer published: {} - {}s", type, seconds);
    }

    /**
     * Publishes round results - SIMPLIFIED VERSION
     */
    public void publishRoundResults(String gameId, int round, List<String> eliminated, 
            List<String> remaining, String roundWinner) {
        JsonObject message = new JsonObject()
            .put("gameId", gameId)
            .put("round", round)
            .put("eliminated", new JsonArray(eliminated))
            .put("remaining", new JsonArray(remaining))
            .put("roundWinner", roundWinner)
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.GAME_RESULTS_ROUND, message, MqttQoS.AT_LEAST_ONCE);
        logger.info("📊 Round {} results published: Winner: {}, Eliminated: {}", 
            round, roundWinner, eliminated.size());
    }

    /**
     * Publishes final game results - SIMPLIFIED VERSION
     */
    public void publishFinalResults(String gameId, String winner, int totalRounds) {
        JsonObject message = new JsonObject()
            .put("gameId", gameId)
            .put("winner", winner)
            .put("totalRounds", totalRounds)
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.GAME_RESULTS_FINAL, message, MqttQoS.AT_LEAST_ONCE);
        logger.info("🏆 Final results published: Winner: {} after {} rounds", winner, totalRounds);
    }

    /**
     * Publishes current players list
     */
    public void publishPlayersList(String gameId, List<JsonObject> players) {
        JsonObject message = new JsonObject()
            .put("gameId", gameId)
            .put("players", new JsonArray(players))
            .put("totalPlayers", players.size())
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.GAME_PLAYERS_LIST, message, MqttQoS.AT_LEAST_ONCE, true);
        logger.info("👥 Players list published: {} players", players.size());
    }

    // ========== PLAYER METHODS ==========

    /**
     * Publishes individual player status (UNIFIED - replaces connection status)
     */
    public void publishPlayerStatus(String playerId, String gameId, String status, String username) {
        JsonObject message = new JsonObject()
            .put("playerId", playerId)
            .put("gameId", gameId)
            .put("status", status) // "connected", "disconnected", "active", "eliminated"
            .put("username", username)
            .put("timestamp", Instant.now().toString());
            
        String topic = MqttTopics.getPlayerStatusTopic(playerId);
        publishMessage(topic, message, MqttQoS.AT_LEAST_ONCE, true);
        logger.info("👤 Player {} status published: {}", username, status);
    }

    /**
     * Publishes feedback to individual player
     */
    public void publishPlayerFeedback(String playerId, String gameId, String type, 
            String message, int position, int round) {
        JsonObject feedbackMessage = new JsonObject()
            .put("playerId", playerId)
            .put("gameId", gameId)
            .put("type", type) // "correct", "incorrect", "eliminated", "timeout"
            .put("message", message)
            .put("position", position)
            .put("round", round)
            .put("timestamp", Instant.now().toString());
            
        String topic = MqttTopics.getPlayerFeedbackTopic(playerId);
        publishMessage(topic, feedbackMessage, MqttQoS.AT_LEAST_ONCE);
        logger.info("💬 Player {} feedback: {} - {}", playerId, type, message);
    }

    // ========== AUTH PUBLISHING METHODS ==========

    public void publishAuthLoginResponse(JsonObject response) {
        publishMessage(MqttTopics.AUTH_LOGIN_RESPONSE, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[AUTH] Published login response: {}", response.encode());
    }
    
    public void publishAuthLoginResponseToController(JsonObject response, String controllerId) {
        String personalizedTopic = MqttTopics.AUTH_LOGIN_RESPONSE + "/" + controllerId;
        publishMessage(personalizedTopic, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[AUTH] Published personalized login response to {}: {}", personalizedTopic, response.encode());
    }

    public void publishAuthRegisterResponse(JsonObject response) {
        publishMessage(MqttTopics.AUTH_REGISTER_RESPONSE, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[AUTH] Published register response: {}", response.encode());
    }
    
    public void publishAuthRegisterResponseToController(JsonObject response, String controllerId) {
        String personalizedTopic = MqttTopics.AUTH_REGISTER_RESPONSE + "/" + controllerId;
        publishMessage(personalizedTopic, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[AUTH] Published personalized register response to {}: {}", personalizedTopic, response.encode());
    }

    // Lobby/session responses
    public void publishLobbyJoinResponse(JsonObject response) {
        publishMessage(MqttTopics.LOBBY_SESSION_JOIN_RESPONSE, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[LOBBY] Published join response: {}", response.encode());
    }
    
    public void publishLobbyJoinResponseToController(JsonObject response, String controllerId) {
        String personalizedTopic = MqttTopics.LOBBY_SESSION_JOIN_RESPONSE + "/" + controllerId;
        publishMessage(personalizedTopic, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[LOBBY] Published personalized join response to {}: {}", personalizedTopic, response.encode());
    }
    
    public void publishLobbyReadyResponse(JsonObject response) {
        publishMessage(MqttTopics.LOBBY_SESSION_READY_RESPONSE, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[LOBBY] Published ready response: {}", response.encode());
    }
    
    public void publishLobbyReadyResponseToController(JsonObject response, String controllerId) {
        String personalizedTopic = MqttTopics.LOBBY_SESSION_READY_RESPONSE + "/" + controllerId;
        publishMessage(personalizedTopic, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("[LOBBY] Published personalized ready response to {}: {}", personalizedTopic, response.encode());
    }
    
    public void publishLobbyResetResponse(JsonObject response) {
        publishMessage(MqttTopics.LOBBY_SESSION_RESET_RESPONSE, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("📡 Lobby reset response published: {}", response.encode());
    }

    public void publishLobbyLeaveResponse(JsonObject response) {
        publishMessage(MqttTopics.LOBBY_SESSION_LEAVE_RESPONSE, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("📡 Lobby leave response published: {}", response.encode());
    }
    
    public void publishLobbyLeaveResponseToController(JsonObject response, String controllerId) {
        String personalizedTopic = MqttTopics.LOBBY_SESSION_LEAVE_RESPONSE + "/" + controllerId;
        publishMessage(personalizedTopic, response, MqttQoS.AT_LEAST_ONCE);
        logger.info("📡 Lobby leave response published to {}: {}", personalizedTopic, response.encode());
    }
    
    // ========== AVATAR PUBLISHING METHODS ==========
    
    /**
     * Publie la liste des avatars disponibles via MQTT
     */
    public void publishAvailableAvatars(JsonObject avatarsData) {
        publishMessage(MqttTopics.AVATAR_RESPONSE, avatarsData, MqttQoS.AT_LEAST_ONCE);
        logger.info("🎨 Published available avatars via MQTT: {} avatars", 
                   avatarsData.getJsonArray("avatars", new JsonArray()).size());
    }
    
    /**
     * Publie une mise à jour d'avatar spécifique
     */
    public void publishAvatarUpdate(JsonObject avatarUpdate) {
        publishMessage(MqttTopics.AVATAR_UPDATE, avatarUpdate, MqttQoS.AT_LEAST_ONCE);
        logger.info("🔄 Published avatar update via MQTT: {}", avatarUpdate.encode());
    }

    public void publishLobbySessionUpdate(JsonObject session) {
        publishMessage(MqttTopics.LOBBY_SESSION_UPDATE, session, MqttQoS.AT_LEAST_ONCE, true);
        logger.debug("[LOBBY] Published session update: {}", session.encode());
    }

    public void publishPlayerLeftNotification(JsonObject data) {
        publishMessage(MqttTopics.LOBBY_SESSION_PLAYER_LEFT, data, MqttQoS.AT_LEAST_ONCE);
        logger.info("[LOBBY] Published player left notification: {}", data.getString("username", "Unknown"));
    }

    public void publishPlayerJoinedNotification(JsonObject data) {
        publishMessage(MqttTopics.LOBBY_SESSION_PLAYER_JOINED, data, MqttQoS.AT_LEAST_ONCE);
        logger.info("[LOBBY] Published player joined notification: {}", data.getString("username", "Unknown"));
    }

    public void publishPlayerReadyNotification(JsonObject data) {
        publishMessage(MqttTopics.LOBBY_SESSION_PLAYER_READY, data, MqttQoS.AT_LEAST_ONCE);
        logger.info("[LOBBY] Published player ready notification: {}", data.getString("username", "Unknown"));
    }

    // ========== CONTROL MESSAGING ==========

    /**
     * Publishes game start control message with requester info
     */
    public void publishGameStartControl(String requestedBy) {
        JsonObject message = new JsonObject()
            .put("action", "start")
            .put("requestedBy", requestedBy)
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.CONTROL_GAME_START, message, MqttQoS.AT_LEAST_ONCE);
        logger.info("▶️ Game start control published by: {}", requestedBy);
    }

    /**
     * Publishes game stop control message
     */
    public void publishGameStopControl(String requestedBy, String reason) {
        JsonObject message = new JsonObject()
            .put("action", "stop")
            .put("requestedBy", requestedBy)
            .put("reason", reason)
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.CONTROL_GAME_STOP, message, MqttQoS.AT_LEAST_ONCE);
        logger.info("⏹️ Game stop control published by: {} - Reason: {}", requestedBy, reason);
    }

    // ========== ERROR HANDLING ==========

    /**
     * Publishes game-level error
     */
    public void publishGameError(String type, String errorMessage, String details) {
        JsonObject message = new JsonObject()
            .put("type", type)
            .put("message", errorMessage)
            .put("details", details)
            .put("timestamp", Instant.now().toString());
            
        publishMessage(MqttTopics.ERROR_GAME, message, MqttQoS.AT_LEAST_ONCE);
        logger.error("❌ Game error published: {} - {}", type, errorMessage);
    }

    /**
     * Publishes player-specific error
     */
    public void publishPlayerError(String playerId, String type, String errorMessage, String details) {
        JsonObject message = new JsonObject()
            .put("type", type)
            .put("message", errorMessage)
            .put("details", details)
            .put("timestamp", Instant.now().toString());
            
        String topic = MqttTopics.getPlayerErrorTopic(playerId);
        publishMessage(topic, message, MqttQoS.AT_LEAST_ONCE);
        logger.error("❌ Player {} error published: {} - {}", playerId, type, errorMessage);
    }
}