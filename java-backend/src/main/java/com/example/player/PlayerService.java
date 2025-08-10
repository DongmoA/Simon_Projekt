package com.example.player;

import io.vertx.core.Future;
import io.vertx.core.Vertx;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;
import io.vertx.ext.web.RoutingContext;
import com.example.database.DatabaseClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Service for player business logic and data operations
 * Responsibility: Business logic, data access, file operations
 */
public class PlayerService {

    private static final Logger logger = LoggerFactory.getLogger(PlayerService.class);
    private static PlayerService instance;
    private Vertx vertx;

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
                                return new JsonObject()
                                    .put("playerId", profile.getInteger("playerId"))
                                    .put("username", username)
                                    .put("avatarId", profile.getInteger("avatar", 1));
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
     * Link controller to player
     */
    public Future<Boolean> linkControllerToPlayer(String controllerId, int playerId) {
        logger.info("Linking controller {} to player {}", controllerId, playerId);
        
        return DatabaseClient.linkControllerToPlayer(controllerId, playerId)
            .onSuccess(result -> {
                if (result) {
                    logger.info("Controller {} linked successfully to player: {}", controllerId, playerId);
                } else {
                    logger.warn("Controller linking failed for controller {} and player {}", controllerId, playerId);
                }
            })
            .onFailure(error -> {
                logger.error("Error linking controller {} to player {}: {}", controllerId, playerId, error.getMessage());
            });
    }

    /**
     * Remove controller from player
     */
    public Future<Boolean> removeController(String controllerId) {
        logger.info("Removing controller: {}", controllerId);
        
        return DatabaseClient.removeController(controllerId)
            .onSuccess(result -> {
                if (result) {
                    logger.info("Controller {} removed successfully", controllerId);
                } else {
                    logger.warn("Controller removal failed for controller {} - not found", controllerId);
                }
            })
            .onFailure(error -> {
                logger.error("Error removing controller {}: {}", controllerId, error.getMessage());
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
}