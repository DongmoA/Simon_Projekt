package com.example.game;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.Arrays;

import io.vertx.core.AbstractVerticle;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.example.game.GameModel.GameState;
import com.example.game.GameModel.PlayerState;
import com.example.game.GameModel.PlayerStatus;

/**
 * GameService - Complete Simon Game Implementation
 * Handles all game logic, player interactions, and MQTT communication
 * Integrates with GameStateManager and MQTT system
 */
public class GameService extends AbstractVerticle {
    
    private static final Logger logger = LoggerFactory.getLogger(GameService.class);
    
    // Game logic components
    private final Random random = new Random();
    private List<Integer> currentSequence = new ArrayList<>();
    private GameStateManager gameStateManager;
    
    // Game state
    private String currentGameId = null;
    private int currentRound = 0;
    private GameState gameState = GameState.WAITING;
    
    // Player management
    private final Map<String, PlayerGameData> playerGameData = new ConcurrentHashMap<>();
    private final Map<String, Integer> playerCurrentPosition = new ConcurrentHashMap<>();
    private final Map<String, Long> playerResponseTimes = new ConcurrentHashMap<>();
    
    // Timing
    private static final int SEQUENCE_DISPLAY_TIME = 1000; // 1 second per color
    private static final int INPUT_TIMEOUT = 12000; // 12 seconds to complete input (backend authority)
    
    public GameService() {
        logger.info("GameService initialized");
    }
    
    @Override
    public void start() {
        EventBus eventBus = vertx.eventBus();
        gameStateManager = GameStateManager.getInstance(vertx);
        
        // ========== REGISTER ALL EVENT BUS CONSUMERS ==========
        registerGameControlHandlers(eventBus);
        registerPlayerHandlers(eventBus);
        registerMqttIntegrationHandlers(eventBus);
        
        logger.info("✅ GameService started - All EventBus consumers registered");
    }
    
    // ========== GAME CONTROL HANDLERS ==========
    
    private void registerGameControlHandlers(EventBus eventBus) {
        // Game start from MQTT
        eventBus.consumer("game.control.start", msg -> {
            JsonObject data = (JsonObject) msg.body();
            String requestedBy = data.getString("requestedBy", "system");
            logger.info("🎮 Game start requested by: {} - Data: {}", requestedBy, data.encode());
            try {
                startGame();
                logger.info("✅ GameService.startGame() completed successfully");
            } catch (Exception e) {
                logger.error("❌ Error in GameService.startGame(): {}", e.getMessage(), e);
            }
        });
        
        // Game stop from MQTT
        eventBus.consumer("game.control.stop", msg -> {
            JsonObject data = (JsonObject) msg.body();
            String requestedBy = data.getString("requestedBy", "system");
            String reason = data.getString("reason", "Manual stop");
            logger.info("🛑 Game stop requested by: {} - Reason: {}", requestedBy, reason);
            stopGame(reason);
        });
        
        // Original frontend handler (keep for backward compatibility)
        eventBus.consumer("news.sports", message -> {
            logger.info("Reçu depuis le frontend: {}", message.body());
        });
    }
    
    private void registerPlayerHandlers(EventBus eventBus) {
        // Player input from MQTT
        eventBus.consumer("game.player.input", msg -> {
            JsonObject inputData = (JsonObject) msg.body();
            handlePlayerInput(inputData);
        });
        
        // Player connection events
        eventBus.consumer("game.player.connection", msg -> {
            JsonObject data = (JsonObject) msg.body();
            handlePlayerConnection(data);
        });
        
        // Player timeout from MQTT heartbeat monitoring
        eventBus.consumer("game.player.timeout", msg -> {
            JsonObject data = (JsonObject) msg.body();
            handlePlayerTimeout(data);
        });
        
        // Player status updates
        eventBus.consumer("game.player.status.update", msg -> {
            JsonObject data = (JsonObject) msg.body();
            handlePlayerStatusUpdate(data);
        });
    }
    
    private void registerMqttIntegrationHandlers(EventBus eventBus) {
        // Handle game initialization requests
        eventBus.consumer("simon.game.initialize", msg -> {
            JsonObject data = (JsonObject) msg.body();
            logger.info("🚀 Initializing Simon game via MQTT");
            startGame();
        });
        
        // Handle game termination requests
        eventBus.consumer("simon.game.terminate", msg -> {
            JsonObject data = (JsonObject) msg.body();
            logger.info("🔚 Terminating Simon game via MQTT");
            stopGame("Terminated via MQTT");
        });
        
        // Validate player inputs from MQTT
        eventBus.consumer("simon.validate.input", msg -> {
            JsonObject inputData = (JsonObject) msg.body();
            validatePlayerInput(inputData);
        });
        
        // Handle player join/leave events
        eventBus.consumer("simon.player.join", msg -> {
            JsonObject data = (JsonObject) msg.body();
            handlePlayerJoin(data);
        });
        
        eventBus.consumer("simon.player.leave", msg -> {
            JsonObject data = (JsonObject) msg.body();
            handlePlayerLeave(data);
        });
        
        eventBus.consumer("simon.player.eliminate", msg -> {
            JsonObject data = (JsonObject) msg.body();
            handlePlayerElimination(data);
        });
    }
    
