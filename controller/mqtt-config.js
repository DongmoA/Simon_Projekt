// Configuration MQTT pour la THM
window.MQTT_CONFIG = {
    // Broker MQTT de la THM
    BROKER_URL: "iti-mqtt.mni.thm.de",
    BROKER_PORT: 9001,
    
    // Credentials du groupe 53
    USERNAME: "group-53",
    PASSWORD: "X4k#sL8yNp1D",
    
    // Préfixe des topics
    TOPIC_PREFIX: "group-53/",
    
    // Topics spécifiques au jeu Simon
    TOPICS: {
        GAME_START: "simon/game/start",
        GAME_STOP: "simon/game/stop",
        GAME_INPUT: "simon/game/input",
        PLAYER_JOIN: "simon/player/join",
        PLAYER_LEAVE: "simon/player/leave",
        PLAYER_READY: "simon/player/ready",
        GAME_STATUS: "game/status",
        GAME_TIMER: "game/timer",
        // Lobby/session topics
        LOBBY_SESSION_JOIN: "lobby/session/join",
        LOBBY_SESSION_JOIN_RESPONSE: "lobby/session/join/response",
        LOBBY_SESSION_LEAVE: "lobby/session/leave",
        LOBBY_SESSION_LEAVE_RESPONSE: "lobby/session/leave/response",
        LOBBY_SESSION_READY: "lobby/session/ready",
        LOBBY_SESSION_READY_RESPONSE: "lobby/session/ready/response",
        LOBBY_SESSION_RESET: "lobby/session/reset",
        LOBBY_SESSION_RESET_RESPONSE: "lobby/session/reset/response"
    },
    
    // Topics d'authentification
    AUTH_TOPICS: {
        LOGIN_REQUEST: "auth/login/request",
        LOGIN_RESPONSE: "auth/login/response",
        REGISTER_REQUEST: "auth/register/request",
        REGISTER_RESPONSE: "auth/register/response",
        LOGOUT: "auth/logout"
    }
};

// Fonction utilitaire pour construire un topic complet
function buildTopic(topicName) {
    if (window.MQTT_CONFIG.TOPICS[topicName]) {
        return window.MQTT_CONFIG.TOPIC_PREFIX + window.MQTT_CONFIG.TOPICS[topicName];
    } else if (window.MQTT_CONFIG.AUTH_TOPICS[topicName]) {
        return window.MQTT_CONFIG.TOPIC_PREFIX + window.MQTT_CONFIG.AUTH_TOPICS[topicName];
    } else {
        console.error('Topic inconnu:', topicName);
        return null;
    }
}

// Fonction utilitaire pour obtenir l'URL de connexion WebSocket
function getWebSocketUrl() {
    return `ws://${window.MQTT_CONFIG.BROKER_URL}:${window.MQTT_CONFIG.BROKER_PORT}`;
}
