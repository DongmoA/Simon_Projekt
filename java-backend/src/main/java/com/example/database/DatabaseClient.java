package com.example.database;

import org.mindrot.jbcrypt.BCrypt;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.vertx.core.Future;
import io.vertx.core.Vertx;
import io.vertx.core.json.JsonObject;
import io.vertx.jdbcclient.JDBCPool;
import io.vertx.sqlclient.PoolOptions;
import io.vertx.core.Promise;
import io.vertx.sqlclient.Row;
import io.vertx.sqlclient.Tuple;

public class DatabaseClient {

    private static final Logger logger = LoggerFactory.getLogger(DatabaseClient.class);
    private static JDBCPool jdbcPool;

    private DatabaseClient() { // Singleton
    }

    public static void initialize(Vertx vertx, JsonObject config) {
        if (jdbcPool != null) {
            logger.warn("DatabaseClient is already initialized!");
            return;
        }

        try {
            logger.info("🔍 Checking Config: {}", config.encodePrettily());

            // Validate Config Fields
            validateConfig(config);

            // Create JDBC Pool
            jdbcPool = JDBCPool.pool(vertx,
                    new io.vertx.jdbcclient.JDBCConnectOptions()
                            .setJdbcUrl("jdbc:mariadb://" + config.getString("DB_HOST") + ":"
                                    + config.getInteger("DB_PORT") + "/" + config.getString("DB_NAME"))
                            .setUser(config.getString("DB_USER"))
                            .setPassword(config.getString("DB_PASSWORD")),
                    new PoolOptions().setMaxSize(5)
            );

            logger.info("✅ Database connection pool initialized successfully.");

            // Test Database Connection
            testDatabaseConnection();
        } catch (Exception e) {
            logger.error("❌ Failed to initialize DatabaseClient: {}", e.getMessage());
            throw new RuntimeException("Database initialization failed", e);
        }
    }

    public static JDBCPool getInstance() {
        if (jdbcPool == null) {
            throw new IllegalStateException("❌ DatabaseClient not initialized! Call initialize() first.");
        }
        return jdbcPool;
    }

    private static void validateConfig(JsonObject config) {
        logger.info("🔍 Checking Config: {}", config.encodePrettily());

        if (!config.containsKey("DB_HOST") || !config.containsKey("DB_PORT")
                || !config.containsKey("DB_NAME") || !config.containsKey("DB_USER")
                || !config.containsKey("DB_PASSWORD")) {
            throw new IllegalArgumentException("❌ Missing required database configuration parameters!");
        }
    }

    private static void testDatabaseConnection() {
        jdbcPool.query("SELECT 1").execute()
                .onSuccess(rows -> logger.info("✅ Database connection test successful!"))
                .onFailure(err -> logger.error("❌ Database connection test failed: {}", err.getMessage()));
    }

    /**
     * Update the Player's username 
     */
    public static Future<Boolean> updateUsername(int playerId, String newUsername) {
        Promise<Boolean> promise = Promise.promise();
        
        String sql = "UPDATE Players SET username = ? WHERE PID = ? AND NOT EXISTS (SELECT 1 FROM Players WHERE username = ? AND PID != ?)";
        
        getInstance().preparedQuery(sql)
            .execute(Tuple.of(newUsername, playerId, newUsername, playerId))
            .onSuccess(rows -> {
                boolean updated = rows.rowCount() > 0;
                promise.complete(updated);
                
                if (updated) {
                    logger.info("Username updated successfully for player ID: {}", playerId);
                } else {
                    logger.warn("Failed to update username for player ID: {} (player not found or username exists)", playerId);
                }
            })
            .onFailure(err -> {
                logger.error("Database error updating username: {}", err.getMessage());
                promise.fail(err);
            });
        
        return promise.future();
    }

    /**
     * Update the avatar of the Player 
     */
    public static Future<Boolean> updatePlayerAvatar(int playerId, int avatarId) {
        Promise<Boolean> promise = Promise.promise();
        
        String sql = "UPDATE Players SET avatar = ? WHERE PID = ?";
        
        getInstance().preparedQuery(sql)
            .execute(Tuple.of(avatarId, playerId))
            .onSuccess(rows -> {
                boolean updated = rows.rowCount() > 0;
                promise.complete(updated);
                
                if (updated) {
                    logger.info("Avatar updated successfully for player ID: {} to avatar: {}", playerId, avatarId);
                } else {
                    logger.warn("Failed to update avatar for player ID: {} (player not found)", playerId);
                }
            })
            .onFailure(err -> {
                logger.error("Database error updating avatar: {}", err.getMessage());
                promise.fail(err);
            });
        
        return promise.future();
    }

