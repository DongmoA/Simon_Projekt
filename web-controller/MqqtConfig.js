/**
 * MqttConfig.js - Configuration des topics MQTT pour Web Controllers
 */
class MqttConfig {
    constructor() {
        this.BASE_PREFIX = window.__ENV__.MQTT_MESSAGE_PREFIX || "group-53/";
        this.CONTROLLER_BASE = this.BASE_PREFIX + "controller/";
        
        // Topics globaux
        this.GAME_SEQUENCE = this.BASE_PREFIX + "game/sequence";
        this.GAME_STATUS = this.BASE_PREFIX + "game/status";
        this.CONTROL_GAME_START = this.BASE_PREFIX + "control/game/start";
        this.CONTROL_GAME_STOP = this.BASE_PREFIX + "control/game/stop";
    }

    /**
     * Get controller register topic
     */
    getControllerRegisterTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/register";
    }

    /**
     * Get controller ready topic
     */
    getControllerReadyTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/ready";
    }

    /**
     * Get controller input topic
     */
    getControllerInputTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/input";
    }

    /**
     * Get controller feedback topic
     */
    getControllerFeedbackTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/feedback";
    }

    // Topics globaux
    getGameSequenceTopic() {
        return this.GAME_SEQUENCE;
    }

    getGameStatusTopic() {
        return this.GAME_STATUS;
    }

    getGameStartTopic() {
        return this.CONTROL_GAME_START;
    }

    getGameStopTopic() {
        return this.CONTROL_GAME_STOP;
    }
}

export default MqttConfig;