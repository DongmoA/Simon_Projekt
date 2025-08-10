// MQTT service for connecting to THM broker
function getApiBaseUrl() {
    try {
        if (window.API_BASE && typeof window.API_BASE === 'string') {
            return window.API_BASE.replace(/\/$/, '');
        }
    } catch (_) {}
    const host = (typeof window !== 'undefined' && window.location && window.location.hostname) ? window.location.hostname : 'localhost';
    return `http://${host}:8080`;
}

class MqttService {
    constructor() {
        this.client = null;
        this.isConnected = false;
        this.connectionStatusCallback = null;
        this.messageCallback = null;
        this.apiBaseUrl = getApiBaseUrl();
        
        // Bind methods
        this.connect = this.connect.bind(this);
        this.disconnect = this.disconnect.bind(this);
        this.publish = this.publish.bind(this);
        this.subscribe = this.subscribe.bind(this);
        this.login = this.login.bind(this);
        this.register = this.register.bind(this);
    }

    // Connect to MQTT broker
    connect() {
        if (this.client && this.isConnected) {
            console.log('MQTT already connected');
            return Promise.resolve(true);
        }

        return new Promise((resolve, reject) => {
            try {
                // Create MQTT client over WebSocket
                this.client = mqtt.connect(getWebSocketUrl(), {
                    username: window.MQTT_CONFIG.USERNAME,
                    password: window.MQTT_CONFIG.PASSWORD,
                    clientId: `simon-controller-${Date.now()}`,
                    clean: true,
                    reconnectPeriod: 5000,
                    connectTimeout: 30000
                });

                // Connection events
                this.client.on('connect', () => {
                    console.log('✅ Connected to THM MQTT broker');
                    this.isConnected = true;
                    
                    // Update connection status
                    if (this.connectionStatusCallback) {
                        this.connectionStatusCallback(true);
                    }
                    
                    // Subscribe to base topics
                    this.subscribeToBaseTopics();
                    
                    resolve(true);
                });

                // Connection errors
                this.client.on('error', (error) => {
                    console.error('❌ MQTT error:', error);
                    this.isConnected = false;
                    
                    if (this.connectionStatusCallback) {
                        this.connectionStatusCallback(false);
                    }
                    
                    reject(error);
                });

                // Disconnection
                this.client.on('close', () => {
                    console.log('🔌 Disconnected from MQTT broker');
                    this.isConnected = false;
                    
                    if (this.connectionStatusCallback) {
                        this.connectionStatusCallback(false);
                    }
                });

                // Incoming messages
                this.client.on('message', (topic, message) => {
                    console.log(`📨 Message received on ${topic}:`, message.toString());
                    
                    if (this.messageCallback) {
                        this.messageCallback(topic, message.toString());
                    }
                });

                // Reconnect
                this.client.on('reconnect', () => {
                    console.log('🔄 Reconnecting to MQTT...');
                });

            } catch (error) {
                console.error('❌ Error creating MQTT client:', error);
                reject(error);
            }
        });
    }

