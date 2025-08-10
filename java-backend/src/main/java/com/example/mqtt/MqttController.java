package com.example.mqtt;

import java.util.Map;
import java.util.HashMap;
import java.util.Set;
import java.util.HashSet;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import io.vertx.core.Vertx;
import com.example.game.GameStateManager;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.json.JsonObject;
import io.vertx.mqtt.MqttClient;
import com.example.player.PlayerService;

/**
 * Main MQTT Controller for Simon Game - Cleaned Version
 * Keeps original functionality + essential Simon Game features only
 * Handles bidirectional communication between MQTT and EventBus
 */
public class MqttController {
    private static final Logger logger = LoggerFactory.getLogger(MqttController.class);
    private final MqttService mqttService;
    private final MqttClient mqttClient;
    private final EventBus eventBus;
    private final Vertx vertx;
    final String mqttMessagePrefix = System.getenv("MQTT_MESSAGE_PREFIX") != null ? System.getenv("MQTT_MESSAGE_PREFIX") : "group-53/";

    // Connection tracking for players
    private final Map<String, String> connectedPlayers = new ConcurrentHashMap<>(); // clientId -> playerId
    private final Map<String, Long> lastHeartbeat = new ConcurrentHashMap<>(); // playerId -> timestamp

    public MqttController(MqttClient mqttClient, Vertx vertx) {
        this.mqttClient = mqttClient;
        this.mqttService = new MqttService(mqttClient);
        this.eventBus = vertx.eventBus();
        this.vertx = vertx;
        
        // Setup connection monitoring - SIMPLIFIED (every 3 minutes instead of 30s)
        setupHeartbeatMonitoring(vertx);
    }

    // ========== ORIGINAL EVENT BUS CONSUMERS (KEPT UNCHANGED) ==========
    
    public void registerEventBusConsumers() {
        // Original consumers
        this.eventBus.consumer("game.start", msg -> {
            logger.info("Message received via EventBus: 'game.start'");
            mqttService.publishGameStart();
        });

        this.eventBus.consumer("game.stop", msg -> {
            logger.info("Message received via EventBus: 'game.stop'");
            mqttService.publishGameStop();
        });

        this.eventBus.consumer("object.created", msg -> {
            logger.info("Message received via EventBus: 'object.created'");
            mqttService.publishObjectCreated(msg.body().toString());
        });

        this.eventBus.consumer("mqtt.demo.message", msg -> {
            logger.info("Message received via EventBus: 'mqtt.message'");
            mqttService.publishDemoMessage(msg.body().toString());
        });

        // ========== ESSENTIAL SIMON GAME EVENT BUS CONSUMERS ==========
        
        // Core game state events
        eventBus.consumer("simon.game.status", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishGameStatus(
                data.getString("gameId"),
                data.getString("state"),
                data.getInteger("totalPlayers"),
                data.getInteger("activePlayers"),
                data.getInteger("currentRound")
            );
        });