    // ========== CORE GAME LOGIC ==========
    
    /**
     * Start a new game
     */
    private void startGame() {
        if (gameStateManager.getPlayerCount() < 2) {
            logger.warn("Cannot start game: need at least 2 players, have {}", gameStateManager.getPlayerCount());
            publishGameError("insufficient_players", "Need at least 2 players to start");
            return;
        }
        
        // Initialize game
        currentGameId = "game_" + System.currentTimeMillis();
        currentRound = 0;
        gameState = GameState.PLAYING;
        currentSequence.clear();
        playerGameData.clear();
        playerCurrentPosition.clear();
        playerResponseTimes.clear();
        
        // Initialize player data
        initializePlayerData();
        
        // Publish game status
        publishGameStatus();
        publishPlayersList();
        
        // Start first round
        startNewRound();
        
        logger.info("🎮 Game started with ID: {} and {} players", currentGameId, gameStateManager.getPlayerCount());
    }
    
    /**
     * Start a new round
     */
    private void startNewRound() {
        currentRound++;
        
        logger.info("🎯 Starting round {} for game {}", currentRound, currentGameId);
        
        // Reset player positions for new round
        playerCurrentPosition.clear();
        playerResponseTimes.clear();
        
        // Generate new sequence (add one more color)
        generateSequence();
        
        // Convert to string colors for display
        List<String> colorSequence = convertSequenceToColors(currentSequence);
        
        logger.info("🎨 Generated sequence for round {}: {}", currentRound, colorSequence);
        
        // Publish sequence to all players via MQTT
        JsonObject sequenceData = new JsonObject()
            .put("gameId", currentGameId)
            .put("round", currentRound)
            .put("sequence", new JsonArray(colorSequence))
            .put("displaySpeed", SEQUENCE_DISPLAY_TIME);
            
        logger.info("📤 Publishing sequence to EventBus: simon.game.sequence - {}", sequenceData.encode());
        vertx.eventBus().publish("simon.game.sequence", sequenceData);
        
        // Start timer for memorization phase
        int memorizationTime = calculateMemorizationTime();
        logger.info("⏰ Starting memorization timer: {}s", memorizationTime);
        publishGameTimer(memorizationTime, "memorization");
        
        // After memorization time, start input phase
        vertx.setTimer(memorizationTime * 1000 + 1000, id -> {
            logger.info("⌨️ Starting input phase for round {}", currentRound);
            startInputPhase();
        });
        
        logger.info("🔄 Round {} started - Sequence: {}", currentRound, colorSequence);
    }
    
    /**
     * Start input phase where players enter their sequence
     */
    private void startInputPhase() {
        publishGameTimer(INPUT_TIMEOUT / 1000, "input");
        
        // Set timeout to end round automatically
        vertx.setTimer(INPUT_TIMEOUT, id -> {
            endRound("timeout");
        });
        
        logger.info("⌨️ Input phase started for round {}", currentRound);
    }
    
    /**
     * Handle player input validation
     */
    private void handlePlayerInput(JsonObject inputData) {
        String playerId = inputData.getString("playerId");
        String color = inputData.getString("color");
        int position = inputData.getInteger("position", -1);
        long responseTime = inputData.getLong("responseTime", 0L);
        
        logger.debug("🎯 Processing input from {}: {} at position {}", playerId, color, position);
        
        // Check if player is active and game is running
        if (gameState != GameState.PLAYING || !playerGameData.containsKey(playerId)) {
            logger.warn("❌ Ignoring input from inactive player or game not running: {}", playerId);
            return;
        }
        
        PlayerGameData playerData = playerGameData.get(playerId);
        if (playerData.status == PlayerStatus.ELIMINATED) {
            logger.debug("❌ Ignoring input from eliminated player: {}", playerId);
            return;
        }
        
        // Validate the input
        int colorInt = mapColorToInt(color);
        boolean isCorrect = checkSequence(colorInt, position);
        
        // Update player position and response time
        playerCurrentPosition.put(playerId, position + 1);
        playerResponseTimes.put(playerId, playerResponseTimes.getOrDefault(playerId, 0L) + responseTime);
        
        if (isCorrect) {
            // Correct input
            publishPlayerFeedback(playerId, "correct", "Good! Continue...", position);
            
            // Check if player completed the sequence
            if (position + 1 >= currentSequence.size()) {
                playerData.score += currentRound * 10; // Score based on round
                publishPlayerFeedback(playerId, "sequence_complete", "Sequence completed!", position);
                logger.info("✅ Player {} completed round {} sequence", playerId, currentRound);
                
                // Check if all active players completed
                checkRoundCompletion();
            }
        } else {
            // Wrong input - eliminate player
            eliminatePlayer(playerId, "wrong_color");
        }
    }
    
