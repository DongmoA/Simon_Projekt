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
        //setupMqttClient();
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
        router.post("/api/session/create").handler(this::handleCreateSession);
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

   
    
    // ==================== SESSION HANDLERS ====================

    /**
     * Handle creating a new session without adding a player
     * POST /api/session/create
     */
    private void handleCreateSession(io.vertx.ext.web.RoutingContext ctx) {
        logger.info("Creating new multiplayer session");

        gameStateManager.createSessionOnly()
            .onSuccess(sessionInfo -> {
                ctx.response()
                   .setStatusCode(201)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", true)
                       .put("session", sessionInfo)
                       .encode());

                // Publier un update lobby immédiatement pour vider l'affichage côté lobby
                vertx.eventBus().publish("lobby.session.update", sessionInfo.copy().put("lastEvent", "session_created"));
                logger.info("Session created successfully");
            })
            .onFailure(error -> {
                logger.error("Failed to create session: {}", error.getMessage());
                ctx.response()
                   .setStatusCode(400)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", false)
                       .put("error", error.getMessage())
                       .encode());
            });
    }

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

        gameStateManager.joinSession(playerId)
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

   
}