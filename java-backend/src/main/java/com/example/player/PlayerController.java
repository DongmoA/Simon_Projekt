package com.example.player;

import io.vertx.core.Vertx;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.json.JsonObject;
import io.vertx.ext.web.RoutingContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Controller for HTTP request validation and delegation to PlayerService
 * Responsibility: Input validation, HTTP parsing, response formatting
 */
public class PlayerController {
    
    private static final Logger logger = LoggerFactory.getLogger(PlayerController.class);
    private final PlayerService playerService;
    private final EventBus eventBus;

    public PlayerController(Vertx vertx) {
        this.eventBus = vertx.eventBus();
        this.playerService = PlayerService.getInstance();
        this.playerService.setVertx(vertx);
        
        logger.info("PlayerController initialized");
    }

    /**
     * Handle user registration - validate input and delegate to service
     */
    public void handleUserRegistration(RoutingContext ctx) {
        logger.info("Registration request received");

        JsonObject body = ctx.body().asJsonObject();
        
        // HTTP request validation
        if (body == null || !body.containsKey("username") || !body.containsKey("password")) {
            sendErrorResponse(ctx, 400, "Missing username or password");
            return;
        }

        String username = body.getString("username");
        String password = body.getString("password");

        // Basic input validation
        if (username == null || username.trim().isEmpty()) {
            sendErrorResponse(ctx, 400, "Username cannot be empty");
            return;
        }

        if (password == null || password.isEmpty()) {
            sendErrorResponse(ctx, 400, "Password cannot be empty");
            return;
        }

        if (username.trim().length() < 3) {
            sendErrorResponse(ctx, 400, "Username must be at least 3 characters");
            return;
        }

        if (username.trim().length() > 15) {
            sendErrorResponse(ctx, 400, "Username cannot exceed 15 characters");
            return;
        }

        if (password.length() < 4) {
            sendErrorResponse(ctx, 400, "Password must be at least 4 characters");
            return;
        }

        // Delegate to service
        playerService.registerUser(username.trim(), password)
            .onSuccess(result -> {
                if (result) {
                    sendSuccessResponse(ctx, 201, "User registered successfully", 
                        new JsonObject().put("username", username.trim()));
                    
                    // Publish event
                    eventBus.publish("player.events", new JsonObject()
                        .put("type", "USER_REGISTERED")
                        .put("username", username.trim())
                        .put("timestamp", System.currentTimeMillis()));
                } else {
                    sendErrorResponse(ctx, 409, "Username already exists");
                }
            })
            .onFailure(error -> {
                logger.error("Registration failed for user '{}': {}", username, error.getMessage());
                sendErrorResponse(ctx, 500, "Registration failed");
            });
    }

    /**
     * Handle user login - validate input and delegate to service
     */
    public void handleUserLogin(RoutingContext ctx) {
        logger.info("Login request received");

        JsonObject body = ctx.body().asJsonObject();
        
        // HTTP request validation
        if (body == null || !body.containsKey("username") || !body.containsKey("password")) {
            sendErrorResponse(ctx, 400, "Missing username or password");
            return;
        }

        String username = body.getString("username");
        String password = body.getString("password");

        // Basic input validation
        if (username == null || username.trim().isEmpty()) {
            sendErrorResponse(ctx, 400, "Username cannot be empty");
            return;
        }

        if (password == null || password.isEmpty()) {
            sendErrorResponse(ctx, 400, "Password cannot be empty");
            return;
        }

        // Delegate to service
        playerService.authenticateUser(username.trim(), password)
            .onSuccess(playerData -> {
                if (playerData != null) {
                    sendSuccessResponse(ctx, 200, "Login successful", playerData);
                    
                    // Publish event
                    eventBus.publish("player.events", new JsonObject()
                        .put("type", "USER_LOGGED_IN")
                        .put("username", username.trim())
                        .put("playerId", playerData.getInteger("playerId"))
                        .put("timestamp", System.currentTimeMillis()));
                } else {
                    sendErrorResponse(ctx, 401, "Invalid username or password");
                }
            })
            .onFailure(error -> {
                logger.error("Login failed for user '{}': {}", username, error.getMessage());
                sendErrorResponse(ctx, 500, "Login failed");
            });
    }