        eventBus.consumer("simon.game.sequence", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishGameSequence(
                data.getString("gameId"),
                data.getInteger("round"),
                data.getJsonArray("sequence").getList(),
                data.getInteger("displaySpeed", 1000)
            );
        });

        eventBus.consumer("simon.game.timer", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishGameTimer(
                data.getString("gameId"),
                data.getInteger("seconds"),
                data.getString("type")
            );
        });

        // Results events - SIMPLIFIED SIGNATURES
        eventBus.consumer("simon.round.results", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishRoundResults(
                data.getString("gameId"),
                data.getInteger("round"),
                data.getJsonArray("eliminated").getList(),
                data.getJsonArray("remaining").getList(),
                data.getString("roundWinner")
            );
        });

        eventBus.consumer("simon.game.results", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishFinalResults(
                data.getString("gameId"),
                data.getString("winner"),
                data.getInteger("totalRounds")
            );
        });

        // Players and feedback events
        eventBus.consumer("simon.players.list", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishPlayersList(
                data.getString("gameId"),
                data.getJsonArray("players").getList()
            );
        });

        // Mirror lobby session updates to MQTT
        eventBus.consumer("lobby.session.update", msg -> {
            try {
                JsonObject session = (JsonObject) msg.body();
                mqttService.publishLobbySessionUpdate(session);
            } catch (Exception e) {
                logger.error("[LOBBY] Failed to mirror session update: {}", e.getMessage());
            }
        });

        // Mirror specific player events to MQTT
        eventBus.consumer("session.player.left", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                String playerId = data.getString("playerId");
                String username = data.getString("username");
                
                // Remove from connected players
                connectedPlayers.entrySet().removeIf(entry -> entry.getValue().equals(playerId));
                lastHeartbeat.remove(playerId);
                
                // Publish to MQTT
                mqttService.publishPlayerStatus(playerId, data.getString("gameId", ""), "left", username);
                logger.info("Player left session: {} ({})", username, playerId);
            } catch (Exception e) {
                logger.error("[LOBBY] Failed to mirror player left: {}", e.getMessage());
            }
        });

        eventBus.consumer("simon.player.feedback", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishPlayerFeedback(
                data.getString("playerId"),
                data.getString("gameId"),
                data.getString("type"),
                data.getString("message"),
                data.getInteger("position"),
                data.getInteger("round")
            );
        });

        eventBus.consumer("simon.player.status", msg -> {
            JsonObject data = (JsonObject) msg.body();
            mqttService.publishPlayerStatus(
                data.getString("playerId"),
                data.getString("gameId"),
                data.getString("status"),
                data.getString("username")
            );
        });

        // Connection events
        eventBus.consumer("simon.player.connected", msg -> {
            JsonObject data = (JsonObject) msg.body();
            String playerId = data.getString("playerId");
            String username = data.getString("username");
            
            connectedPlayers.put(data.getString("clientId", playerId), playerId);
            lastHeartbeat.put(playerId, System.currentTimeMillis());
            
            mqttService.publishPlayerStatus(playerId, data.getString("gameId", ""), "connected", username);
            logger.info("Player connected: {} ({})", username, playerId);
        });

        eventBus.consumer("simon.player.disconnected", msg -> {
            JsonObject data = (JsonObject) msg.body();
            String playerId = data.getString("playerId");
            String username = data.getString("username");
            
            connectedPlayers.remove(data.getString("clientId", playerId));
            lastHeartbeat.remove(playerId);
            
            mqttService.publishPlayerStatus(playerId, data.getString("gameId", ""), "disconnected", username);
            logger.info("Player disconnected: {} ({})", username, playerId);
        });

        logger.info("✅ All EventBus consumers registered for Simon game");
    }

    // ========== ORIGINAL MQTT CONSUMERS (EXTENDED) ==========
    
    public void registerMqttConsumers() {
        mqttClient.publishHandler(message -> {
            Buffer payload = message.payload();
            String topic = message.topicName();
            logger.info("[MQTT] Incoming message. Topic: {}, Payload: {}", topic, payload);

            try {
                JsonObject data = JsonObject.fromBuffer(payload);
                String messageType = data.getString("type", "unknown");
                
                // Handle different message types
                switch (messageType) {
                    case "simon_game_message":
                        handleSimonGameMessage(topic, data);
                        break;
                    case "auth_login_request":
                        handleAuthLoginRequest(data);
                        break;
                    case "lobby_join_request":
                        handleLobbyJoinRequest(data);
                        break;
                    case "lobby_ready_request":
                        handleLobbyReadyRequest(data);
                        break;
                    case "lobby_reset_request":
                        handleLobbyResetRequest(data);
                        break;
                    case "auth_register_request":
                        handleAuthRegisterRequest(data);
                        break;
                    case "game_start_control":
                        handleGameStartControl(data);
                        break;
                    case "game_stop_control":
                        handleGameStopControl(data);
                        break;
                    default:
                        logger.warn("Unknown message type: {}", messageType);
                }
            } catch (Exception e) {
                logger.error("Error processing MQTT message: {}", e.getMessage());
            }
        });

        // Subscribe to relevant topics
        String[] topics = {
            mqttMessagePrefix + "simon/game/#",
            mqttMessagePrefix + "simon/player/#",
            mqttMessagePrefix + "simon/lobby/#",
            mqttMessagePrefix + "simon/auth/#"
        };

        for (String topic : topics) {
            mqttClient.subscribe(topic, 0, ar -> {
                if (ar.succeeded()) {
                    logger.info("✅ Subscribed to MQTT topic: {}", topic);
                } else {
                    logger.error("❌ Failed to subscribe to MQTT topic: {}", topic);
                }
            });
        }

        logger.info("✅ All MQTT consumers registered for Simon game");
    }

    // ========== SIMON GAME MESSAGE HANDLERS ==========

    /**
     * Handles Simon game messages
     */
    private void handleSimonGameMessage(String topic, JsonObject data) {
        String gameId = data.getString("gameId");
        String messageType = data.getString("messageType");
        
        logger.info("🎮 Simon game message: {} - {}", gameId, messageType);
        
        // Publish to EventBus for game logic processing
        eventBus.publish("simon.game.message", data);
    }

    /**
     * Handles authentication login requests
     */
    private void handleAuthLoginRequest(JsonObject data) {
        String username = data.getString("username");
        String password = data.getString("password");
        
        logger.info("🔐 Auth login request for user: {}", username);
        
        // Validate input
        if (username == null || username.trim().isEmpty() || 
            password == null || password.trim().isEmpty()) {
            logger.warn("Invalid login request - missing credentials");
            return;
        }
        
        // Publish to EventBus for authentication processing
        JsonObject authRequest = new JsonObject()
            .put("username", username)
            .put("password", password)
            .put("source", "mqtt");
        
        eventBus.publish("auth.login.request", authRequest);
    }

    /**
     * Handles lobby join requests
     */
    private void handleLobbyJoinRequest(JsonObject data) {
        String playerId = data.getString("playerId");
        String username = data.getString("username");
        String gameId = data.getString("gameId");
        
        logger.info("🎯 Lobby join request: {} ({}) to game {}", username, playerId, gameId);
        
        // Validate input
        if (playerId == null || username == null || gameId == null) {
            logger.warn("Invalid lobby join request - missing required fields");
            return;
        }
        
        // Publish to EventBus for lobby processing
        JsonObject joinRequest = new JsonObject()
            .put("playerId", playerId)
            .put("username", username)
            .put("gameId", gameId)
            .put("source", "mqtt");
        
        eventBus.publish("lobby.join.request", joinRequest);
    }

    /**
     * Handles lobby ready requests
     */
    private void handleLobbyReadyRequest(JsonObject data) {
        String playerId = data.getString("playerId");
        String gameId = data.getString("gameId");
        boolean ready = data.getBoolean("ready", false);
        
        logger.info("🎯 Lobby ready request: {} ({}) ready: {}", playerId, gameId, ready);
        
        // Validate input
        if (playerId == null || gameId == null) {
            logger.warn("Invalid lobby ready request - missing required fields");
            return;
        }
        
        // Publish to EventBus for lobby processing
        JsonObject readyRequest = new JsonObject()
            .put("playerId", playerId)
            .put("gameId", gameId)
            .put("ready", ready)
            .put("source", "mqtt");
        
        eventBus.publish("lobby.ready.request", readyRequest);
    }

    /**
     * Handles lobby leave requests
     */
    private void handleLobbyLeaveRequest(JsonObject data) {
        String playerId = data.getString("playerId");
        String gameId = data.getString("gameId");
        
        logger.info("🎯 Lobby leave request: {} ({}) from game {}", playerId, gameId);
        
        // Validate input
        if (playerId == null || gameId == null) {
            logger.warn("Invalid lobby leave request - missing required fields");
            return;
        }
        
        // Publish to EventBus for lobby processing
        JsonObject leaveRequest = new JsonObject()
            .put("playerId", playerId)
            .put("gameId", gameId)
            .put("source", "mqtt");
        
        eventBus.publish("lobby.leave.request", leaveRequest);
    }

    /**
     * Handles lobby reset requests
     */
    private void handleLobbyResetRequest(JsonObject data) {
        String gameId = data.getString("gameId");
        
        logger.info("🎯 Lobby reset request for game: {}", gameId);
        
        // Validate input
        if (gameId == null) {
            logger.warn("Invalid lobby reset request - missing gameId");
            return;
        }
        
        // Publish to EventBus for lobby processing
        JsonObject resetRequest = new JsonObject()
            .put("gameId", gameId)
            .put("source", "mqtt");
        
        eventBus.publish("lobby.reset.request", resetRequest);
    }

    /**
     * Handles authentication register requests
     */
    private void handleAuthRegisterRequest(JsonObject data) {
        String username = data.getString("username");
        String password = data.getString("password");
        
        logger.info("🔐 Auth register request for user: {}", username);
        
        // Validate input
        if (username == null || username.trim().isEmpty() || 
            password == null || password.trim().isEmpty()) {
            logger.warn("Invalid register request - missing credentials");
            return;
        }
        
        // Publish to EventBus for authentication processing
        JsonObject registerRequest = new JsonObject()
            .put("username", username)
            .put("password", password)
            .put("source", "mqtt");
        
        eventBus.publish("auth.register.request", registerRequest);
    }

    /**
     * Handles game start control messages
     */
    private void handleGameStartControl(JsonObject data) {
        String gameId = data.getString("gameId");
        logger.info("🎮 Game start control for game: {}", gameId);
        eventBus.publish("game.start", gameId);
    }

    /**
     * Handles game stop control messages
     */
    private void handleGameStopControl(JsonObject data) {
        String gameId = data.getString("gameId");
        logger.info("🎮 Game stop control for game: {}", gameId);
        eventBus.publish("game.stop", gameId);
    }

    /**
     * Handles player input messages
     */
    private void handlePlayerInput(String playerId, JsonObject data) {
        data.put("playerId", playerId);
        eventBus.publish("game.player.input", data);
        logger.debug("👤 Player input from {}: {}", playerId, data.getString("color"));
    }

    /**
     * Handles player status updates
     */
    private void handlePlayerStatusUpdate(String playerId, JsonObject data) {
        data.put("playerId", playerId);
        eventBus.publish("game.player.status.update", data);
        logger.debug("👤 Player status update from {}: {}", playerId, data.getString("status"));
    }

    // ========== HELPER METHODS ==========

    /**
     * Extracts player ID from topic path
     */
    private String extractPlayerIdFromTopic(String topic) {
        // Extract playerId from topic like "simon/player/{playerId}/input"
        String[] parts = topic.split("/");
        if (parts.length >= 3) {
            return parts[2]; // Assuming structure: prefix/player/{id}/suffix
        }
        return null;
    }

    /**
     * SIMPLIFIED validation - only check critical fields
     */
    private boolean validatePlayerInput(JsonObject data) {
        return data.containsKey("color") && data.containsKey("position");
    }

    /**
     * SIMPLIFIED heartbeat monitoring - every 3 minutes instead of 30s
     */
    private void setupHeartbeatMonitoring(Vertx vertx) {
        // Check for inactive players every 3 minutes (less aggressive)
        vertx.setPeriodic(180000, id -> {
            long now = System.currentTimeMillis();
            long timeoutThreshold = 120000; // 2 minutes timeout
            
            Set<String> inactivePlayers = new HashSet<>();
            
            lastHeartbeat.forEach((playerId, lastSeen) -> {
                if (now - lastSeen > timeoutThreshold) {
                    inactivePlayers.add(playerId);
                }
            });
            
            // Remove inactive players and notify game logic
            inactivePlayers.forEach(playerId -> {
                logger.warn("⚠️ Player {} inactive - removing", playerId);
                lastHeartbeat.remove(playerId);
                connectedPlayers.entrySet().removeIf(entry -> entry.getValue().equals(playerId));
                
                // Notify game logic about timeout
                JsonObject disconnectData = new JsonObject()
                    .put("playerId", playerId)
                    .put("reason", "timeout");
                eventBus.publish("game.player.timeout", disconnectData);
            });
            
            if (!inactivePlayers.isEmpty()) {
                logger.info("🧹 Cleaned up {} inactive players", inactivePlayers.size());
            }
        });
    }

    // ========== PUBLIC API METHODS ==========

    /**
     * Gets the MQTT service instance
     */
    public MqttService getMqttService() {
        return mqttService;
    }

    /**
     * Gets set of currently connected player IDs
     */
    public Set<String> getConnectedPlayers() {
        return new HashSet<>(connectedPlayers.values());
    }

    /**
     * Gets count of connected players
     */
    public int getConnectedPlayerCount() {
        return connectedPlayers.size();
    }

    /**
     * Checks if specific player is connected
     */
    public boolean isPlayerConnected(String playerId) {
        return connectedPlayers.containsValue(playerId);
    }
}
