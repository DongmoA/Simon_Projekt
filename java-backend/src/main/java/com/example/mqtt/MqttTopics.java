package com.example.mqtt;

/**
 * Centralized MQTT topics configuration for Simon Game
 * Cleaned version with only essential topics
 */
public class MqttTopics {
    // Base prefix from environment or default
    public static final String BASE_PREFIX = System.getenv("MQTT_MESSAGE_PREFIX") != null 
        ? System.getenv("MQTT_MESSAGE_PREFIX") : "group-53/";
    
    // ========== GLOBAL GAME TOPICS ==========
    public static final String GAME_STATUS = BASE_PREFIX + "game/status";
    public static final String GAME_SEQUENCE = BASE_PREFIX + "game/sequence";
    public static final String GAME_TIMER = BASE_PREFIX + "game/timer";
    public static final String GAME_RESULTS_ROUND = BASE_PREFIX + "game/results/round";
    public static final String GAME_RESULTS_FINAL = BASE_PREFIX + "game/results/final";
    public static final String GAME_PLAYERS_LIST = BASE_PREFIX + "game/players/list";
    
    // ========== CONTROL TOPICS ==========
    public static final String CONTROL_GAME_START = BASE_PREFIX + "control/game/start";
    public static final String CONTROL_GAME_STOP = BASE_PREFIX + "control/game/stop";
    
    // ========== PLAYER TOPICS (DYNAMIC) ==========
    public static final String PLAYER_BASE = BASE_PREFIX + "player/";
    
    // Player topic suffixes
    public static final String PLAYER_STATUS_SUFFIX = "/status";
    public static final String PLAYER_INPUT_SUFFIX = "/input";
    public static final String PLAYER_FEEDBACK_SUFFIX = "/feedback";
    
    // ========== CONNECTION TOPICS ==========
    public static final String CONNECTION_STATUS = BASE_PREFIX + "connection/status";
    
    // ========== ERROR TOPICS ==========
    public static final String ERROR_GAME = BASE_PREFIX + "error/game";
    public static final String ERROR_PLAYER = BASE_PREFIX + "error/player/";
    
    // ========== HELPER METHODS FOR DYNAMIC TOPICS ==========
    
    /**
     * Creates player-specific topic with given suffix
     */
    public static String getPlayerTopic(String playerId, String suffix) {
        return PLAYER_BASE + playerId + suffix;
    }
    
    /**
     * Gets player status topic
     */
    public static String getPlayerStatusTopic(String playerId) {
        return getPlayerTopic(playerId, PLAYER_STATUS_SUFFIX);
    }
    
    /**
     * Gets player input topic
     */
    public static String getPlayerInputTopic(String playerId) {
        return getPlayerTopic(playerId, PLAYER_INPUT_SUFFIX);
    }
    
    /**
     * Gets player feedback topic
     */
    public static String getPlayerFeedbackTopic(String playerId) {
        return getPlayerTopic(playerId, PLAYER_FEEDBACK_SUFFIX);
    }
    
    /**
     * Gets player error topic
     */
    public static String getPlayerErrorTopic(String playerId) {
        return ERROR_PLAYER + playerId;
    }
}