    /**
     * Handle get player profile - validate ID and delegate to service
     */
    public void handleGetPlayerProfile(RoutingContext ctx) {
        logger.info("Get player profile request received");

        String playerIdParam = ctx.pathParam("playerId");
        
        if (playerIdParam == null || playerIdParam.isEmpty()) {
            sendErrorResponse(ctx, 400, "Player ID is required");
            return;
        }

        try {
            int playerId = Integer.parseInt(playerIdParam);
            
            if (playerId <= 0) {
                sendErrorResponse(ctx, 400, "Invalid player ID");
                return;
            }

            // Delegate to service
            playerService.getPlayerProfile(playerId)
                .onSuccess(profile -> {
                    if (profile != null) {
                        sendDataResponse(ctx, 200, profile);
                    } else {
                        sendErrorResponse(ctx, 404, "Player not found");
                    }
                })
                .onFailure(error -> {
                    logger.error("Get profile failed for player {}: {}", playerId, error.getMessage());
                    sendErrorResponse(ctx, 500, "Failed to get player profile");
                });

        } catch (NumberFormatException e) {
            sendErrorResponse(ctx, 400, "Invalid player ID format");
        }
    }

    /**
     * Handle update username - validate input and delegate to service
     */
    public void handleUpdateUsername(RoutingContext ctx) {
        logger.info("Update username request received");

        JsonObject body = ctx.body().asJsonObject();
        
        // HTTP request validation
        if (body == null || !body.containsKey("playerId") || !body.containsKey("newUsername")) {
            sendErrorResponse(ctx, 400, "Missing playerId or newUsername");
            return;
        }

        try {
            int playerId = body.getInteger("playerId");
            String newUsername = body.getString("newUsername");

            // Input validation
            if (playerId <= 0) {
                sendErrorResponse(ctx, 400, "Invalid player ID");
                return;
            }

            if (newUsername == null || newUsername.trim().isEmpty()) {
                sendErrorResponse(ctx, 400, "New username cannot be empty");
                return;
            }

            if (newUsername.trim().length() < 3) {
                sendErrorResponse(ctx, 400, "Username must be at least 3 characters");
                return;
            }

            if (newUsername.trim().length() > 15) {
                sendErrorResponse(ctx, 400, "Username cannot exceed 15 characters");
                return;
            }

            // Delegate to service
            playerService.updateUsername(playerId, newUsername.trim())
                .onSuccess(result -> {
                    if (result) {
                        sendSuccessResponse(ctx, 200, "Username updated successfully", 
                            new JsonObject()
                                .put("playerId", playerId)
                                .put("newUsername", newUsername.trim()));
                        
                        // Publish event
                        eventBus.publish("player.events", new JsonObject()
                            .put("type", "USERNAME_UPDATED")
                            .put("playerId", playerId)
                            .put("newUsername", newUsername.trim())
                            .put("timestamp", System.currentTimeMillis()));
                    } else {
                        sendErrorResponse(ctx, 404, "Player not found or username already exists");
                    }
                })
                .onFailure(error -> {
                    logger.error("Update username failed for player {}: {}", playerId, error.getMessage());
                    sendErrorResponse(ctx, 500, "Failed to update username");
                });

        } catch (ClassCastException | NullPointerException e) {
            sendErrorResponse(ctx, 400, "Invalid request data format");
        }
    }

