package com.example.player;

import io.vertx.core.Future;
import io.vertx.core.Vertx;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;
import io.vertx.ext.web.RoutingContext;
import com.example.database.DatabaseClient;
import com.example.game.GameStateManager;

import java.util.List;
import java.util.ArrayList;


import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Service for player business logic and data operations
 * Responsibility: Business logic, data access, file operations
 */
public class PlayerService {

    private static final Logger logger = LoggerFactory.getLogger(PlayerService.class);
    private static PlayerService instance;
    private GameStateManager gameStateManager; // Add GameStateManager
    private Vertx vertx;
    private List<String> controllers = new ArrayList<>();

    private PlayerService() {
        logger.info("PlayerService initialized");
    }

    public static synchronized PlayerService getInstance() {
        if (instance == null) {
            instance = new PlayerService();
        }
        return instance;
    }

    public void setVertx(Vertx vertx) {
        this.vertx = vertx;
        // Initialiser GameStateManager après avoir défini vertx
        this.gameStateManager = GameStateManager.getInstance(vertx);
    }

    // ==================== USER AUTHENTICATION ====================

    /**
     * Register a new user
     */
    public Future<Boolean> registerUser(String username, String password) {
        logger.info("Registering user: {}", username);
        
        return DatabaseClient.registerUser(username, password)
            .onSuccess(result -> {
                if (result) {
                    logger.info("User registered successfully: {}", username);
                } else {
                    logger.warn("Registration failed - username already exists: {}", username);
                }
            })
            .onFailure(error -> {
                logger.error("Registration error for user {}: {}", username, error.getMessage());
            });
    }

    /**
     * Authenticate user and return profile data
     */
    public Future<JsonObject> authenticateUser(String username, String password) {
        logger.info("Authenticating user: {}", username);
        
        return DatabaseClient.authenticateUser(username, password)
            .compose(authenticated -> {
                if (authenticated) {
                    logger.info("Authentication successful for user: {}", username);
                    return DatabaseClient.getPlayerProfileByUsername(username)
                        .map(profile -> {
                            if (profile != null) {
                                // Return essential login data
                                Integer avatarIdObj = profile.getInteger("avatar");
                                int avatarId = (avatarIdObj != null) ? avatarIdObj : 1;
                                
                                return new JsonObject()
                                    .put("playerId", profile.getInteger("playerId"))
                                    .put("username", username)
                                    .put("avatarId", avatarId);
                            } else {
                                logger.error("Profile not found after successful authentication: {}", username);
                                return null;
                            }
                        });
                } else {
                    logger.warn("Authentication failed for user: {}", username);
                    return Future.succeededFuture(null);
                }
            })
            .onFailure(error -> {
                logger.error("Authentication error for user {}: {}", username, error.getMessage());
            });
    }

    // ==================== PLAYER PROFILE MANAGEMENT ====================

    /**
     * Get player profile by ID
     */
    public Future<JsonObject> getPlayerProfile(int playerId) {
        logger.info("Getting profile for player: {}", playerId);
        
        return DatabaseClient.getPlayerProfile(playerId)
            .onSuccess(profile -> {
                if (profile != null) {
                    logger.info("Profile retrieved for player: {}", playerId);
                } else {
                    logger.warn("Profile not found for player: {}", playerId);
                }
            })
            .onFailure(error -> {
                logger.error("Error getting profile for player {}: {}", playerId, error.getMessage());
            });
    }

    /**
     * Update player username
     */
    public Future<Boolean> updateUsername(int playerId, String newUsername) {
        logger.info("Updating username for player {} to: {}", playerId, newUsername);
        
        return DatabaseClient.updateUsername(playerId, newUsername)
            .onSuccess(result -> {
                if (result) {
                    logger.info("Username updated successfully for player: {}", playerId);
                } else {
                    logger.warn("Username update failed for player {} - player not found or username taken", playerId);
                }
            })
            .onFailure(error -> {
                logger.error("Error updating username for player {}: {}", playerId, error.getMessage());
            });
    }

    /**
     * Update player avatar
     */
    public Future<Boolean> updateAvatar(int playerId, int avatarId) {
        logger.info("Updating avatar for player {} to: {}", playerId, avatarId);
        
        return DatabaseClient.updatePlayerAvatar(playerId, avatarId)
            .onSuccess(result -> {
                if (result) {
                    logger.info("Avatar updated successfully for player: {}", playerId);
                } else {
                    logger.warn("Avatar update failed for player {} - player not found", playerId);
                }
            })
            .onFailure(error -> {
                logger.error("Error updating avatar for player {}: {}", playerId, error.getMessage());
            });
    }

