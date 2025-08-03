package com.example.http;

import io.netty.handler.codec.mqtt.MqttQoS;
import io.vertx.core.AbstractVerticle;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.http.HttpMethod;
import io.vertx.core.json.JsonObject;
import io.vertx.ext.web.Router;
import io.vertx.ext.web.handler.BodyHandler;
import io.vertx.ext.web.handler.CorsHandler;
import io.vertx.mqtt.MqttClient;
import io.vertx.mqtt.MqttClientOptions;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.example.game.GameService;
import com.example.game.GameStateManager;
import com.example.player.PlayerController;

import java.util.List;
import java.util.Set;

/**
 * Main HTTP server handling routing and MQTT communication
 */
public class HttpServerVerticle extends AbstractVerticle {

    private static final Logger logger = LoggerFactory.getLogger(HttpServerVerticle.class);

    private MqttClient mqttClient;
    private GameService gameService;
    private PlayerController playerController;
    private GameStateManager gameStateManager; // Add GameStateManager
    private EventBus eventBus;
    public Router router; // PUBLIC for MainVerticle access

    @Override
    public void start() {
        logger.info("Starting HTTP Server Verticle");

        initializeComponents();
        setupHttpServer();
        setupMqttClient();
        startServer();
        
        logger.info("HTTP Server Verticle started successfully");
    }

    /**
     * Initialize all components
     */
    private void initializeComponents() {
        this.eventBus = vertx.eventBus();
        this.gameService = new GameService();
        this.playerController = new PlayerController(vertx);
        this.gameStateManager = GameStateManager.getInstance(vertx); // Add GameStateManager
        
        playerController.initializeEventBusListeners();
        logger.info("Components initialized");
    }

    /**
     * Configure HTTP server with CORS and routing
     */
    private void setupHttpServer() {
        router = Router.router(vertx);
        router.route().handler(BodyHandler.create());
        
        setupCors();
        setupRoutes();
        
        logger.info("HTTP server configured");
    }

    /**
     * Configure CORS for cross-origin requests
     */
    private void setupCors() {
        Set<String> allowedHeaders = Set.of(
            "x-requested-with", "Access-Control-Allow-Origin", "origin", 
            "Content-Type", "accept", "authorization"
        );

        CorsHandler corsHandler = CorsHandler.create(".*")
            .allowedMethod(HttpMethod.GET)
            .allowedMethod(HttpMethod.POST)
            .allowedMethod(HttpMethod.PUT)
            .allowedMethod(HttpMethod.DELETE)
            .allowedMethod(HttpMethod.OPTIONS)
            .allowedHeader("Access-Control-Allow-Headers")
            .allowedHeader("Content-Type")
            .allowedHeader("Access-Control-Allow-Method")
            .allowedHeader("Access-Control-Allow-Origin")
            .allowedHeader("Access-Control-Allow-Credentials")
            .allowedHeader("x-requested-with")
            .allowedHeader("origin")
            .allowedHeader("accept")
            .allowedHeader("authorization");

        router.route().handler(corsHandler);

        // Handle preflight OPTIONS requests
        router.options("/*").handler(ctx -> {
            ctx.response()
                .putHeader("Access-Control-Allow-Origin", "*")
                .putHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
                .putHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-requested-with, origin, accept")
                .putHeader("Access-Control-Max-Age", "86400")
                .setStatusCode(204)
                .end();
        });
    }

    /**
     * Setup all API routes - delegate player routes to PlayerController
     */
    private void setupRoutes() {
        // Player routes - fully delegated to PlayerController
        router.post("/api/register").handler(playerController::handleUserRegistration);
        router.post("/api/login").handler(playerController::handleUserLogin);
        router.get("/api/player/:playerId").handler(playerController::handleGetPlayerProfile);
        router.put("/api/player/username").handler(playerController::handleUpdateUsername);
        router.put("/api/player/avatar").handler(playerController::handleUpdateAvatar);
        router.get("/api/avatars/:avatarId").handler(playerController::handleGetAvatar);
        router.get("/api/avatars").handler(playerController::handleListAvatars);

        // Game session routes
        router.post("/api/session/join").handler(this::handleJoinSession);
        router.put("/api/session/ready").handler(this::handlePlayerReady);
        router.post("/api/session/leave").handler(this::handleLeaveSession);
        router.get("/api/session/info").handler(this::handleSessionInfo);

        logger.info("Routes configured - Player management delegated to PlayerController");
    }

