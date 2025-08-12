package com.example.http;

import io.netty.handler.codec.mqtt.MqttQoS;
import io.vertx.core.AbstractVerticle;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.http.HttpMethod;
import io.vertx.core.json.JsonObject;
import io.vertx.core.json.JsonArray;
import io.vertx.ext.web.Router;
import io.vertx.ext.web.handler.BodyHandler;
import io.vertx.ext.web.handler.CorsHandler;
import io.vertx.mqtt.MqttClient;
import io.vertx.mqtt.MqttClientOptions;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

//import com.example.game.GameService;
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
   // private GameService gameService;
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
        //this.gameService = new GameService();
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

        // Session management routes
        router.post("/api/session/join").handler(playerController::handleJoinSession);
        router.get("/api/session/info").handler(playerController::handleSessionInfo);
        router.put("/api/session/ready").handler(playerController::handlePlayerReady);
        router.post("/api/session/leave").handler(playerController::handleLeaveSession);
        router.get("/api/controller/register").handler(playerController::handleGetControllers);
        router.get("/api/controller/ready").handler(playerController::handleReadyControllers);
        router.get("/api/controller/check/:controllerId").handler(playerController::handleCheckControllerAvailability);
        
        // ✅ FUSION : Les DEUX nouvelles routes sont gardées
        // Route de VOUS pour mettre à jour le nom des contrôleurs
        router.put("/api/controller/username").handler(playerController::handleUpdateControllerUsername);
        
        // Game management routes
        router.post("/api/game/start").handler(playerController::handleGameStart);
        
        // ✅ Route de votre COLLÈGUE pour récupérer les données des contrôleurs (scores au lobby)
        router.get("/api/game/controller-data").handler(this::handleGetControllerData);
        
        // Nouveau: Endpoint pour les déconnexions de contrôleurs
        router.post("/api/controller/disconnect").handler(playerController::handleControllerDisconnect);

        logger.info("Routes configured - Player management delegated to PlayerController");
    }

    /**
     * ✅ NOUVEAU : Gère la récupération des données des contrôleurs
     * (Ajouté par votre collègue pour envoyer les scores au lobby)
     */
    private void handleGetControllerData(io.vertx.ext.web.RoutingContext ctx) {
        try {
            // Récupérer les données depuis GameStateManager
            JsonObject controllerData = gameStateManager.getControllerDataForLobby();
            
            ctx.response()
                .putHeader("Content-Type", "application/json")
                .putHeader("Access-Control-Allow-Origin", "*")
                .end(controllerData.encode());
                
            logger.info("📡 Controller data sent to lobby: {} controllers", 
                controllerData.getJsonArray("controllers", new JsonArray()).size());
                
        } catch (Exception e) {
            logger.error("❌ Error getting controller data: {}", e.getMessage(), e);
            
            ctx.response()
                .putHeader("Content-Type", "application/json")
                .putHeader("Access-Control-Allow-Origin", "*")
                .setStatusCode(500)
                .end(new JsonObject()
                    .put("error", "Failed to get controller data")
                    .put("message", e.getMessage())
                    .encode());
        }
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
}