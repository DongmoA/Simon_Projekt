package com.example.game;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.vertx.core.Future;
import io.vertx.core.Promise;
import io.vertx.core.Vertx;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;

import com.example.database.DatabaseClient;
import com.example.game.GameModel.GameState;
import com.example.game.GameModel.PlayerState;
import com.example.game.GameModel.PlayerStatus;

/**
 * Manages multiplayer game sessions for Simon Game
 */
public class GameStateManager {

    private static final Logger logger = LoggerFactory.getLogger(GameStateManager.class);

    private static GameStateManager instance;
    private final EventBus eventBus;
    private final Vertx vertx;

    private static final int MIN_PLAYERS = 2;
    private static final int MAX_PLAYERS = 10;
    
    private GameState gameState = GameState.WAITING;
    private ScheduledFuture<?> countdownTask;
    
    private final Map<Integer, PlayerState> playerStates = new ConcurrentHashMap<>(); // playerId -> PlayerState
    private int currentLobbyId = -1;
    private int joinOrderCounter = 1;

    private GameStateManager(Vertx vertx) {
        this.vertx = vertx;
        this.eventBus = vertx.eventBus();
        logger.info("GameStateManager initialized");
    }

    public static synchronized GameStateManager getInstance(Vertx vertx) {
        if (instance == null) {
            instance = new GameStateManager(vertx);
        }
        return instance;
    }

    /**
     * Create a fresh session with no players. Always resets any previous state.
     */
    public Future<JsonObject> createSessionOnly() {
        Promise<JsonObject> promise = Promise.promise();

        // Always reset in-memory state to guarantee an empty session
        if (currentLobbyId != -1 || !playerStates.isEmpty()) {
            cancelCountdown();
            playerStates.clear();
            gameState = GameState.WAITING;
            currentLobbyId = -1;
            joinOrderCounter = 1;
        }

        createNewLobby()
            .onSuccess(lobbyId -> {
                currentLobbyId = lobbyId;
                gameState = GameState.WAITING;
                joinOrderCounter = 1;

                logger.info("Session created successfully with lobbyId: {} (empty)", currentLobbyId);
                promise.complete(getSessionInfo());
            })
            .onFailure(error -> {
                logger.error("Failed to create lobby: {}", error.getMessage());
                promise.fail("Failed to create session");
            });

        return promise.future();
    }

    /**
     * Join existing session - fails if no active session
     */
    public Future<JsonObject> joinSession(int playerId) {
        Promise<JsonObject> promise = Promise.promise();

        DatabaseClient.getPlayerProfile(playerId)
            .onSuccess(profile -> {
                if (profile == null) {
                    promise.fail("Player not found");
                    return;
                }

                String username = profile.getString("username");
                Integer avatarBoxed = profile.getInteger("avatar");
                int avatarId = avatarBoxed != null ? avatarBoxed.intValue() : 1;

                // Require an active session
                if (currentLobbyId == -1) {
                    promise.fail("No active session. Create a session first");
                    return;
                }
                addPlayerToSession(playerId, username, avatarId, promise);
            })
            .onFailure(error -> {
                logger.error("Failed to get player profile: {}", error.getMessage());
                promise.fail("Player profile not found");
            });

        return promise.future();
    }

    /**
     * Join session with provided avatar (for MQTT requests)
     */
    public Future<JsonObject> joinSessionWithAvatar(int playerId, String username, Integer avatarId) {
        Promise<JsonObject> promise = Promise.promise();

        // Use provided avatar or default to 1
        int finalAvatarId = (avatarId != null && avatarId > 0) ? avatarId : 1;

        // Require an active session
        if (currentLobbyId == -1) {
            promise.fail("No active session. Create a session first");
            return promise.future();
        }
        
        addPlayerToSession(playerId, username, finalAvatarId, promise);
        return promise.future();
    }

