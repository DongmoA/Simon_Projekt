/**
 * Mqtt.js - Configuration et communication MQTT pour le web controller
 */
import MqttConfig from './MqttConfig.js';

class Mqtt {
    constructor() {
        this.client = null;
        this.mqttConfig = new MqttConfig();
        this.controllerId = null;
        this.isConnected = false;
    }

    /**
     * Initialise la connexion MQTT
     */
    init(controllerId) {
        this.controllerId = controllerId;
        
        // Configuration MQTT depuis window.__ENV__
        const brokerUrl = `ws://${window.__ENV__.MQTT_BROKER_URL}:${window.__ENV__.MQTT_BROKER_PORT}`;
        
        this.client = mqtt.connect(brokerUrl, {
            username: window.__ENV__.MQTT_USERNAME,
            password: window.__ENV__.MQTT_PASSWORD,
        });

        this.setupEventHandlers();
        return this;
    }

    /**
     * Configure les gestionnaires d'événements MQTT
     */
    setupEventHandlers() {
        this.client.on('connect', () => {
            console.log('✅ Connected to MQTT broker');
            this.isConnected = true;
            
            // Envoyer automatiquement le message register
            this.sendRegister();
            
            // S'abonner aux topics nécessaires (pour plus tard)
            this.subscribe();
        });

        this.client.on('message', (topic, message) => {
            const msg = message.toString();
            console.log(`📥 Message received [${topic}]:`, msg);
            
            // Traiter les messages reçus (pour plus tard)
            this.handleMessage(topic, msg);
        });

        this.client.on('error', (error) => {
            console.error('❌ MQTT Error:', error);
            this.isConnected = false;
        });

        this.client.on('close', () => {
            console.log('⚠️ MQTT connection closed');
            this.isConnected = false;
        });
    }

    /**
     * Envoie le message register automatiquement
     */
    sendRegister() {
        if (!this.isConnected || !this.controllerId) {
            console.error('❌ Cannot send register: not connected or no controllerId');
            return;
        }

        const topic = this.mqttConfig.getControllerRegisterTopic(this.controllerId);
        const message = {
            register: true,
            controllerId: this.controllerId
        };

        this.client.publish(topic, JSON.stringify(message), (error) => {
            if (error) {
                console.error('❌ Failed to send register:', error);
            } else {
                console.log(`🎮 Register sent: ${this.controllerId}`);
            }
        });
    }

    /**
     * S'abonner aux topics nécessaires (pour plus tard)
     */
    subscribe() {
        // Pour l'instant, on s'abonne au feedback de ce contrôleur
        const feedbackTopic = this.mqttConfig.getControllerFeedbackTopic(this.controllerId);
        
        this.client.subscribe(feedbackTopic, (error) => {
            if (error) {
                console.error('❌ Subscribe error:', error);
            } else {
                console.log(`📡 Subscribed to: ${feedbackTopic}`);
            }
        });
    }

    /**
     * Traite les messages reçus (pour plus tard)
     */
    handleMessage(topic, message) {
        try {
            const msg = JSON.parse(message);
            
            if (topic.includes('/feedback')) {
                console.log('📢 Feedback received:', msg);
                // Traiter le feedback (pour plus tard)
            }
            
        } catch (error) {
            console.error('❌ Error parsing message:', error);
        }
    }

    /**
     * Envoie un message sur un topic
     */
    publish(topic, message) {
        if (!this.isConnected) {
            console.error('❌ Cannot publish: not connected');
            return;
        }

        const messageStr = typeof message === 'string' ? message : JSON.stringify(message);
        
        this.client.publish(topic, messageStr, (error) => {
            if (error) {
                console.error('❌ Failed to publish:', error);
            } else {
                console.log(`📤 Message sent [${topic}]:`, messageStr);
            }
        });
    }

    /**
     * Vérifie si connecté
     */
    isConnectedToMqtt() {
        return this.isConnected;
    }
}

export default Mqtt;