    // ================= AUTH VIA BACKEND (HTTP) =================
    async login(username, password) {
        const url = `${this.apiBaseUrl}/api/login`;
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });

            const data = await response.json();
            // Normalize error shape
            if (!response.ok || data.success === false) {
                return { success: false, message: data.error || data.message || 'Login fehlgeschlagen' };
            }
            return { success: true, data };
        } catch (error) {
            console.error('❌ HTTP Login error:', error);
            return { success: false, message: 'Netzwerkfehler beim Login' };
        }
    }

    async register(username, password) {
        const url = `${this.apiBaseUrl}/api/register`;
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });

            const data = await response.json();
            if (!response.ok || data.success === false) {
                return { success: false, message: data.error || data.message || 'Registrierung fehlgeschlagen' };
            }
            return { success: true, data };
        } catch (error) {
            console.error('❌ HTTP Register error:', error);
            return { success: false, message: 'Netzwerkfehler bei der Registrierung' };
        }
    }

    // Disconnect from broker
    disconnect() {
        if (this.client && this.isConnected) {
            this.client.end();
            this.client = null;
            this.isConnected = false;
            console.log('🔌 Disconnected from MQTT broker');
            
            if (this.connectionStatusCallback) {
                this.connectionStatusCallback(false);
            }
        }
    }

    // Publish a message
    publish(topic, message) {
        if (!this.client || !this.isConnected) {
            console.warn('⚠️ MQTT not connected, cannot publish');
            return false;
        }

        try {
            let fullTopic;
            
            // ========== GESTION SPÉCIALE POUR LES TOPICS DE JOUEUR ==========
            if (topic === 'PLAYER_INPUT' && window.controllerId) {
                // Construire le topic personnalisé pour l'input du joueur
                fullTopic = window.MQTT_CONFIG.TOPIC_PREFIX + 'player/' + window.controllerId + '/input';
            } else if (topic === 'PLAYER_TIMEOUT' && window.controllerId) {
                // ✅ Topic personnalisé pour les timeouts
                fullTopic = window.MQTT_CONFIG.TOPIC_PREFIX + 'player/' + window.controllerId + '/timeout';
            } else {
                // Utiliser la construction normale du topic
                fullTopic = buildTopic(topic);
            }
            
            const payload = typeof message === 'string' ? message : JSON.stringify(message);
            
            this.client.publish(fullTopic, payload, { qos: 1 }, (error) => {
                if (error) {
                    console.error('❌ Error publishing MQTT:', error);
                } else {
                    console.log(`📤 Published message to ${fullTopic}:`, payload);
                }
            });
            
            return true;
        } catch (error) {
            console.error('❌ Error while publishing MQTT:', error);
            return false;
        }
    }

    // Subscribe to a topic
    subscribe(topic) {
        if (!this.client || !this.isConnected) {
            console.warn('⚠️ MQTT not connected, cannot subscribe');
            return false;
        }

        try {
            const fullTopic = buildTopic(topic);
            
            this.client.subscribe(fullTopic, { qos: 1 }, (error) => {
                if (error) {
                    console.error(`❌ Error subscribing to ${fullTopic}:`, error);
                } else {
                    console.log(`📡 Subscribed to topic: ${fullTopic}`);
                }
            });
            
            return true;
        } catch (error) {
            console.error('❌ Error during MQTT subscribe:', error);
            return false;
        }
    }

    // Subscribe to base topics
    subscribeToBaseTopics() {
        const baseTopics = [
            'GAME_STATUS',
            'GAME_TIMER',
            'GAME_SEQUENCE',           // ⚠️ CRITIQUE : Pour recevoir les séquences Simon
            'GAME_RESULTS_ROUND',      // Pour les résultats de round
            'GAME_RESULTS_FINAL',      // Pour les résultats finaux
            'GAME_PLAYERS_LIST',       // Pour la liste des joueurs
            'PLAYER_JOIN',
            'PLAYER_LEAVE'
        ];
        
        baseTopics.forEach(topic => {
            this.subscribe(topic);
        });
        
        // Subscribe to authentication and lobby response topics with controller ID
        if (window.controllerId) {
            const personalizedTopics = [
                buildPersonalizedResponseTopic('auth/login/response', window.controllerId),
                buildPersonalizedResponseTopic('auth/register/response', window.controllerId),
                buildPersonalizedResponseTopic('lobby/session/join/response', window.controllerId),
                buildPersonalizedResponseTopic('lobby/session/leave/response', window.controllerId),
                buildPersonalizedResponseTopic('lobby/session/ready/response', window.controllerId),
                buildPersonalizedResponseTopic('avatar/list/response', window.controllerId),
                buildPersonalizedResponseTopic('avatar/update/response', window.controllerId),
                // ========== TOPICS PERSONNALISÉS POUR LES SÉQUENCES ==========
                buildPersonalizedResponseTopic('player/feedback', window.controllerId)  // Feedback individuel
            ];
            
            personalizedTopics.forEach(fullTopic => {
                this.client.subscribe(fullTopic, { qos: 1 }, (error) => {
                    if (error) {
                        console.error(`❌ Error subscribing to ${fullTopic}:`, error);
                    } else {
                        console.log(`📡 Subscribed to personalized topic: ${fullTopic}`);
                    }
                });
            });
        }
    }

    // Set callback for connection status
    onConnectionStatusChange(callback) {
        this.connectionStatusCallback = callback;
    }

    // Set callback for incoming messages
    onMessage(callback) {
        this.messageCallback = callback;
    }

    // Check connection status
    getConnectionStatus() {
        return this.isConnected;
    }
}

// Create a global instance of MQTT service
window.mqttService = new MqttService();