    /**
     * Add player to current session
     */
    private void addPlayerToSession(int playerId, String username, int avatarId, Promise<JsonObject> promise) {
        if (playerStates.containsKey(playerId)) {
            // Player already in session
            promise.complete(getSessionInfo());
            return;
        }

        if (playerStates.size() >= MAX_PLAYERS) {
            promise.fail("Session is full");
            return;
        }

        // Add player to database lobby
        DatabaseClient.addPlayerToLobby(currentLobbyId, playerId, joinOrderCounter++)
            .onSuccess(added -> {
                if (added) {
                    // Add to local state
                    PlayerState playerState = new PlayerState(username);
                    playerState.avatarId = avatarId;
                    playerState.status = PlayerStatus.WAITING; // Default waiting state
                    playerStates.put(playerId, playerState);

                    logger.info("Player {} (ID: {}) joined session {}", username, playerId, currentLobbyId);

                    // Notify via EventBus and MQTT lobby session update
                    JsonObject update = getSessionInfo();
                    update.put("lastEvent", "player_joined").put("joinedPlayerId", playerId).put("joinedAvatarId", avatarId);
                    eventBus.publish("session.player.joined", new JsonObject()
                        .put("playerId", playerId)
                        .put("username", username)
                        .put("avatarId", avatarId));
                    // Publish MQTT lobby update
                    publishLobbyUpdate(update);

                    promise.complete(getSessionInfo());
                } else {
                    promise.fail("Failed to add player to session");
                }
            })
            .onFailure(error -> {
                logger.error("Failed to add player to lobby: {}", error.getMessage());
                promise.fail("Database error");
            });
    }

    /**
     * Update player ready status
     */
    public Future<JsonObject> updatePlayerStatus(int playerId, boolean isReady) {
        Promise<JsonObject> promise = Promise.promise();

        PlayerState playerState = playerStates.get(playerId);
        if (playerState == null) {
            promise.fail("Player not in session");
            return promise.future();
        }

        // Update status
        playerState.status = isReady ? PlayerStatus.READY : PlayerStatus.WAITING;

        String username = playerState.username;
        logger.info("Player {} (ID: {}) status updated to: {}", username, playerId, isReady ? "READY" : "WAITING");

        // Notify via EventBus
        eventBus.publish("session.player.ready", new JsonObject()
            .put("playerId", playerId)
            .put("username", username)
            .put("isReady", isReady));
        // Publish MQTT lobby update
        JsonObject update = getSessionInfo();
        update.put("lastEvent", "player_ready").put("playerId", playerId).put("isReady", isReady);
        publishLobbyUpdate(update);

        // Check if game can start
        if (isReady && canStartGame()) {
            startCountdown();
        }

        promise.complete(getSessionInfo());
        return promise.future();
    }

    /**
     * Remove player from session
     */
    public Future<Boolean> removePlayer(int playerId) {
        Promise<Boolean> promise = Promise.promise();

        PlayerState removed = playerStates.remove(playerId);
        if (removed == null) {
            promise.complete(false);
            return promise.future();
        }

        DatabaseClient.removePlayerFromLobby(currentLobbyId, playerId)
            .onSuccess(ok -> {
                logger.info("Player {} removed from session", playerId);

                // Notify via EventBus
                eventBus.publish("session.player.left", new JsonObject()
                    .put("playerId", playerId)
                    .put("username", removed.username));

                // Publish MQTT lobby update
                JsonObject update = getSessionInfo();
                update.put("lastEvent", "player_left").put("playerId", playerId);
                publishLobbyUpdate(update);

                // Cancel countdown if not enough players
                if (playerStates.size() < MIN_PLAYERS && countdownTask != null) {
                    cancelCountdown();
                }

                promise.complete(true);
            })
            .onFailure(error -> {
                logger.error("Failed to remove player from lobby: {}", error.getMessage());
                promise.complete(false);
            });

        return promise.future();
    }

    /**
     * Player leaves session (alias for removePlayer for clarity)
     */
    public Future<JsonObject> leaveSession(int playerId) {
        Promise<JsonObject> promise = Promise.promise();

        removePlayer(playerId)
            .onSuccess(removed -> {
                if (removed) {
                    JsonObject sessionInfo = getSessionInfo();
                    promise.complete(sessionInfo);
                } else {
                    promise.fail("Player not found in session");
                }
            })
            .onFailure(error -> {
                promise.fail(error);
            });

        return promise.future();
    }

    /**
     * Get current session information
     */
    public JsonObject getSessionInfo() {
        JsonArray playersArray = new JsonArray();
        
        playerStates.forEach((playerId, playerState) -> {
            JsonObject playerInfo = new JsonObject()
                .put("playerId", playerId)
                .put("username", playerState.username)
                .put("status", playerState.status.toString())
                .put("score", playerState.score)
                .put("avatarId", playerState.avatarId);
            playersArray.add(playerInfo);
        });

        JsonObject session = new JsonObject()
            .put("sessionId", currentLobbyId)
            .put("state", gameState.toString())
            .put("playerCount", playerStates.size())
            .put("maxPlayers", MAX_PLAYERS)
            .put("minPlayers", MIN_PLAYERS)
            .put("players", playersArray)
            .put("canStart", canStartGame());

        // Ensure consistent fields even when no session exists
        if (currentLobbyId == -1) {
            session.put("state", GameState.WAITING.toString());
        }
        return session;
    }