    /**
     * ✅ NOUVEAU : Update the Controller's username 
     */
    public static Future<Boolean> updateControllerUsername(String controllerId, String newUsername) {
        Promise<Boolean> promise = Promise.promise();
        
        // ✅ CORRIGÉ : Trouver le playerId associé au controllerId et mettre à jour le nom
        // 1. D'abord, chercher le playerId dans la table lobby_players via le controllerId
        // 2. Ensuite, mettre à jour le nom dans la table Players
        
        String findPlayerSql = "SELECT lp.player_id FROM lobby_players lp " +
                              "JOIN Players p ON lp.player_id = p.PID " +
                              "WHERE lp.controller_id = ?";
        
        getInstance().preparedQuery(findPlayerSql)
            .execute(Tuple.of(controllerId))
            .onSuccess(rows -> {
                if (rows.size() > 0) {
                    int playerId = rows.iterator().next().getInteger("player_id");
                    logger.info("Found player ID {} for controller {}", playerId, controllerId);
                    
                    // Maintenant mettre à jour le nom dans la table Players
                    String updateUsernameSql = "UPDATE Players SET username = ? WHERE PID = ?";
                    
                    getInstance().preparedQuery(updateUsernameSql)
                        .execute(Tuple.of(newUsername, playerId))
                        .onSuccess(updateRows -> {
                            boolean updated = updateRows.rowCount() > 0;
                            promise.complete(updated);
                            
                            if (updated) {
                                logger.info("Controller username updated successfully for controller: {} (player: {})", controllerId, playerId);
                            } else {
                                logger.warn("Failed to update username for player ID: {} (player not found)", playerId);
                            }
                        })
                        .onFailure(updateErr -> {
                            logger.error("Database error updating username: {}", updateErr.getMessage());
                            promise.fail(updateErr);
                        });
                        
                } else {
                    logger.warn("No player found for controller: {}", controllerId);
                    promise.complete(false);
                }
            })
            .onFailure(err -> {
                logger.error("Database error finding player for controller: {}", err.getMessage());
                promise.fail(err);
            });
        
        return promise.future();
    }

    /**
     * Get the Player Profile
     */
    public static Future<JsonObject> getPlayerProfile(int playerId) {
        Promise<JsonObject> promise = Promise.promise();
        
        String sql = "SELECT PID, username, avatar FROM Players WHERE PID = ?";
        
        getInstance().preparedQuery(sql)
            .execute(Tuple.of(playerId))
            .onSuccess(rows -> {
                if (rows.size() > 0) {
                    Row row = rows.iterator().next();
                    Integer avatarIdObj = row.getInteger("avatar");
                    int avatarId = (avatarIdObj != null) ? avatarIdObj : 1;
                    
                    JsonObject player = new JsonObject()
                        .put("playerId", row.getInteger("PID"))
                        .put("username", row.getString("username"))
                        .put("avatar", avatarId)
                        .put("avatarUrl", "/api/avatars/" + avatarId);
                    
                    promise.complete(player);
                    logger.info("Player profile retrieved for ID: {}", playerId);
                } else {
                    promise.complete(null);
                    logger.warn("Player not found with ID: {}", playerId);
                }
            })
            .onFailure(err -> {
                logger.error("Database error getting player profile: {}", err.getMessage());
                promise.fail(err);
            });
        
        return promise.future();
    }

    /**
     * Create a new lobby
     */
    public static Future<Integer> createLobby(String lobbyName, int totalPlayers) {
        Promise<Integer> promise = Promise.promise();
        String sql = "INSERT INTO Lobby (Lobby_name, total_players) VALUES (?, ?)";

        getInstance().preparedQuery(sql)
            .execute(Tuple.of(lobbyName, totalPlayers))
            .onSuccess(rows -> {
                // For MariaDB/MySQL, get the last inserted ID
                getInstance().query("SELECT LAST_INSERT_ID() as lobbyId")
                    .execute()
                    .onSuccess(idRows -> {
                        if (idRows.size() > 0) {
                            int lobbyId = idRows.iterator().next().getInteger("lobbyId");
                            promise.complete(lobbyId);
                            logger.info("Lobby created with ID: {}", lobbyId);
                        } else {
                            promise.fail("Failed to get lobby ID after creation");
                        }
                    })
                    .onFailure(err -> {
                        logger.error("Error getting lobby ID: {}", err.getMessage());
                        promise.fail(err);
                    });
            })
            .onFailure(err -> {
                logger.error("Error creating lobby: {}", err.getMessage());
                promise.fail(err);
            });
        
        return promise.future();
    }