    /**
     * Validate player input (called from MQTT)
     */
    private void validatePlayerInput(JsonObject inputData) {
        handlePlayerInput(inputData); // Same logic as handlePlayerInput
    }
    
    /**
     * Check if all active players have completed the round
     */
    private void checkRoundCompletion() {
        long activePlayers = playerGameData.values().stream()
            .filter(p -> p.status == PlayerStatus.ACTIVE)
            .count();
            
        long completedPlayers = playerCurrentPosition.entrySet().stream()
            .filter(entry -> {
                String playerId = entry.getKey();
                int position = entry.getValue();
                PlayerGameData playerData = playerGameData.get(playerId);
                return playerData != null && 
                       playerData.status == PlayerStatus.ACTIVE && 
                       position >= currentSequence.size();
            })
            .count();
        
        if (completedPlayers == activePlayers) {
            // All active players completed - end round
            vertx.setTimer(1000, id -> endRound("completed"));
        }
    }
    
    /**
     * End current round
     */
    private void endRound(String reason) {
        // Calculate results
        List<String> eliminated = new ArrayList<>();
        List<String> remaining = new ArrayList<>();
        String roundWinner = null;
        long bestTime = Long.MAX_VALUE;
        
        for (Map.Entry<String, PlayerGameData> entry : playerGameData.entrySet()) {
            String playerId = entry.getKey();
            PlayerGameData playerData = entry.getValue();
            
            if (playerData.status == PlayerStatus.ELIMINATED) {
                eliminated.add(playerId);
            } else {
                remaining.add(playerId);
                // Find fastest player for round winner
                long playerTime = playerResponseTimes.getOrDefault(playerId, Long.MAX_VALUE);
                if (playerTime < bestTime) {
                    bestTime = playerTime;
                    roundWinner = playerId;
                }
            }
        }
        
        // Publish round results
        publishRoundResults(eliminated, remaining, roundWinner);
        
        // Check game end conditions
        if (remaining.size() <= 1) {
            endGame(remaining.isEmpty() ? null : remaining.get(0));
        } else {
            // Continue to next round after delay
            vertx.setTimer(3000, id -> startNewRound());
        }
        
        logger.info("📊 Round {} ended - Remaining: {}, Eliminated: {}", currentRound, remaining.size(), eliminated.size());
    }
    
    /**
     * End the game
     */
    private void endGame(String winner) {
        gameState = GameState.FINISHED;
        
        // Publish final results
        publishFinalResults(winner);
        publishGameStatus();
        
        logger.info("🏆 Game ended - Winner: {}", winner != null ? winner : "No winner");
        
        // Reset game state after delay
        vertx.setTimer(5000, id -> resetGame());
    }
    
    /**
     * Stop the game
     */
    private void stopGame(String reason) {
        gameState = GameState.FINISHED;
        publishGameStatus();
        
        logger.info("🛑 Game stopped: {}", reason);
        
        vertx.setTimer(2000, id -> resetGame());
    }
    
    /**
     * Reset game state
     */
    private void resetGame() {
        currentGameId = null;
        currentRound = 0;
        gameState = GameState.WAITING;
        currentSequence.clear();
        playerGameData.clear();
        playerCurrentPosition.clear();
        playerResponseTimes.clear();
        
        publishGameStatus();
        
        logger.info("🔄 Game reset - Ready for new game");
    }
    
    // ========== PLAYER MANAGEMENT ==========
    
    private void handlePlayerConnection(JsonObject data) {
        String playerId = data.getString("playerId");
        String status = data.getString("status");
        
        if ("connected".equals(status)) {
            handlePlayerJoin(data);
        } else if ("disconnected".equals(status)) {
            handlePlayerLeave(data);
        }
    }
    