    /**
     * Start the HTTP server on port 8080
     */
    private void startServer() {
        vertx.createHttpServer()
            .requestHandler(router)
            .listen(8080, result -> {
                if (result.succeeded()) {
                    logger.info("HTTP server started on port 8080");
                    eventBus.publish("server.events", new JsonObject()
                        .put("type", "HTTP_SERVER_STARTED")
                        .put("port", 8080)
                        .put("timestamp", System.currentTimeMillis()));
                } else {
                    logger.error("Failed to start HTTP server: {}", result.cause().getMessage());
                }
            });
    }

    /**
     * Configure MQTT client for Simon game communication
     */
    private void setupMqttClient() {
        logger.info("Configuring MQTT client");

        MqttClientOptions options = new MqttClientOptions()
            .setClientId("simon-backend")
            .setUsername("your_mqtt_username")
            .setPassword("your_mqtt_password");

        mqttClient = MqttClient.create(vertx, options);

        mqttClient.connect(1883, "mosquitto", result -> {
            if (result.succeeded()) {
                logger.info("MQTT client connected successfully");
                setupMqttHandlers();
                subscribeMqttTopics();
                
                eventBus.publish("server.events", new JsonObject()
                    .put("type", "MQTT_CONNECTED")
                    .put("timestamp", System.currentTimeMillis()));
            } else {
                logger.error("MQTT connection failed: {}", result.cause().getMessage());
            }
        });
    }

    /**
     * Setup MQTT message handlers for game events
     */
    private void setupMqttHandlers() {
        mqttClient.publishHandler(message -> {
            String topic = message.topicName();
            String payload = message.payload().toString();

            switch (topic) {
                case "simon/game/startGame":
                    handleGameStart();
                    break;
                case "simon/game/ReciveSequence":
                    handleSequenceReceived(payload);
                    break;
                case "simon/game/resetGame":
                    handleGameReset();
                    break;
                default:
                    logger.warn("Unknown MQTT topic: {}", topic);
                    break;
            }
        });
    }

    /**
     * Subscribe to required MQTT topics
     */
    private void subscribeMqttTopics() {
        mqttClient.subscribe("simon/game/startGame", 0);
        mqttClient.subscribe("simon/game/resetGame", 0);
        mqttClient.subscribe("simon/game/ReciveSequence", 0);
        
        logger.info("MQTT topic subscriptions completed");
    }

    /**
     * Handle game start event from MQTT
     */
    private void handleGameStart() {
        logger.info("Game start triggered via MQTT");
        
        List<Integer> sequence = gameService.createSequence();
        publishSequence(sequence);
        
        eventBus.publish("game.events", new JsonObject()
            .put("type", "GAME_STARTED")
            .put("sequenceLength", sequence.size())
            .put("timestamp", System.currentTimeMillis()));
    }

    /**
     * Handle sequence input from MQTT
     */
    private void handleSequenceReceived(String payload) {
        try {
            JsonObject data = new JsonObject(payload);
            String color = data.getString("color");
            int index = data.getInteger("index");

            int colorValue = gameService.mapColorToInt(color);
            boolean correct = false;
            
            if (index < gameService.sequence.size()) {
                correct = gameService.checkSequence(colorValue, index);
            } else {
                logger.warn("Invalid sequence index received: {}", index);
            }

            if (correct) {
                logger.info("Correct sequence input at index: {}", index);
                
                if (index >= gameService.sequence.size() - 1) {
                    logger.info("Sequence completed - generating new sequence");
                    publishStatus("Sequence completed!");
                    
                    List<Integer> newSequence = gameService.createSequence();
                    publishSequence(newSequence);
                    
                    eventBus.publish("game.events", new JsonObject()
                        .put("type", "LEVEL_COMPLETED")
                        .put("level", gameService.sequence.size() - 1)
                        .put("timestamp", System.currentTimeMillis()));
                }
            } else {
                logger.warn("Incorrect sequence input at index: {}", index);
                publishStatus("Incorrect sequence!");
                gameService.reset();
                
                eventBus.publish("game.events", new JsonObject()
                    .put("type", "GAME_OVER")
                    .put("timestamp", System.currentTimeMillis()));
            }
            
        } catch (Exception e) {
            logger.error("Error processing MQTT sequence message: {}", e.getMessage());
        }
    }

    /**
     * Handle game reset event from MQTT
     */
    private void handleGameReset() {
        logger.info("Game reset triggered via MQTT");
        gameService.reset();
        
        eventBus.publish("game.events", new JsonObject()
            .put("type", "GAME_RESET")
            .put("timestamp", System.currentTimeMillis()));
    }