    /**
     * ✅ NOUVEAU : Update controller username
     */
    public Future<Boolean> updateControllerUsername(String controllerId, String newUsername) {
        logger.info("Updating username for controller {} to: {}", controllerId, newUsername);
        
        return DatabaseClient.updateControllerUsername(controllerId, newUsername)
            .onSuccess(result -> {
                if (result) {
                    logger.info("Controller username updated successfully for controller: {}", controllerId);
                } else {
                    logger.warn("Controller username update failed for controller {} - controller not found or username taken", controllerId);
                }
            })
            .onFailure(error -> {
                logger.error("Error updating controller username for controller {}: {}", controllerId, error.getMessage());
            });
    }

    // ==================== AVATAR MANAGEMENT ====================

    /**
     * Serve avatar file or generate default SVG
     */public void serveAvatar(RoutingContext ctx, int avatarId) {
    logger.info("Serving avatar: {}", avatarId);                    // Log la demande
    String avatarPath = "avatars/" + avatarId + ".jpeg";      // Construit le chemin
    
    if (vertx != null) {                                            // Vérifie si Vertx disponible
        vertx.fileSystem().readFile(avatarPath, result -> {         // Essaie de lire le fichier
            if (result.succeeded()) {                               // Si fichier trouvé
                // Serve l'image avec headers appropriés
                ctx.response()
                   .putHeader("Content-Type", "image/jpeg")
                   .putHeader("Cache-Control", "public, max-age=86400")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(result.result());
            } else {                                                // Si fichier pas trouvé
                serveDefaultSvgAvatar(ctx, avatarId);               // Fallback vers SVG
            }
        });
    } else {                                                        // Si pas de Vertx
        serveDefaultSvgAvatar(ctx, avatarId);                       // Fallback vers SVG
    }
}

    /**
     * List all available avatars
     */
    public void listAvatars(RoutingContext ctx) {
        logger.info("Listing available avatars");

        JsonArray avatars = new JsonArray();
        
        for (int i = 1; i <= 9; i++) {
            JsonObject avatar = new JsonObject()
                .put("id", i)
                .put("name", "Avatar " + i)
                .put("url", "/api/avatars/" + i);
            avatars.add(avatar);
        }

        JsonObject response = new JsonObject()
            .put("avatars", avatars)
            .put("count", 9);

        ctx.response()
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(response.encode());

        logger.info("Avatar list served successfully");
    }

   

    /**
     * Generate and serve default SVG avatar
     */
    private void serveDefaultSvgAvatar(RoutingContext ctx, int avatarId) {
        String[] colors = {
            "#FF5722", "#4CAF50", "#2196F3", "#FF9800", "#9C27B0",
            "#607D8B", "#795548", "#E91E63", "#009688"
        };
        
        String color = colors[(avatarId - 1) % colors.length];
        
        String avatarSvg = String.format("""
            <svg width="100" height="100" xmlns="http://www.w3.org/2000/svg">
                <defs>
                    <radialGradient id="grad%d" cx="50%%" cy="30%%" r="70%%">
                        <stop offset="0%%" style="stop-color:%s;stop-opacity:1" />
                        <stop offset="100%%" style="stop-color:%s;stop-opacity:0.7" />
                    </radialGradient>
                    <filter id="shadow%d">
                        <feDropShadow dx="2" dy="2" stdDeviation="3" flood-opacity="0.3"/>
                    </filter>
                </defs>
                <circle cx="50" cy="50" r="45" fill="url(#grad%d)" stroke="#ffffff" stroke-width="3" filter="url(#shadow%d)"/>
                <text x="50" y="65" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="white" text-anchor="middle" filter="url(#shadow%d)">%d</text>
            </svg>
            """, avatarId, color, color, avatarId, avatarId, avatarId, avatarId, avatarId);
        
        ctx.response()
           .putHeader("Content-Type", "image/svg+xml")
           .putHeader("Cache-Control", "public, max-age=3600")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(avatarSvg);

        logger.info("Default SVG avatar served for ID: {} with color: {}", avatarId, color);
    }