    private void handlePlayerJoin(JsonObject data) {
        String playerId = data.getString("playerId");
        String username = data.getString("username", "Player" + playerId);
        
        if (gameState == GameState.PLAYING) {
            logger.info("👤 Player {} joined during game - will be spectator", username);
            return;
        }
        
        PlayerGameData playerData = new PlayerGameData(username);
        playerGameData.put(playerId, playerData);
        
        publishPlayersList();
        publishGameStatus();
        
        logger.info("👤 Player {} joined game", username);
    }
    
    private void handlePlayerLeave(JsonObject data) {
        String playerId = data.getString("playerId");
        PlayerGameData removed = playerGameData.remove(playerId);
        
        if (removed != null) {
            playerCurrentPosition.remove(playerId);
            playerResponseTimes.remove(playerId);
            
            publishPlayersList();
            publishGameStatus();
            
            // Check if game should end
            if (gameState == GameState.PLAYING && getActivePlayerCount() < 2) {
                endGame(null);
            }
            
            logger.info("👋 Player {} left game", removed.username);
        }
    }
    
    private void handlePlayerTimeout(JsonObject data) {
        String playerId = data.getString("playerId");
        String reason = data.getString("reason", "timeout");
        Integer sequencePosition = data.getInteger("sequencePosition", -1);
        
        // ✅ Gestion des différents types de timeout
        String eliminationReason = switch (reason) {
            case "no_input" -> "no_input";
            case "incomplete_sequence" -> "incomplete_sequence";
            case "input_timeout" -> "timeout";
            default -> "timeout";
        };
        
        logger.info("⏰ Player {} timeout - reason: {}, position: {}", 
                   playerId, reason, sequencePosition);
        
        eliminatePlayer(playerId, eliminationReason);
    }
    
    private void handlePlayerStatusUpdate(JsonObject data) {
        String playerId = data.getString("playerId");
        String status = data.getString("status");
        
        PlayerGameData playerData = playerGameData.get(playerId);
        if (playerData != null) {
            logger.debug("👤 Player {} status updated to: {}", playerData.username, status);
        }
    }
    
    private void handlePlayerElimination(JsonObject data) {
        String playerId = data.getString("playerId");
        String reason = data.getString("reason", "unknown");
        eliminatePlayer(playerId, reason);
    }
    
    private void eliminatePlayer(String playerId, String reason) {
        PlayerGameData playerData = playerGameData.get(playerId);
        if (playerData == null) {
            return;
        }
        
        playerData.status = PlayerStatus.ELIMINATED;
        
        // Send elimination feedback
        String message = switch (reason) {
            case "wrong_color" -> "Wrong color! You're eliminated.";
            case "timeout" -> "Time's up! You're eliminated.";
            case "no_input" -> "No input detected! You're eliminated.";
            case "incomplete_sequence" -> "Incomplete sequence! You're eliminated.";
            default -> "You've been eliminated.";
        };
        
        publishPlayerFeedback(playerId, "eliminated", message, -1);
        
        logger.info("❌ Player {} eliminated: {}", playerData.username, reason);
        
        // Check if game should end
        int activeCount = getActivePlayerCount();
        logger.info("🔍 Active players remaining: {}", activeCount);
        
        if (activeCount <= 0) {
            // Tous les joueurs éliminés - fin de jeu sans gagnant
            logger.info("🏁 All players eliminated - ending game");
            endGame(null);
        } else if (activeCount == 1) {
            // Un seul joueur restant - il gagne
            String winner = getLastActivePlayer();
            logger.info("🏆 Only one player remaining - {} wins!", winner);
            endGame(winner);
        } else {
            // Plusieurs joueurs restants - le jeu continue
            logger.info("🎮 Game continues with {} active players", activeCount);
        }
    }
    
    // ========== HELPER METHODS ==========
    
    private void initializePlayerData() {
        // Initialize game data for all connected players
        JsonObject sessionInfo = gameStateManager.getSessionInfo();
        JsonArray players = sessionInfo.getJsonArray("players", new JsonArray());
        
        for (int i = 0; i < players.size(); i++) {
            JsonObject player = players.getJsonObject(i);
            String playerId = String.valueOf(player.getInteger("playerId"));
            String username = player.getString("username");
            
            PlayerGameData gameData = new PlayerGameData(username);
            playerGameData.put(playerId, gameData);
        }
    }
    
    private int getActivePlayerCount() {
        return (int) playerGameData.values().stream()
            .filter(p -> p.status == PlayerStatus.ACTIVE)
            .count();
    }
    
    private String getLastActivePlayer() {
        return playerGameData.entrySet().stream()
            .filter(entry -> entry.getValue().status == PlayerStatus.ACTIVE)
            .map(Map.Entry::getKey)
            .findFirst()
            .orElse(null);
    }
    