    /**
     * Publish game sequence to MQTT
     */
    private void publishSequence(List<Integer> sequence) {
        if (mqttClient == null || !mqttClient.isConnected()) {
            logger.warn("MQTT client not connected - cannot publish sequence");
            return;
        }

        JsonObject payload = new JsonObject().put("sequence", sequence);

        mqttClient.publish(
            "simon/game/sendSequence",
            Buffer.buffer(payload.encode()),
            MqttQoS.AT_LEAST_ONCE,
            false,
            false,
            result -> {
                if (result.succeeded()) {
                    logger.info("Sequence published successfully");
                } else {
                    logger.error("Failed to publish sequence: {}", result.cause().getMessage());
                }
            }
        );
    }
    
    // ==================== SESSION HANDLERS ====================

    /**
     * Handle player joining multiplayer session
     * POST /api/session/join
     */
    private void handleJoinSession(io.vertx.ext.web.RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();
        
        if (body == null || !body.containsKey("playerId")) {
            ctx.response()
               .setStatusCode(400)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject().put("error", "Player ID required").encode());
            return;
        }

        int playerId = body.getInteger("playerId");
        logger.info("Player {} joining multiplayer session", playerId);

        gameStateManager.createOrJoinSession(playerId)
            .onSuccess(sessionInfo -> {
                ctx.response()
                   .setStatusCode(200)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", true)
                       .put("session", sessionInfo)
                       .encode());
                
                logger.info("Player {} successfully joined session", playerId);
            })
            .onFailure(error -> {
                logger.error("Failed to join session for player {}: {}", playerId, error.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", false)
                       .put("error", error.getMessage())
                       .encode());
            });
    }

    /**
     * Handle player ready status update
     * PUT /api/session/ready
     */
    private void handlePlayerReady(io.vertx.ext.web.RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();
        
        if (body == null || !body.containsKey("playerId") || !body.containsKey("isReady")) {
            ctx.response()
               .setStatusCode(400)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject().put("error", "Player ID and ready status required").encode());
            return;
        }

        int playerId = body.getInteger("playerId");
        boolean isReady = body.getBoolean("isReady");
        
        logger.info("Player {} updating ready status to: {}", playerId, isReady);

        gameStateManager.updatePlayerStatus(playerId, isReady)
            .onSuccess(sessionInfo -> {
                ctx.response()
                   .setStatusCode(200)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", true)
                       .put("session", sessionInfo)
                       .encode());
                
                logger.info("Player {} ready status updated successfully", playerId);
            })
            .onFailure(error -> {
                logger.error("Failed to update ready status for player {}: {}", playerId, error.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", false)
                       .put("error", error.getMessage())
                       .encode());
            });
    }

    /**
     * Handle player leaving session
     * POST /api/session/leave
     */
    private void handleLeaveSession(io.vertx.ext.web.RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();
        
        if (body == null || !body.containsKey("playerId")) {
            ctx.response()
               .setStatusCode(400)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject().put("error", "Player ID required").encode());
            return;
        }

        int playerId = body.getInteger("playerId");
        logger.info("Player {} leaving session", playerId);

        gameStateManager.removePlayer(playerId)
            .onSuccess(removed -> {
                ctx.response()
                   .setStatusCode(200)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", true)
                       .put("removed", removed)
                       .encode());
                
                logger.info("Player {} left session", playerId);
            })
            .onFailure(error -> {
                logger.error("Failed to remove player {} from session: {}", playerId, error.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", false)
                       .put("error", error.getMessage())
                       .encode());
            });
    }

    /**
     * Get current session information
     * GET /api/session/info
     */
    private void handleSessionInfo(io.vertx.ext.web.RoutingContext ctx) {
        JsonObject sessionInfo = gameStateManager.getSessionInfo();
        
        ctx.response()
           .setStatusCode(200)
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(new JsonObject()
               .put("success", true)
               .put("session", sessionInfo)
               .encode());
    }

    /**
     * Publish game status to MQTT
     */
    private void publishStatus(String message) {
        if (mqttClient == null || !mqttClient.isConnected()) {
            logger.warn("MQTT client not connected - cannot publish status");
            return;
        }

        JsonObject payload = new JsonObject().put("status", message);

        mqttClient.publish(
            "simon/game/sendStatus",
            Buffer.buffer(payload.encode()),
            MqttQoS.AT_LEAST_ONCE,
            false,
            false,
            result -> {
                if (result.succeeded()) {
                    logger.info("Status published successfully: {}", message);
                } else {
                    logger.error("Failed to publish status: {}", result.cause().getMessage());
                }
            }
        );
    }
}