    /**
     * Handle update avatar - validate input and delegate to service
     */
    public void handleUpdateAvatar(RoutingContext ctx) {
        logger.info("Update avatar request received");

        JsonObject body = ctx.body().asJsonObject();
        
        // HTTP request validation
        if (body == null || !body.containsKey("playerId") || !body.containsKey("avatarId")) {
            sendErrorResponse(ctx, 400, "Missing playerId or avatarId");
            return;
        }

        try {
            int playerId = body.getInteger("playerId");
            int avatarId = body.getInteger("avatarId");

            // Input validation
            if (playerId <= 0) {
                sendErrorResponse(ctx, 400, "Invalid player ID");
                return;
            }

            if (avatarId < 1 || avatarId > 9) {
                sendErrorResponse(ctx, 400, "Invalid avatar ID. Must be between 1 and 9");
                return;
            }

            // Delegate to service
            playerService.updateAvatar(playerId, avatarId)
                .onSuccess(result -> {
                    if (result) {
                        sendSuccessResponse(ctx, 200, "Avatar updated successfully", 
                            new JsonObject()
                                .put("playerId", playerId)
                                .put("avatarId", avatarId));
                        
                        // Publish event
                        eventBus.publish("player.events", new JsonObject()
                            .put("type", "AVATAR_UPDATED")
                            .put("playerId", playerId)
                            .put("avatarId", avatarId)
                            .put("timestamp", System.currentTimeMillis()));
                    } else {
                        sendErrorResponse(ctx, 404, "Player not found");
                    }
                })
                .onFailure(error -> {
                    logger.error("Update avatar failed for player {}: {}", playerId, error.getMessage());
                    sendErrorResponse(ctx, 500, "Failed to update avatar");
                });

        } catch (ClassCastException | NullPointerException e) {
            sendErrorResponse(ctx, 400, "Invalid request data format");
        }
    }

    /**
     * ✅ NOUVEAU : Handle update controller username - validate input and delegate to service
     */
    public void handleUpdateControllerUsername(RoutingContext ctx) {
        logger.info("Update controller username request received");

        JsonObject body = ctx.body().asJsonObject();
        
        // HTTP request validation
        if (body == null || !body.containsKey("controllerId") || !body.containsKey("newUsername")) {
            sendErrorResponse(ctx, 400, "Missing controllerId or newUsername");
            return;
        }

        try {
            String controllerId = body.getString("controllerId");
            String newUsername = body.getString("newUsername");

            // Input validation
            if (controllerId == null || controllerId.trim().isEmpty()) {
                sendErrorResponse(ctx, 400, "Invalid controller ID");
                return;
            }

            if (newUsername == null || newUsername.trim().isEmpty()) {
                sendErrorResponse(ctx, 400, "New username cannot be empty");
                return;
            }

            if (newUsername.trim().length() < 3) {
                sendErrorResponse(ctx, 400, "Username must be at least 3 characters");
                return;
            }

            if (newUsername.trim().length() > 15) {
                sendErrorResponse(ctx, 400, "Username cannot exceed 15 characters");
                return;
            }

            // Delegate to service
            playerService.updateControllerUsername(controllerId, newUsername.trim())
                .onSuccess(result -> {
                    if (result) {
                        sendSuccessResponse(ctx, 200, "Controller username updated successfully", 
                            new JsonObject()
                                .put("controllerId", controllerId)
                                .put("newUsername", newUsername.trim()));
                        
                        // Publish event
                        eventBus.publish("controller.events", new JsonObject()
                            .put("type", "CONTROLLER_USERNAME_UPDATED")
                            .put("controllerId", controllerId)
                            .put("newUsername", newUsername.trim())
                            .put("timestamp", System.currentTimeMillis()));
                    } else {
                        sendErrorResponse(ctx, 404, "Controller not found or username already exists");
                    }
                })
                .onFailure(error -> {
                    logger.error("Update controller username failed for controller {}: {}", controllerId, error.getMessage());
                    sendErrorResponse(ctx, 500, "Failed to update controller username");
                });

        } catch (ClassCastException | NullPointerException e) {
            sendErrorResponse(ctx, 400, "Invalid request data format");
        }
    }