    /**
     * Check if game can start countdown - requires at least 2 ready players
     */
    private boolean canStartGame() {
        int playerCount = playerStates.size();
        // Check if at least 2 players are ready (not all players)
        long readyPlayers = playerStates.values().stream()
            .filter(player -> player.status == PlayerStatus.READY)
            .count();
        return playerCount >= MIN_PLAYERS && readyPlayers >= MIN_PLAYERS && gameState == GameState.WAITING;
    }

    /**
     * Start countdown before game begins
     */
    private void startCountdown() {
        if (countdownTask != null || gameState != GameState.WAITING) {
            return;
        }

        gameState = GameState.COUNTDOWN;
        logger.info("Starting countdown with {} players", playerStates.size());

        final int[] seconds = {10}; // 10 second countdown
        countdownTask = Executors.newSingleThreadScheduledExecutor().scheduleAtFixedRate(() -> {
            if (seconds[0] <= 0) {
                startGame();
                countdownTask.cancel(false);
                countdownTask = null;
            } else {
                eventBus.publish("session.countdown", new JsonObject()
                    .put("seconds", seconds[0])
                    .put("sessionId", currentLobbyId));
                seconds[0]--;
            }
        }, 0, 1, TimeUnit.SECONDS);

        eventBus.publish("session.countdown.started", new JsonObject()
            .put("sessionId", currentLobbyId)
            .put("playerCount", playerStates.size()));
        publishLobbyUpdate(getSessionInfo().put("lastEvent", "countdown_started"));
    }

    /**
     * Cancel countdown
     */
    private void cancelCountdown() {
        if (countdownTask != null) {
            countdownTask.cancel(false);
            countdownTask = null;
            gameState = GameState.WAITING;
            
            logger.info("Countdown cancelled - not enough players");
            eventBus.publish("session.countdown.cancelled", new JsonObject()
                .put("sessionId", currentLobbyId));
            publishLobbyUpdate(getSessionInfo().put("lastEvent", "countdown_cancelled"));
        }
    }

    /**
     * Start the actual game
     */
    private void startGame() {
        gameState = GameState.PLAYING;
        
        logger.info("Game started with {} players in session {}", playerStates.size(), currentLobbyId);
        
        // ✅ CORRECTION CRITIQUE : Déclencher le GameService pour démarrer les séquences
        eventBus.publish("game.control.start", new JsonObject()
            .put("sessionId", currentLobbyId)
            .put("playerCount", playerStates.size())
            .put("requestedBy", "GameStateManager"));
        
        eventBus.publish("session.game.started", new JsonObject()
            .put("sessionId", currentLobbyId)
            .put("playerCount", playerStates.size())
            .put("redirectUrl", "http://localhost:81"));
        publishLobbyUpdate(getSessionInfo().put("lastEvent", "game_started"));
        
        logger.info("🎮 GameService start triggered for session {}", currentLobbyId);
    }

    /**
     * Reset session
     */
    public void resetSession() {
        playerStates.clear();
        gameState = GameState.WAITING;
        currentLobbyId = -1;
        joinOrderCounter = 1;

        if (countdownTask != null) {
            countdownTask.cancel(false);
            countdownTask = null;
        }

        logger.info("Session reset");
        eventBus.publish("session.reset", "Session reset");
        publishLobbyUpdate(getSessionInfo().put("lastEvent", "session_reset"));
    }

    // ==================== GETTERS ====================

    public GameState getGameState() {
        return gameState;
    }

    public int getCurrentLobbyId() {
        return currentLobbyId;
    }

    public int getPlayerCount() {
        return playerStates.size();
    }

    public boolean hasPlayer(int playerId) {
        return playerStates.containsKey(playerId);
    }

    // ==================== PRIVATE HELPER METHODS ====================

    private Future<Integer> createNewLobby() {
        return DatabaseClient.createLobby("Simon Multiplayer Session", MAX_PLAYERS);
    }

    // Publish current session state to MQTT lobby update topic
    private void publishLobbyUpdate(JsonObject session) {
        try {
            // Use MqttService via MqttController obtained from MqttVerticle through EventBus isn't trivial here.
            // Simpler approach: emit EventBus and let MqttController mirror if needed; but we can also directly access via a static singleton if present.
            // Here we broadcast over EventBus; MqttController can listen and publish.
            eventBus.publish("lobby.session.update", session);
        } catch (Exception ignored) {}
    }
}