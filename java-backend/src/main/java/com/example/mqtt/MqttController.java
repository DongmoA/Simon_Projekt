package com.example.mqtt;

import java.util.Map;
import java.util.HashMap;
import java.util.Set;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import io.vertx.core.Vertx;
import com.example.game.GameStateManager;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.json.JsonObject;
import io.vertx.core.json.JsonArray;
import io.vertx.mqtt.MqttClient;
import io.netty.handler.codec.mqtt.MqttQoS;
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
            logger.info("📥 EventBus sequence received: {}", data.encode());
            
            try {
                // Extract active players list if available
                List<String> activePlayers = null;
                if (data.containsKey("activePlayers")) {
                    activePlayers = data.getJsonArray("activePlayers").getList();
                    logger.info("🎯 Publishing sequence to {} active players: {}", activePlayers.size(), activePlayers);
                } else {
                    logger.warn("⚠️ No active players list in sequence data - publishing to all");
                }
                
                mqttService.publishGameSequence(
                    data.getString("gameId"),
                    data.getInteger("round"),
                    data.getJsonArray("sequence").getList(),
                    data.getInteger("displaySpeed", 1000),
                    activePlayers
                );
                logger.info("✅ Sequence successfully published via MQTT");
            } catch (Exception e) {
                logger.error("❌ Error publishing sequence via MQTT: {}", e.getMessage());
            }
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

        // ========== COUNTDOWN EVENTS ==========
        
        // Mirror countdown started event to MQTT game status (COUNTDOWN state)
        eventBus.consumer("session.countdown.started", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                String sessionId = data.getString("sessionId", "");
                int playerCount = data.getInteger("playerCount", 0);
                
                // Publish game status change to COUNTDOWN
                mqttService.publishGameStatus(sessionId, "COUNTDOWN", playerCount, playerCount, 0);
                logger.info("[COUNTDOWN] Game status COUNTDOWN published for session {}", sessionId);
            } catch (Exception e) {
                logger.error("[COUNTDOWN] Failed to publish countdown started: {}", e.getMessage());
            }
        });

        // Mirror countdown timer events to MQTT game timer
        eventBus.consumer("session.countdown", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                String sessionId = data.getString("sessionId", "");
                int seconds = data.getInteger("seconds", 0);
                
                // Publish countdown timer to controllers
                mqttService.publishGameTimer(sessionId, seconds, "countdown");
                logger.debug("[COUNTDOWN] Timer update published: {}s remaining", seconds);
            } catch (Exception e) {
                logger.error("[COUNTDOWN] Failed to publish countdown timer: {}", e.getMessage());
            }
        });

        // Mirror countdown cancelled event
        eventBus.consumer("session.countdown.cancelled", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                String sessionId = data.getString("sessionId", "");
                
                // Publish game status back to WAITING
                mqttService.publishGameStatus(sessionId, "WAITING", 0, 0, 0);
                logger.info("[COUNTDOWN] Countdown cancelled, status back to WAITING for session {}", sessionId);
            } catch (Exception e) {
                logger.error("[COUNTDOWN] Failed to publish countdown cancelled: {}", e.getMessage());
            }
        });

        // Mirror game started event
        eventBus.consumer("session.game.started", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                String sessionId = data.getString("sessionId", "");
                int playerCount = data.getInteger("playerCount", 0);
                
                // Publish game status to PLAYING
                mqttService.publishGameStatus(sessionId, "PLAYING", playerCount, playerCount, 1);
                logger.info("[GAME] Game started, status PLAYING published for session {}", sessionId);
            } catch (Exception e) {
                logger.error("[GAME] Failed to publish game started: {}", e.getMessage());
            }
        });

        // Mirror specific player events to MQTT
        eventBus.consumer("session.player.left", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                mqttService.publishPlayerLeftNotification(data);
            } catch (Exception e) {
                logger.error("[LOBBY] Failed to mirror player left event: {}", e.getMessage());
            }
        });

        eventBus.consumer("session.player.joined", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                mqttService.publishPlayerJoinedNotification(data);
            } catch (Exception e) {
                logger.error("[LOBBY] Failed to mirror player joined event: {}", e.getMessage());
            }
        });

        eventBus.consumer("session.player.ready", msg -> {
            try {
                JsonObject data = (JsonObject) msg.body();
                mqttService.publishPlayerReadyNotification(data);
            } catch (Exception e) {
                logger.error("[LOBBY] Failed to mirror player ready event: {}", e.getMessage());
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

            // Original handlers
            if (topic.equals(mqttMessagePrefix + "demo/hello_world")) {
                this.eventBus.publish("mqtt.demo.message", payload);
            } else if (topic.equals(mqttMessagePrefix + "output")) {
                logger.info("Output message received: {}", payload.toString());
            } 
            // ========== AUTH HANDLERS ==========
            else if (topic.equals(MqttTopics.AUTH_LOGIN_REQUEST)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleAuthLoginRequest(data);
                } catch (Exception e) {
                    logger.error("[AUTH] Failed to parse login request: {}", e.getMessage());
                }
            } else if (topic.equals(MqttTopics.AUTH_REGISTER_REQUEST)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleAuthRegisterRequest(data);
                } catch (Exception e) {
                    logger.error("[AUTH] Failed to parse register request: {}", e.getMessage());
                }
            }
            // ========== SIMON GAME HANDLERS ==========
            else if (topic.equals(MqttTopics.LOBBY_SESSION_JOIN)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleLobbyJoinRequest(data);
                } catch (Exception e) {
                    logger.error("[LOBBY] Failed to parse join request: {}", e.getMessage());
                }
            } else if (topic.equals(MqttTopics.LOBBY_SESSION_READY)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleLobbyReadyRequest(data);
                } catch (Exception e) {
                    logger.error("[LOBBY] Failed to parse ready request: {}", e.getMessage());
                }
            } else if (topic.equals(MqttTopics.LOBBY_SESSION_LEAVE)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleLobbyLeaveRequest(data);
                } catch (Exception e) {
                    logger.error("[LOBBY] Failed to parse leave request: {}", e.getMessage());
                }
            } else if (topic.equals(MqttTopics.LOBBY_SESSION_RESET)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleLobbyResetRequest(data);
                } catch (Exception e) {
                    logger.error("[LOBBY] Failed to parse reset request: {}", e.getMessage());
                }
            } else if (topic.equals(MqttTopics.AVATAR_REQUEST)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleAvatarRequest(data);
                } catch (Exception e) {
                    logger.error("[AVATAR] Failed to parse avatar request: {}", e.getMessage());
                }
            } else if (topic.equals(MqttTopics.AVATAR_UPDATE)) {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleAvatarUpdateRequest(data);
                } catch (Exception e) {
                    logger.error("[AVATAR] Failed to parse avatar update request: {}", e.getMessage());
                }
            } else {
                try {
                    JsonObject data = payload.toJsonObject();
                    handleSimonGameMessage(topic, data);
                } catch (Exception e) {
                    logger.error("Failed to parse MQTT message from topic {}: {}", topic, e.getMessage());
                    mqttService.publishGameError("parse_error", 
                        "Failed to parse message", 
                        "Topic: " + topic + ", Error: " + e.getMessage());
                }
            }
        });

        // Original + Simon Game subscriptions
        Map<String, Integer> subscriptions = new HashMap<>();
        subscriptions.put(mqttMessagePrefix + "demo/hello_world", 0);
        subscriptions.put(mqttMessagePrefix + "output", 0);
        
        // ========== ESSENTIAL SIMON GAME SUBSCRIPTIONS ==========
        
        // Control topics - QoS 1 for reliable control
        subscriptions.put(MqttTopics.CONTROL_GAME_START, 1);
        subscriptions.put(MqttTopics.CONTROL_GAME_STOP, 1);
        
        // Player input topics - QoS 1 for reliable input processing
        subscriptions.put(MqttTopics.PLAYER_BASE + "+/input", 1);
        subscriptions.put(MqttTopics.PLAYER_BASE + "+/status", 1);
        // Lobby/session topics
        subscriptions.put(MqttTopics.LOBBY_SESSION_JOIN, 1);
        subscriptions.put(MqttTopics.LOBBY_SESSION_READY, 1);
        subscriptions.put(MqttTopics.LOBBY_SESSION_LEAVE, 1);
        subscriptions.put(MqttTopics.LOBBY_SESSION_RESET, 1);

        // Auth topics
        subscriptions.put(MqttTopics.AUTH_LOGIN_REQUEST, 1);
        subscriptions.put(MqttTopics.AUTH_REGISTER_REQUEST, 1);

        // Avatar topics
        subscriptions.put(MqttTopics.AVATAR_REQUEST, 1);
        subscriptions.put(MqttTopics.AVATAR_UPDATE, 1);

        mqttClient.subscribe(subscriptions);
        
        logger.info("✅ Subscribed to {} MQTT topics for Simon game", subscriptions.size());
        subscriptions.keySet().forEach(topic -> logger.debug("📥 Subscribed to: {}", topic));
    }

    // ========== SIMON GAME MESSAGE HANDLING ==========

    /**
     * Routes Simon Game MQTT messages to appropriate handlers
     */
    private void handleSimonGameMessage(String topic, JsonObject data) {
        logger.debug("📥 Simon MQTT Message - Topic: {}, Data: {}", topic, data.encode());
        
        // Route messages based on topic patterns
        if (topic.equals(MqttTopics.CONTROL_GAME_START)) {
            handleGameStartControl(data);
        } else if (topic.equals(MqttTopics.CONTROL_GAME_STOP)) {
            handleGameStopControl(data);
        } else if (topic.matches(MqttTopics.PLAYER_BASE + "+/input")) {
            String playerId = extractPlayerIdFromTopic(topic);
            handlePlayerInput(playerId, data);
        } else if (topic.matches(MqttTopics.PLAYER_BASE + "+/status")) {
            String playerId = extractPlayerIdFromTopic(topic);
            handlePlayerStatusUpdate(playerId, data);
        } else {
            logger.debug("🤷 Unhandled Simon topic: {}", topic);
        }
    }

    // ========== AUTH MESSAGE HANDLERS ==========

    private void handleAuthLoginRequest(JsonObject data) {
        String requestId = data.getString("requestId", "");
        String controllerId = data.getString("controllerId", "");
        String username = data.getString("username");
        String password = data.getString("password");

        logger.info("[AUTH] Login request received for user: {} from controller: {}", username, controllerId);

        if (username == null || password == null || controllerId.isEmpty()) {
            JsonObject resp = new JsonObject()
                .put("success", false)
                .put("message", "Missing username, password, or controller ID")
                .put("requestId", requestId);
            mqttService.publishAuthLoginResponseToController(resp, controllerId);
            return;
        }

        // Delegate to service via EventBus (HTTP layer not needed here)
        PlayerService.getInstance().authenticateUser(username, password)
            .onSuccess(playerData -> {
                if (playerData != null) {
                    int playerId = playerData.getInteger("playerId");
                    
                    // Link controller to player in database
                    PlayerService.getInstance().linkControllerToPlayer(controllerId, playerId)
                        .onSuccess(linked -> {
                            JsonObject resp = new JsonObject()
                                .put("success", true)
                                .put("userData", new JsonObject()
                                    .put("playerId", playerId)
                                    .put("username", playerData.getString("username", username))
                                    .put("avatar", playerData.getInteger("avatarId", 1)))
                                .put("requestId", requestId);
                            mqttService.publishAuthLoginResponseToController(resp, controllerId);
                            logger.info("[AUTH] Controller {} linked to player {}", controllerId, playerId);
                        })
                        .onFailure(err -> {
                            logger.warn("[AUTH] Failed to link controller to player, but login successful: {}", err.getMessage());
                            JsonObject resp = new JsonObject()
                                .put("success", true)
                                .put("userData", new JsonObject()
                                    .put("playerId", playerId)
                                    .put("username", playerData.getString("username", username))
                                    .put("avatar", playerData.getInteger("avatarId", 1)))
                                .put("requestId", requestId);
                            mqttService.publishAuthLoginResponseToController(resp, controllerId);
                        });
                } else {
                    JsonObject resp = new JsonObject()
                        .put("success", false)
                        .put("message", "Invalid username or password")
                        .put("requestId", requestId);
                    mqttService.publishAuthLoginResponseToController(resp, controllerId);
                }
            })
            .onFailure(err -> {
                JsonObject resp = new JsonObject()
                    .put("success", false)
                    .put("message", "Login failed: " + err.getMessage())
                    .put("requestId", requestId);
                mqttService.publishAuthLoginResponseToController(resp, controllerId);
            });
    }

    // ========== LOBBY MESSAGE HANDLERS ==========

    private void handleLobbyJoinRequest(JsonObject data) {
        String requestId = data.getString("requestId", "");
        Integer playerId = data.getInteger("playerId");
        String username = data.getString("username");
        Integer avatarId = data.getInteger("avatarId");
        String action = data.getString("action", "join"); // Nouveau champ pour l'action

        if (playerId == null || playerId <= 0) {
            JsonObject resp = new JsonObject()
                .put("success", false)
                .put("message", "Invalid or missing playerId")
                .put("requestId", requestId);
            mqttService.publishLobbyJoinResponse(resp);
            return;
        }

        logger.info("[LOBBY] {} request for playerId: {} with avatarId: {}", action, playerId, avatarId);

        // Delegate to HTTP service's state manager via direct call
        GameStateManager gsm = GameStateManager.getInstance(vertx);
        
        if ("restore_state".equals(action)) {
            // Demande de restauration d'état - vérifier si le joueur est déjà dans une session
            if (gsm.hasPlayer(playerId)) {
                // Le joueur est déjà dans la session, renvoyer l'état actuel
                JsonObject sessionInfo = gsm.getSessionInfo();
                JsonObject resp = new JsonObject()
                    .put("success", true)
                    .put("session", sessionInfo)
                    .put("requestId", requestId)
                    .put("restored", true);
                mqttService.publishLobbyJoinResponse(resp);
                logger.info("[LOBBY] Player {} state restored - already in session", playerId);
            } else {
                // Le joueur n'est plus dans la session, essayer de le rejoindre
                gsm.joinSessionWithAvatar(playerId, username, avatarId)
                    .onSuccess(sessionInfo -> {
                        JsonObject resp = new JsonObject()
                            .put("success", true)
                            .put("session", sessionInfo)
                            .put("requestId", requestId)
                            .put("restored", false);
                        mqttService.publishLobbyJoinResponse(resp);
                        logger.info("[LOBBY] Player {} restored and rejoined session", playerId);
                    })
                    .onFailure(err -> {
                        JsonObject resp = new JsonObject()
                            .put("success", false)
                            .put("message", err.getMessage())
                            .put("requestId", requestId);
                        mqttService.publishLobbyJoinResponse(resp);
                        logger.error("[LOBBY] Failed to restore player {} state: {}", playerId, err.getMessage());
                    });
            }
        } else {
            // Demande normale de rejoindre une session
            gsm.joinSessionWithAvatar(playerId, username, avatarId)
                .onSuccess(sessionInfo -> {
                    JsonObject resp = new JsonObject()
                        .put("success", true)
                        .put("session", sessionInfo)
                        .put("requestId", requestId)
                        .put("restored", false);
                    mqttService.publishLobbyJoinResponse(resp);
                })
                .onFailure(err -> {
                    JsonObject resp = new JsonObject()
                        .put("success", false)
                        .put("message", err.getMessage())
                        .put("requestId", requestId);
                    mqttService.publishLobbyJoinResponse(resp);
                });
        }
    }

    private void handleLobbyReadyRequest(JsonObject data) {
        String requestId = data.getString("requestId", "");
        Integer playerId = data.getInteger("playerId");
        Boolean isReady = data.getBoolean("isReady", false);

        if (playerId == null || playerId <= 0) {
            JsonObject resp = new JsonObject()
                .put("success", false)
                .put("message", "Invalid or missing playerId")
                .put("requestId", requestId);
            mqttService.publishLobbyReadyResponse(resp);
            return;
        }

        logger.info("[LOBBY] Ready request for playerId: {} -> {}", playerId, isReady);

        GameStateManager gsm = GameStateManager.getInstance(vertx);
        gsm.updatePlayerStatus(playerId, isReady)
            .onSuccess(sessionInfo -> {
                JsonObject resp = new JsonObject()
                    .put("success", true)
                    .put("session", sessionInfo)
                    .put("requestId", requestId);
                mqttService.publishLobbyReadyResponse(resp);
            })
            .onFailure(err -> {
                JsonObject resp = new JsonObject()
                    .put("success", false)
                    .put("message", err.getMessage())
                    .put("requestId", requestId);
                mqttService.publishLobbyReadyResponse(resp);
            });
    }

    private void handleLobbyLeaveRequest(JsonObject data) {
        String requestId = data.getString("requestId", "");
        Integer playerId = data.getInteger("playerId");

        if (playerId == null || playerId <= 0) {
            JsonObject resp = new JsonObject()
                .put("success", false)
                .put("message", "Invalid or missing playerId")
                .put("requestId", requestId);
            mqttService.publishLobbyLeaveResponse(resp);
            return;
        }

        logger.info("[LOBBY] Leave request for playerId: {}", playerId);

        GameStateManager gsm = GameStateManager.getInstance(vertx);
        gsm.leaveSession(playerId)
            .onSuccess(sessionInfo -> {
                JsonObject resp = new JsonObject()
                    .put("success", true)
                    .put("session", sessionInfo)
                    .put("requestId", requestId);
                mqttService.publishLobbyLeaveResponse(resp);
            })
            .onFailure(err -> {
                JsonObject resp = new JsonObject()
                    .put("success", false)
                    .put("message", err.getMessage())
                    .put("requestId", requestId);
                mqttService.publishLobbyLeaveResponse(resp);
            });
    }

    private void handleLobbyResetRequest(JsonObject data) {
        String requestId = data.getString("requestId", "");
        logger.info("[LOBBY] Reset request received");
        GameStateManager gsm = GameStateManager.getInstance(vertx);
        gsm.resetSession();
        JsonObject resp = new JsonObject()
            .put("success", true)
            .put("session", gsm.getSessionInfo())
            .put("requestId", requestId);
        mqttService.publishLobbyResetResponse(resp);
    }

    private void handleAuthRegisterRequest(JsonObject data) {
        String requestId = data.getString("requestId", "");
        String username = data.getString("username");
        String password = data.getString("password");

        logger.info("[AUTH] Register request received for user: {}", username);

        if (username == null || password == null) {
            JsonObject resp = new JsonObject()
                .put("success", false)
                .put("message", "Missing username or password")
                .put("requestId", requestId);
            mqttService.publishAuthRegisterResponse(resp);
            return;
        }

        PlayerService.getInstance().registerUser(username, password)
            .onSuccess(ok -> {
                if (ok) {
                    JsonObject resp = new JsonObject()
                        .put("success", true)
                        .put("userData", new JsonObject().put("username", username))
                        .put("requestId", requestId);
                    mqttService.publishAuthRegisterResponse(resp);
                } else {
                    JsonObject resp = new JsonObject()
                        .put("success", false)
                        .put("message", "Username already exists")
                        .put("requestId", requestId);
                    mqttService.publishAuthRegisterResponse(resp);
                }
            })
            .onFailure(err -> {
                JsonObject resp = new JsonObject()
                    .put("success", false)
                    .put("message", "Registration failed: " + err.getMessage())
                    .put("requestId", requestId);
                mqttService.publishAuthRegisterResponse(resp);
            });
    }

    // ========== CONTROL MESSAGE HANDLERS ==========

    private void handleGameStartControl(JsonObject data) {
        logger.info("🎮 Game start control received");
        eventBus.publish("game.control.start", data);
    }

    private void handleGameStopControl(JsonObject data) {
        logger.info("🛑 Game stop control received");
        eventBus.publish("game.control.stop", data);
    }

    // ========== PLAYER MESSAGE HANDLERS ==========

    /**
     * Handles player input from web controllers
     */
    private void handlePlayerInput(String playerId, JsonObject data) {
        // SIMPLIFIED validation - only check critical fields
        if (!validatePlayerInput(data)) {
            logger.warn("❌ Invalid player input from {}: {}", playerId, data.encode());
            mqttService.publishPlayerError(playerId, "invalid_input", 
                "Invalid input format", data.encode());
            return;
        }
        
        // Update heartbeat for active player
        lastHeartbeat.put(playerId, System.currentTimeMillis());
        
        // Forward to game logic via EventBus
        data.put("playerId", playerId);
        eventBus.publish("game.player.input", data);
        
        logger.debug("🎯 Player input from {}: {} at position {}", 
            playerId, 
            data.getString("color"), 
            data.getInteger("position"));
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
                
                // ✅ NOTIFICATION DIRECTE AU GAME STATE MANAGER
                try {
                    GameStateManager gsm = GameStateManager.getInstance(vertx);
                    if (gsm.hasPlayer(Integer.parseInt(playerId))) {
                        logger.info("🔄 Notifying GameStateManager about player {} timeout", playerId);
                        gsm.removePlayer(Integer.parseInt(playerId))
                            .onSuccess(result -> {
                                logger.info("✅ Player {} timeout handled by GameStateManager", playerId);
                            })
                            .onFailure(err -> {
                                logger.error("❌ Failed to handle player {} timeout in GameStateManager: {}", playerId, err.getMessage());
                            });
                    }
                } catch (Exception e) {
                    logger.error("❌ Error notifying GameStateManager about player {} timeout: {}", playerId, e.getMessage());
                }
                
                // Notify game logic about timeout via EventBus
                JsonObject disconnectData = new JsonObject()
                    .put("playerId", playerId)
                    .put("reason", "mqtt_heartbeat_timeout")
                    .put("timestamp", now);
                eventBus.publish("game.player.timeout", disconnectData);
                
                // ✅ NOTIFICATION DIRECTE AU GAME SERVICE
                eventBus.publish("game.player.eliminated", new JsonObject()
                    .put("playerId", playerId)
                    .put("reason", "mqtt_heartbeat_timeout")
                    .put("timestamp", now));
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

    // ========== AVATAR HANDLERS ==========

    /**
     * Handles avatar list request from controllers
     */
    private void handleAvatarRequest(JsonObject data) {
        try {
            logger.info("[AVATAR] Received avatar list request: {}", data.encode());
            
            String requestId = data.getString("requestId");
            String controllerId = data.getString("controllerId");
            
            if (requestId == null || controllerId == null) {
                logger.warn("[AVATAR] Invalid avatar request - missing requestId or controllerId");
                return;
            }
            
            // Créer la liste des avatars disponibles
            JsonObject avatarResponse = new JsonObject()
                .put("success", true)
                .put("requestId", requestId)
                .put("timestamp", System.currentTimeMillis())
                .put("avatars", createAvatarList());
            
            // Publier la réponse avec la méthode appropriée
            mqttService.publishAvailableAvatars(avatarResponse);
            
            logger.info("[AVATAR] Sent avatar list response to controller {}: {} avatars", 
                       controllerId, createAvatarList().size());
            
        } catch (Exception e) {
            logger.error("[AVATAR] Error handling avatar request: {}", e.getMessage());
            
            // Envoyer une réponse d'erreur si possible
            try {
                String requestId = data.getString("requestId");
                String controllerId = data.getString("controllerId");
                
                if (requestId != null && controllerId != null) {
                    JsonObject errorResponse = new JsonObject()
                        .put("success", false)
                        .put("requestId", requestId)
                        .put("error", "Failed to process avatar request")
                        .put("timestamp", System.currentTimeMillis());
                    
                    // Utiliser la méthode publique appropriée pour les avatars
                    mqttService.publishAvailableAvatars(errorResponse);
                }
            } catch (Exception ex) {
                logger.error("[AVATAR] Failed to send error response: {}", ex.getMessage());
            }
        }
    }

    /**
     * Handles avatar update request from controllers
     */
    private void handleAvatarUpdateRequest(JsonObject data) {
        try {
            logger.info("[AVATAR] Received avatar update request: {}", data.encode());
            
            String requestId = data.getString("requestId");
            String controllerId = data.getString("controllerId");
            Integer playerId = data.getInteger("playerId");
            Integer avatarId = data.getInteger("avatarId");
            
            if (requestId == null || controllerId == null || playerId == null || avatarId == null) {
                logger.warn("[AVATAR] Invalid avatar update request - missing required fields");
                return;
            }
            
            // Mettre à jour l'avatar du joueur dans la base de données
            PlayerService.getInstance().updateAvatar(playerId, avatarId)
                .onSuccess(success -> {
                    if (success) {
                        logger.info("[AVATAR] Successfully updated avatar for player {} to {}", playerId, avatarId);
                        
                        // Envoyer une réponse de succès
                        JsonObject successResponse = new JsonObject()
                            .put("success", true)
                            .put("requestId", requestId)
                            .put("playerId", playerId)
                            .put("avatarId", avatarId)
                            .put("timestamp", System.currentTimeMillis());
                        
                        // Utiliser la méthode publique appropriée
                        mqttService.publishAvatarUpdate(successResponse);
                        
                    } else {
                        logger.warn("[AVATAR] Failed to update avatar for player {} - player not found", playerId);
                        
                        // Envoyer une réponse d'échec
                        JsonObject failureResponse = new JsonObject()
                            .put("success", false)
                            .put("requestId", requestId)
                            .put("playerId", playerId)
                            .put("error", "Player not found")
                            .put("timestamp", System.currentTimeMillis());
                        
                        // Utiliser la méthode publique appropriée
                        mqttService.publishAvatarUpdate(failureResponse);
                    }
                })
                .onFailure(error -> {
                    logger.error("[AVATAR] Error updating avatar for player {}: {}", playerId, error.getMessage());
                    
                    // Envoyer une réponse d'erreur
                    JsonObject errorResponse = new JsonObject()
                        .put("success", false)
                        .put("requestId", requestId)
                        .put("playerId", playerId)
                        .put("error", "Database error: " + error.getMessage())
                        .put("timestamp", System.currentTimeMillis());
                    
                    // Utiliser la méthode publique appropriée
                    mqttService.publishAvatarUpdate(errorResponse);
                });
                
        } catch (Exception e) {
            logger.error("[AVATAR] Error handling avatar update request: {}", e.getMessage());
            
            // Envoyer une réponse d'erreur si possible
            try {
                String requestId = data.getString("requestId");
                String controllerId = data.getString("controllerId");
                
                if (requestId != null && controllerId != null) {
                    JsonObject errorResponse = new JsonObject()
                        .put("success", false)
                        .put("requestId", requestId)
                        .put("error", "Failed to process avatar update request")
                        .put("timestamp", System.currentTimeMillis());
                    
                    // Utiliser la méthode publique appropriée
                    mqttService.publishAvatarUpdate(errorResponse);
                }
            } catch (Exception ex) {
                logger.error("[AVATAR] Failed to send error response: {}", ex.getMessage());
            }
        }
    }

    /**
     * Creates the list of available avatars
     */
    private JsonArray createAvatarList() {
        JsonArray avatars = new JsonArray();
        
        // Ajouter les 9 avatars disponibles
        for (int i = 1; i <= 9; i++) {
            JsonObject avatar = new JsonObject()
                .put("id", i)
                .put("name", "Avatar " + i)
                .put("url", "/api/avatars/" + i);
            avatars.add(avatar);
        }
        
        return avatars;
    }
}