    /**
     * Add player to lobby
     */
    public static Future<Boolean> addPlayerToLobby(int lobbyId, int playerId, int joinOrder) {
        Promise<Boolean> promise = Promise.promise();

        String sql = "INSERT INTO lobby_players (lobby_id, player_id, join_order, final_position) VALUES (?, ?, ?, ?)";

        getInstance().preparedQuery(sql)
            .execute(Tuple.of(lobbyId, playerId, joinOrder, 99))  // 99: default "not eliminated"
            .onSuccess(rows -> {
                logger.info("✅ Player {} added to lobby {}.", playerId, lobbyId);
                promise.complete(true);
            })
            .onFailure(err -> {
                logger.error("❌ Error adding player to lobby: {}", err.getMessage());
                promise.fail(err);
            });

        return promise.future();
    }

    /**
     * Remove player from lobby
     */
    public static Future<Boolean> removePlayerFromLobby(int lobbyId, int playerId) {
        Promise<Boolean> promise = Promise.promise();

        String sql = "DELETE FROM lobby_players WHERE lobby_id = ? AND player_id = ?";

        getInstance().preparedQuery(sql)
            .execute(Tuple.of(lobbyId, playerId))
            .onSuccess(rows -> {
                boolean removed = rows.rowCount() > 0;
                logger.info(removed ? "✅ Player removed." : "⚠️ No player to remove.");
                promise.complete(removed);
            })
            .onFailure(err -> {
                logger.error("❌ Error removing player from lobby: {}", err.getMessage());
                promise.fail(err);
            });

        return promise.future();
    }
        
    /**
     * Register a new user in the database after hashing the password
     */
    public static Future<Boolean> registerUser(String username, String password) {
        // Hash the password before storing it
        String hashedPassword = BCrypt.hashpw(password, BCrypt.gensalt());

        // Check if the user already exists
        return jdbcPool.preparedQuery("SELECT COUNT(*) FROM Players WHERE username = ?")
                .execute(Tuple.of(username))
                .compose(countResult -> {
                    if (countResult.iterator().next().getLong(0) > 0) {
                        logger.warn("❌ Registration failed: Username '{}' already exists.", username);
                        return Future.succeededFuture(false); // User already exists
                    } else {
                        // Insert the new user
                        return jdbcPool.preparedQuery("INSERT INTO Players (username, password) VALUES (?, ?)")
                                .execute(Tuple.of(username, hashedPassword))
                                .map(pgRowSet -> {
                                    logger.info("✅ User '{}' registered successfully.", username);
                                    return true;
                                })
                                .recover(e -> {
                                    logger.error("❌ Error registering user '{}': {}", username, e.getMessage());
                                    return Future.failedFuture(e);
                                });
                    }
                })
                .recover(e -> {
                    logger.error("❌ Database query error during registration check for '{}': {}", username, e.getMessage());
                    return Future.failedFuture(e);
                });
    }

    /**
     * Verify user credentials
     */
    public static Future<Boolean> authenticateUser(String username, String password) {
        return jdbcPool.preparedQuery("SELECT password FROM Players WHERE username = ?")
                .execute(Tuple.of(username))
                .map(rows -> {
                    if (rows.iterator().hasNext()) {
                        Row row = rows.iterator().next();
                        String storedHashedPassword = row.getString("password");
                        // Compare the provided password with the stored hash
                        if (BCrypt.checkpw(password, storedHashedPassword)) {
                            logger.info("✅ User '{}' authenticated successfully.", username);
                            return true;
                        } else {
                            logger.warn("❌ Authentication failed: Invalid password for user '{}'.", username);
                            return false;
                        }
                    } else {
                        logger.warn("❌ Authentication failed: User '{}' not found.", username);
                        return false; // User not found
                    }
                })
                .recover(e -> {
                    logger.error("❌ Database query error during authentication for '{}': {}", username, e.getMessage());
                    return Future.failedFuture(e);
                });
    }

    /**
     * Get player profile by username
     */
    public static Future<JsonObject> getPlayerProfileByUsername(String username) {
        Promise<JsonObject> promise = Promise.promise();
        
        String sql = "SELECT PID, username, avatar FROM Players WHERE username = ?";
        
        getInstance().preparedQuery(sql)
            .execute(Tuple.of(username))
            .onSuccess(rows -> {
                if (rows.size() > 0) {
                    Row row = rows.iterator().next();
                    Integer avatarIdObj = row.getInteger("avatar");
                    int avatarId = (avatarIdObj != null) ? avatarIdObj : 1;
                    
                    JsonObject player = new JsonObject()
                        .put("playerId", row.getInteger("PID"))  // Important: playerId
                        .put("username", row.getString("username"))
                        .put("avatar", avatarId)
                        .put("avatarUrl", "/api/avatars/" + avatarId);
                    
                    promise.complete(player);
                    logger.info("Player profile retrieved by username: {}", username);
                } else {
                    promise.fail("Player not found with username: " + username);
                    logger.warn("Player not found with username: {}", username);
                }
            })
            .onFailure(err -> {
                logger.error("Database error getting player profile by username '{}': {}", username, err.getMessage());
                promise.fail(err);
            });
        
        return promise.future();
    }
}