    /**
     * Handle player joining session
     * POST /api/session/join
     */
    public void handleJoinSession(RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();
        
        if (body == null || !body.containsKey("playerId") || !body.containsKey("username") || !body.containsKey("controllerId")) {
            ctx.response()
               .setStatusCode(400)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject().put("error", "Player ID, username and controller ID required").encode());
            return;
        }

        int playerId = body.getInteger("playerId");
        String username = body.getString("username");
        String controllerId = body.getString("controllerId");
        
        logger.info("Player {} (ID: {}) joining session with controller {}", username, playerId, controllerId);

        // Vérifier si le contrôleur est disponible
        if (!gameStateManager.isControllerAvailable(controllerId)) {
            Integer assignedPlayerId = gameStateManager.getPlayerForController(controllerId);
            ctx.response()
               .setStatusCode(409) // Conflict
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject()
                   .put("success", false)
                   .put("error", "Controller " + controllerId + " is already assigned to player " + assignedPlayerId)
                   .put("assignedToPlayer", assignedPlayerId)
                   .encode());
            return;
        }

        // Utiliser le GameStateManager pour rejoindre la session
        gameStateManager.createOrJoinSession(playerId, controllerId)
            .onSuccess(sessionInfo -> {
                ctx.response()
                   .setStatusCode(200)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", true)
                       .put("session", sessionInfo)
                       .encode());
                
                logger.info("Player {} successfully joined session with controller {}", username, controllerId);
            })
            .onFailure(error -> {
                logger.error("Failed to join session for player {}: {}", username, error.getMessage());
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
    public void handlePlayerReady(RoutingContext ctx) {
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
    
    
   public void handleLeaveSession(RoutingContext ctx) {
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
     * Handle getting session information
     * GET /api/session/info
     */
    public void handleGetSessionInfo(RoutingContext ctx) {
        try {
            JsonObject sessionInfo = gameStateManager.getSessionInfo();
            
            ctx.response()
               .setStatusCode(200)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject()
                   .put("success", true)
                   .put("session", sessionInfo)
                   .encode());
                   
        } catch (Exception e) {
            logger.error("Error getting session info: {}", e.getMessage());
            ctx.response()
               .setStatusCode(500)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject()
                   .put("success", false)
                   .put("error", "Failed to get session info")
                   .encode());
        }
    }

    public void addControllers(String controllerId){
       controllers.add(controllerId);
    }
  
    public void removeControllers(String controllerId){
       controllers.remove(controllerId);
    }

    public void clearControllers () {
        controllers.clear();
    }

    public  void handleGetControllers(RoutingContext ctx) {
        // Obtenir la liste des contrôleurs depuis MqttService si disponible
        final List<String> defaultControllers = new ArrayList<>(controllers);
        
        // Essayer d'obtenir depuis MqttService via EventBus
        vertx.eventBus().request("mqtt.getControllers", new JsonObject(), reply -> {
            List<String> allControllers = defaultControllers;
            
            if (reply.succeeded()) {
                JsonObject result = (JsonObject) reply.result().body();
                if (result.containsKey("controllers")) {
                    allControllers = result.getJsonArray("controllers").getList();
                }
            }
            
            // Filtrer les contrôleurs déjà attribués
            List<String> availableControllers = gameStateManager.getAvailableControllers(allControllers);
            
            // Répondre avec la liste des contrôleurs disponibles
            ctx.response()
                .setStatusCode(200)
                .putHeader("Content-Type", "application/json")
                .putHeader("Access-Control-Allow-Origin", "*")
                .end(new JsonObject()
                    .put("success", true)
                    .put("controllers", new JsonArray(availableControllers))
                    .put("count", availableControllers.size())
                    .put("totalControllers", allControllers.size())
                    .put("assignedControllers", allControllers.size() - availableControllers.size())
                    .encode());
        });
    }
 
    public void  handleReadyController(RoutingContext ctx) {
       ctx.response()
      .setStatusCode(200)
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(new JsonObject()
               .put("controller/ready", true)
               //.put("control", )
               .encode());
   }

   public List<String> getRegisteredControllers(){
     return controllers ; 
   }

   public void handleControllerDisconnect(RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();
        
        if (body == null || !body.containsKey("controllerId")) {
            ctx.response()
               .setStatusCode(400)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject().put("error", "Controller ID required").encode());
            return;
        }

        String controllerId = body.getString("controllerId");
        boolean isExplicitDisconnect = body.getBoolean("disconnect", false);
        
        logger.info("🔌 HTTP disconnect request for controller: {} (explicit: {})", controllerId, isExplicitDisconnect);
        
        // Supprimer le contrôleur
        removeControllers(controllerId);
        
        // Répondre avec succès
        ctx.response()
           .setStatusCode(200)
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(new JsonObject()
               .put("success", true)
               .put("controllerId", controllerId)
               .put("disconnected", true)
               .encode());
        
        logger.info("🔌 Controller {} disconnected via HTTP", controllerId);
    }

    /**
     * Check if a controller is available
     * GET /api/controller/check/{controllerId}
     */
    public void handleCheckControllerAvailability(RoutingContext ctx) {
        String controllerId = ctx.pathParam("controllerId");
        
        if (controllerId == null || controllerId.isEmpty()) {
            ctx.response()
               .setStatusCode(400)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject().put("error", "Controller ID required").encode());
            return;
        }

        boolean isAvailable = gameStateManager.isControllerAvailable(controllerId);
        Integer assignedPlayerId = null;
        
        if (!isAvailable) {
            assignedPlayerId = gameStateManager.getPlayerForController(controllerId);
        }

        ctx.response()
           .setStatusCode(200)
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(new JsonObject()
               .put("success", true)
               .put("controllerId", controllerId)
               .put("available", isAvailable)
               .put("assignedToPlayer", assignedPlayerId)
               .encode());
    }

    /**
     * Handle game start request
     * POST /api/game/start
     */
    public void handleGameStart(RoutingContext ctx) {
        try {
            // Vérifier que tous les joueurs dans le lobby sont ready
            JsonObject sessionInfo = gameStateManager.getSessionInfo();
            JsonArray players = sessionInfo.getJsonArray("players");
            
            if (players == null || players.size() == 0) {
                ctx.response()
                   .setStatusCode(400)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", false)
                       .put("error", "No players in lobby")
                       .encode());
                return;
            }
            
            // Vérifier que tous les joueurs sont ready
            boolean allReady = true;
            List<String> notReadyPlayers = new ArrayList<>();
            
            logger.info("🎮 Checking player statuses for game start:");
            
            for (int i = 0; i < players.size(); i++) {
                JsonObject player = players.getJsonObject(i);
                String status = player.getString("status");
                String username = player.getString("username");
                
                logger.info("🎮 Player {}: status = {}", username, status);
                
                if (!"READY".equals(status)) {
                    allReady = false;
                    notReadyPlayers.add(username);
                }
            }
            
            logger.info("🎮 All players ready: {} (not ready: {})", allReady, notReadyPlayers);
            
            if (!allReady) {
                ctx.response()
                   .setStatusCode(400)
                   .putHeader("Content-Type", "application/json")
                   .putHeader("Access-Control-Allow-Origin", "*")
                   .end(new JsonObject()
                       .put("success", false)
                       .put("error", "Not all players are ready: " + String.join(", ", notReadyPlayers))
                       .encode());
                return;
            }
            
            // Tous les joueurs sont ready, démarrer le jeu
            logger.info("🎮 Starting game with {} ready players", players.size());
            
            // Appeler handleGameStart du MqttService via EventBus
            vertx.eventBus().request("mqtt.game.start", new JsonObject(), reply -> {
                if (reply.succeeded()) {
                    JsonObject result = (JsonObject) reply.result().body();
                    ctx.response()
                       .setStatusCode(200)
                       .putHeader("Content-Type", "application/json")
                       .putHeader("Access-Control-Allow-Origin", "*")
                       .end(new JsonObject()
                           .put("success", true)
                           .put("message", "Game started successfully")
                           .put("playerCount", players.size())
                           .encode());
                } else {
                    logger.error("Failed to start game: {}", reply.cause().getMessage());
                    ctx.response()
                       .setStatusCode(500)
                       .putHeader("Content-Type", "application/json")
                       .putHeader("Access-Control-Allow-Origin", "*")
                       .end(new JsonObject()
                           .put("success", false)
                           .put("error", "Failed to start game: " + reply.cause().getMessage())
                           .encode());
                }
            });
            
        } catch (Exception e) {
            logger.error("Error starting game: {}", e.getMessage());
            ctx.response()
               .setStatusCode(500)
               .putHeader("Content-Type", "application/json")
               .putHeader("Access-Control-Allow-Origin", "*")
               .end(new JsonObject()
                   .put("success", false)
                   .put("error", "Internal server error")
                   .encode());
        }
    }

}