    /**
     * Handle get avatar - validate ID and delegate to service
     */
    public void handleGetAvatar(RoutingContext ctx) {
        logger.info("Get avatar request received");

        String avatarIdParam = ctx.pathParam("avatarId");
        
        if (avatarIdParam == null || avatarIdParam.isEmpty()) {
            sendErrorResponse(ctx, 400, "Avatar ID is required");
            return;
        }

        try {
            int avatarId = Integer.parseInt(avatarIdParam);
            
            if (avatarId < 1 || avatarId > 9) {
                sendErrorResponse(ctx, 404, "Avatar not found");
                return;
            }

            // Delegate to service - service handles file serving
            playerService.serveAvatar(ctx, avatarId);

        } catch (NumberFormatException e) {
            sendErrorResponse(ctx, 400, "Invalid avatar ID format");
        }
    }

    /**
     * Handle list avatars - delegate to service
     */
    public void handleListAvatars(RoutingContext ctx) {
        logger.info("List avatars request received");
        
        // Simple delegation - no validation needed
        playerService.listAvatars(ctx);
    }

    /**
     * Initialize EventBus listeners for internal communication
     */
    public void initializeEventBusListeners() {
        // Listen for player validation requests from other services
        eventBus.consumer("player.validate", message -> {
            JsonObject request = (JsonObject) message.body();
            int playerId = request.getInteger("playerId");
            
            playerService.getPlayerProfile(playerId)
                .onSuccess(profile -> {
                    JsonObject response = new JsonObject()
                        .put("valid", profile != null)
                        .put("playerId", playerId);
                    message.reply(response);
                })
                .onFailure(error -> {
                    JsonObject response = new JsonObject()
                        .put("valid", false)
                        .put("playerId", playerId);
                    message.reply(response);
                });
        });

        logger.info("EventBus listeners initialized");
    }

    // ==================== PRIVATE HELPER METHODS ====================

    /**
     * Send error response with consistent format
     */
    private void sendErrorResponse(RoutingContext ctx, int statusCode, String message) {
        JsonObject response = new JsonObject()
            .put("success", false)
            .put("error", message);

        ctx.response()
           .setStatusCode(statusCode)
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(response.encode());
    }

    /**
     * Send success response with data
     */
    private void sendSuccessResponse(RoutingContext ctx, int statusCode, String message, JsonObject data) {
        JsonObject response = new JsonObject()
            .put("success", true)
            .put("message", message);

        if (data != null) {
            data.fieldNames().forEach(key -> response.put(key, data.getValue(key)));
        }

        ctx.response()
           .setStatusCode(statusCode)
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(response.encode());
    }

    /**
     * Send data response (for profile, etc.)
     */
    private void sendDataResponse(RoutingContext ctx, int statusCode, JsonObject data) {
        ctx.response()
           .setStatusCode(statusCode)
           .putHeader("Content-Type", "application/json")
           .putHeader("Access-Control-Allow-Origin", "*")
           .end(data.encode());
    }

   public void handleLeaveSession(RoutingContext ctx) {
    playerService.handleLeaveSession(ctx);
   }

   public void handleSessionInfo(RoutingContext ctx) {
    playerService.handleGetSessionInfo(ctx);
   }

   public void handlePlayerReady(RoutingContext ctx) {
    playerService.handlePlayerReady(ctx);
   }

   public void handleJoinSession(RoutingContext ctx) {
    playerService.handleJoinSession(ctx);
   }

   public void handleGetControllers(RoutingContext ctx){
    playerService.handleGetControllers(ctx);
     
   }

   public void  handleReadyControllers(RoutingContext ctx) {
    playerService.handleReadyController(ctx) ;
   }
   
   public void handleControllerDisconnect(RoutingContext ctx) {
    playerService.handleControllerDisconnect(ctx);
   }

   public void handleCheckControllerAvailability(RoutingContext ctx) {
    playerService.handleCheckControllerAvailability(ctx);
   }

   public void handleGameStart(RoutingContext ctx) {
    playerService.handleGameStart(ctx);
   }
}