    private int calculateMemorizationTime() {
        // 1 second per color + 1 second buffer
        return currentSequence.size() * SEQUENCE_DISPLAY_TIME / 1000 + 1;
    }
    
    // ========== ORIGINAL SIMON GAME LOGIC METHODS (ENHANCED) ==========
    
    /**
     * Map color string to integer
     */
    public int mapColorToInt(String color) {
        return switch (color.toLowerCase()) {
            case "red" -> 0;
            case "blue" -> 1;
            case "yellow" -> 2;
            case "green" -> 3;
            default -> throw new IllegalArgumentException("Unknown color: " + color);
        };
    }
    
    /**
     * Generate sequence (add one more color)
     */
    private void generateSequence() {
        int val = random.nextInt(4); // 0 to 3
        currentSequence.add(val);
    }
    
    /**
     * Check if received sequence matches at given index
     */
    public boolean checkSequence(int receivedColor, int index) {
        if (index < 0 || index >= currentSequence.size()) {
            return false;
        }
        return currentSequence.get(index) == receivedColor;
    }
    
    /**
     * Convert integer sequence to color strings
     */
    private List<String> convertSequenceToColors(List<Integer> sequence) {
        String[] colors = {"red", "blue", "yellow", "green"};
        List<String> colorSequence = new ArrayList<>();
        for (int colorInt : sequence) {
            colorSequence.add(colors[colorInt]);
        }
        return colorSequence;
    }
    
    /**
     * Reset sequence
     */
    public void reset() {
        currentSequence.clear();
        resetGame();
    }
    
    // ========== MQTT PUBLISHING METHODS ==========
    
    private void publishGameStatus() {
        JsonObject statusData = new JsonObject()
            .put("gameId", currentGameId != null ? currentGameId : "")
            .put("state", gameState.toString())
            .put("totalPlayers", playerGameData.size())
            .put("activePlayers", getActivePlayerCount())
            .put("currentRound", currentRound);
        
        vertx.eventBus().publish("simon.game.status", statusData);
    }
    
    private void publishPlayersList() {
        JsonArray playersArray = new JsonArray();
        
        playerGameData.forEach((playerId, playerData) -> {
            JsonObject playerInfo = new JsonObject()
                .put("playerId", playerId)
                .put("username", playerData.username)
                .put("status", playerData.status.toString())
                .put("score", playerData.score);
            playersArray.add(playerInfo);
        });
        
        JsonObject playersData = new JsonObject()
            .put("gameId", currentGameId != null ? currentGameId : "")
            .put("players", playersArray);
        
        vertx.eventBus().publish("simon.players.list", playersData);
    }
    
    private void publishPlayerFeedback(String playerId, String type, String message, int position) {
        JsonObject feedbackData = new JsonObject()
            .put("playerId", playerId)
            .put("gameId", currentGameId)
            .put("type", type)
            .put("message", message)
            .put("position", position)
            .put("round", currentRound);
        
        vertx.eventBus().publish("simon.player.feedback", feedbackData);
    }
    
    private void publishGameTimer(int seconds, String type) {
        JsonObject timerData = new JsonObject()
            .put("gameId", currentGameId)
            .put("seconds", seconds)
            .put("type", type);
        
        vertx.eventBus().publish("simon.game.timer", timerData);
    }
    
    private void publishRoundResults(List<String> eliminated, List<String> remaining, String roundWinner) {
        JsonObject resultsData = new JsonObject()
            .put("gameId", currentGameId)
            .put("round", currentRound)
            .put("eliminated", new JsonArray(eliminated))
            .put("remaining", new JsonArray(remaining))
            .put("roundWinner", roundWinner);
        
        vertx.eventBus().publish("simon.round.results", resultsData);
    }
    
    private void publishFinalResults(String winner) {
        JsonObject finalData = new JsonObject()
            .put("gameId", currentGameId)
            .put("winner", winner)
            .put("totalRounds", currentRound);
        
        vertx.eventBus().publish("simon.game.results", finalData);
    }
    
    private void publishGameError(String type, String message) {
        JsonObject errorData = new JsonObject()
            .put("type", type)
            .put("message", message)
            .put("gameId", currentGameId);
        
        vertx.eventBus().publish("simon.game.error", errorData);
    }
    
    // ========== INNER CLASS FOR PLAYER GAME DATA ==========
    
    private static class PlayerGameData {
        public String username;
        public PlayerStatus status;
        public int score;
        
        public PlayerGameData(String username) {
            this.username = username;
            this.status = PlayerStatus.ACTIVE;
            this.score = 0;
        }
    }
}