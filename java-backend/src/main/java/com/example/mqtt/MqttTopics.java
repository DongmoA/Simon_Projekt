package com.example.mqtt;
/**
 * Centralized MQTT topics configuration for Simon Game
 * Modified version to use controllerId instead of playerId for individual communications
 */
public class MqttTopics {
    // Base prefix from environment or default
    public static final String BASE_PREFIX = System.getenv("MQTT_MESSAGE_PREFIX") != null
            ? System.getenv("MQTT_MESSAGE_PREFIX") : "group-53/";

    // ========== GLOBAL GAME TOPICS ==========
    public static final String GAME_STATUS = BASE_PREFIX + "game/status";
    public static final String GAME_SEQUENCE = BASE_PREFIX + "game/sequence";
    public static final String GAME_TIMER = BASE_PREFIX + "game/timer";
    
    public static final String GAME_RESULTS_FINAL = BASE_PREFIX + "game/results/final";
    

    // ========== CONTROL TOPICS ==========
    public static final String CONTROL_GAME_START = BASE_PREFIX + "control/game/start";
    public static final String CONTROL_GAME_STOP = BASE_PREFIX + "control/game/stop";

    // ========== CONTROLLER TOPICS (DYNAMIC) ==========
    public static final String CONTROLLER_BASE = BASE_PREFIX + "controller/";

    
    // Controller topic suffixes
    public static final String CONTROLLER_INPUT_SUFFIX = "/input";
    public static final String CONTROLLER_FEEDBACK_SUFFIX = "/feedback";
    public static final String CONTROLLER_READY_SUFFIX = "/ready";
    public static final String CONTROLLER_REGISTER_SUFFIX = "/register";

    // ========== CONNECTION TOPICS ==========
    public static final String CONNECTION_STATUS = BASE_PREFIX + "connection/status";
    

    // ========== ERROR TOPICS ==========
    public static final String ERROR_GAME = BASE_PREFIX + "error/game";
    public static final String ERROR_CONTROLLER = BASE_PREFIX + "error/controller/";

    // ========== HELPER METHODS FOR CONTROLLER TOPICS ==========
    
    /**
     * Creates controller-specific topic with given suffix
     * @param controllerId The unique controller ID (e.g., "player_3jya7i")
     * @param suffix The topic suffix
     * @return Complete topic string
     */
    public static String getControllerTopic(String controllerId, String suffix) {
        return CONTROLLER_BASE + controllerId + suffix;
    }

    /**
     * Gets controller input topic
     * @param controllerId The unique controller ID
     * @return Input topic for this specific controller
     */
    public static String getControllerInputTopic(String controllerId) {
        return getControllerTopic(controllerId, CONTROLLER_INPUT_SUFFIX);
    }

    /**
     * Gets controller feedback topic
     * @param controllerId The unique controller ID
     * @return Feedback topic for this specific controller
     */
    public static String getControllerFeedbackTopic(String controllerId) {
        return getControllerTopic(controllerId, CONTROLLER_FEEDBACK_SUFFIX);
    }

    /**
     * Gets controller error topic
     * @param controllerId The unique controller ID
     * @return Error topic for this specific controller
     */
    public static String getControllerErrorTopic(String controllerId) {
        return ERROR_CONTROLLER + controllerId;
    }

     public static String getControllerReadyTopic(String controllerId) {
        return getControllerTopic(controllerId, CONTROLLER_READY_SUFFIX);
    }
 
     
}