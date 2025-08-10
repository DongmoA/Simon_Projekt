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
        // ========== TOPICS CRITIQUES POUR LES SÉQUENCES ==========
        GAME_SEQUENCE: "game/sequence",              // Réception des séquences Simon
        GAME_RESULTS_ROUND: "game/results/round",    // Résultats de round
        GAME_RESULTS_FINAL: "game/results/final",    // Résultats finaux
        GAME_PLAYERS_LIST: "game/players/list",      // Liste des joueurs
        PLAYER_FEEDBACK: "player/feedback",          // Base topic pour feedback (sera personnalisé)
        PLAYER_INPUT: "player/input",                // Base topic pour input (sera personnalisé)
        PLAYER_TIMEOUT: "player/timeout",            // Base topic pour timeout (sera personnalisé)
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
        LOGIN_RESPONSE: "auth/login/response", // Base topic, will be personalized
        REGISTER_REQUEST: "auth/register/request",
        REGISTER_RESPONSE: "auth/register/response", // Base topic, will be personalized
        LOGOUT: "auth/logout"
    },
    
    // Lobby topics
    LOBBY_TOPICS: {
        JOIN_REQUEST: "lobby/session/join",
        JOIN_RESPONSE: "lobby/session/join/response", // Base topic, will be personalized
        READY_REQUEST: "lobby/session/ready",
        READY_RESPONSE: "lobby/session/ready/response", // Base topic, will be personalized
        LEAVE_REQUEST: "lobby/session/leave",
        LEAVE_RESPONSE: "lobby/session/leave/response" // Base topic, will be personalized
    },
    
    // Avatar topics
    AVATAR_TOPICS: {
        LIST_REQUEST: "avatar/list/request",
        LIST_RESPONSE: "avatar/list/response", // Base topic, will be personalized
        UPDATE_REQUEST: "avatar/update/request",
        UPDATE_RESPONSE: "avatar/update/response" // Base topic, will be personalized
    }
};

// Fonction utilitaire pour construire un topic complet
function buildTopic(topicName, controllerId = null) {
    let baseTopic = null;
    
    if (window.MQTT_CONFIG.TOPICS[topicName]) {
        baseTopic = window.MQTT_CONFIG.TOPICS[topicName];
    } else if (window.MQTT_CONFIG.AUTH_TOPICS[topicName]) {
        baseTopic = window.MQTT_CONFIG.AUTH_TOPICS[topicName];
    } else if (window.MQTT_CONFIG.LOBBY_TOPICS[topicName]) {
        baseTopic = window.MQTT_CONFIG.LOBBY_TOPICS[topicName];
    } else if (window.MQTT_CONFIG.AVATAR_TOPICS[topicName]) {
        baseTopic = window.MQTT_CONFIG.AVATAR_TOPICS[topicName];
    } else {
        console.error('Topic inconnu:', topicName);
        return null;
    }
    
    // For response topics, append controller ID for personalization
    if (controllerId && (topicName.includes('RESPONSE') || topicName.includes('_RESPONSE'))) {
        return window.MQTT_CONFIG.TOPIC_PREFIX + baseTopic + '/' + controllerId;
    }
    
    return window.MQTT_CONFIG.TOPIC_PREFIX + baseTopic;
}

// Fonction pour construire un topic de réponse personnalisé
function buildPersonalizedResponseTopic(baseResponseTopic, controllerId) {
    return window.MQTT_CONFIG.TOPIC_PREFIX + baseResponseTopic + '/' + controllerId;
}

// Fonction utilitaire pour obtenir l'URL de connexion WebSocket
function getWebSocketUrl() {
    return `ws://${window.MQTT_CONFIG.BROKER_URL}:${window.MQTT_CONFIG.BROKER_PORT}`;
}
