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

    private DatabaseClient() { // Singelton
    }

    public static void initialize(Vertx vertx, JsonObject config) {
        if (jdbcPool != null) {
            logger.warn("DatabaseClient is already initialized!");
            return;
        }

        try {

            logger.info("🔍 Checking Config: {}", config.encodePrettily());

            // 🔹 Validate Config Fields
            validateConfig(config);

            // 🔹 Create JDBC Pool
            jdbcPool = JDBCPool.pool(vertx,
                    new io.vertx.jdbcclient.JDBCConnectOptions()
                            .setJdbcUrl("jdbc:mariadb://" + config.getString("DB_HOST") + ":"
                                    + config.getInteger("DB_PORT") + "/" + config.getString("DB_NAME"))
                            .setUser(config.getString("DB_USER"))
                            .setPassword(config.getString("DB_PASSWORD")),
                    new PoolOptions().setMaxSize(5)
            );

            logger.info("✅ Database connection pool initialized successfully.");

            // 🔹 Test Database Connection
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


/* 
 * Update the Player's name 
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
 * take the Player Profil
 */
public static Future<JsonObject> getPlayerProfile(int playerId) {
    Promise<JsonObject> promise = Promise.promise();
    
    String sql = "SELECT PID, username, avatar FROM Players WHERE PID = ?";
    
    getInstance().preparedQuery(sql)
        .execute(Tuple.of(playerId))
        .onSuccess(rows -> {
            if (rows.size() > 0) {
                Row row = rows.iterator().next();
                JsonObject player = new JsonObject()
                    .put("playerId", row.getInteger("PID"))
                    .put("username", row.getString("username"))
                    .put("avatar", row.getInteger("avatar"))
                    .put("avatarUrl", "/api/avatars/" + row.getInteger("avatar"));
                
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
     * Registers a new user in the database after hashing the password.
     * @param username The username.
     * @param password The password (will be hashed).
     * @return Future<Boolean> which is true if registration is successful, false otherwise (e.g., username already taken).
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
     * Verifies a user's credentials.
     * @param username The username.
     * @param password The password provided by the user.
     * @return Future<Boolean> which is true if the credentials are valid, false otherwise.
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
 * Récupérer le profil d'un joueur par son username
 * NOUVELLE MÉTHODE À AJOUTER dans DatabaseClient.java
 */
public static Future<JsonObject> getPlayerProfileByUsername(String username) {
    Promise<JsonObject> promise = Promise.promise();
    
    String sql = "SELECT PID, username, avatar FROM Players WHERE username = ?";
    
    getInstance().preparedQuery(sql)
        .execute(Tuple.of(username))
        .onSuccess(rows -> {
            if (rows.size() > 0) {
                Row row = rows.iterator().next();
                JsonObject player = new JsonObject()
                    .put("playerId", row.getInteger("PID"))  // Important: playerId
                    .put("username", row.getString("username"))
                    .put("avatar", row.getInteger("avatar"))
                    .put("avatarUrl", "/api/avatars/" + row.getInteger("avatar"));
                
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
