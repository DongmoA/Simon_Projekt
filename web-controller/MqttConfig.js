/**
 * MqttConfig.js - Configuration des topics MQTT pour Web Controllers
 */
class MqttConfig {
    constructor() {
        this.BASE_PREFIX = window.__ENV__.MQTT_MESSAGE_PREFIX || "group-53/";
        this.CONTROLLER_BASE = this.BASE_PREFIX + "controller/";
    }

    /**
     * Get controller register topic
     * @param {string} controllerId - The unique controller ID (e.g., "web_abc123")
     * @returns {string} Register topic
     */
    getControllerRegisterTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/register";
    }

    /**
     * Get controller ready topic
     * @param {string} controllerId - The unique controller ID
     * @returns {string} Ready topic
     */
    getControllerReadyTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/ready";
    }

    /**
     * Get controller input topic
     * @param {string} controllerId - The unique controller ID
     * @returns {string} Input topic
     */
    getControllerInputTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/input";
    }

    /**
     * Get controller feedback topic
     * @param {string} controllerId - The unique controller ID
     * @returns {string} Feedback topic
     */
    getControllerFeedbackTopic(controllerId) {
        return this.CONTROLLER_BASE + controllerId + "/feedback";
    }
}

export default MqttConfig;