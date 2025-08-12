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
     * S'abonner aux topics nécessaires
     */
    subscribe() {
        // S'abonner au feedback personnel
        const feedbackTopic = this.mqttConfig.getControllerFeedbackTopic(this.controllerId);
        
        this.client.subscribe(feedbackTopic, (error) => {
            if (error) {
                console.error('❌ Subscribe error:', error);
            } else {
                console.log(`📡 Subscribed to: ${feedbackTopic}`);
            }
        });

        // S'abonner aux séquences globales du jeu
        const gameSequenceTopic = this.mqttConfig.getGameSequenceTopic();
        
        this.client.subscribe(gameSequenceTopic, (error) => {
            if (error) {
                console.error('❌ Subscribe error:', error);
            } else {
                console.log(`📡 Subscribed to: ${gameSequenceTopic}`);
            }
        });

        // S'abonner au statut du jeu
        const gameStatusTopic = this.mqttConfig.getGameStatusTopic();
        
        this.client.subscribe(gameStatusTopic, (error) => {
            if (error) {
                console.error('❌ Subscribe error:', error);
            } else {
                console.log(`📡 Subscribed to: ${gameStatusTopic}`);
            }
        });
    }

    /**
     * Traite les messages reçus du backend
     */
    handleMessage(topic, message) {
        try {
            const msg = JSON.parse(message);
            
            if (topic.includes('/feedback')) {
                this.handleFeedback(msg);
                
            } else if (topic === this.mqttConfig.getGameSequenceTopic()) {
                this.handleGameSequence(msg);
                
            } else if (topic === this.mqttConfig.getGameStatusTopic()) {
                this.handleGameStatus(msg);
            }
            
        } catch (error) {
            console.error('❌ Error parsing message:', error);
        }
    }

    /**
     * Gère les messages de feedback personnels
     */
    handleFeedback(msg) {
        console.log('📢 Feedback received:', msg);
        
        if (msg.result) {
            // Feedback sur un input
            this.onInputFeedback(msg.result);
        } else if (msg.eliminated) {
            // Notification d'élimination
            this.onEliminated(msg.reason, msg.finalScore);
        } else if (msg.registered !== undefined) {
            // Confirmation d'enregistrement
            this.onRegistrationConfirmed(msg.registered);
        }
    }

    /**
     * Gère les séquences de jeu
     */
    handleGameSequence(msg) {
        console.log('🎯 Game sequence received:', msg);
        
        if (msg.sequence && msg.round && msg.timeout) {
            this.onSequenceReceived(msg.sequence, msg.round, msg.timeout);
        }
    }

    /**
     * Gère le statut du jeu
     */
    handleGameStatus(msg) {
        console.log('🎮 Game status received:', msg);
        
        this.onGameStatusChanged(msg.status, msg.controllers, msg.round);
    }

    // Callbacks pour l'interface utilisateur (à implémenter dans controller.js)
    onInputFeedback(result) {
        if (window.gameController) {
            window.gameController.handleInputFeedback(result);
        }
    }

    onEliminated(reason, finalScore) {
        if (window.gameController) {
            window.gameController.handleElimination(reason, finalScore);
        }
    }

    onRegistrationConfirmed(registered) {
        if (window.gameController) {
            window.gameController.handleRegistrationConfirmed(registered);
        }
    }

    onSequenceReceived(sequence, round, timeout) {
        if (window.gameController) {
            window.gameController.handleSequenceReceived(sequence, round, timeout);
        }
    }

    onGameStatusChanged(status, controllers, round) {
        if (window.gameController) {
            window.gameController.handleGameStatusChanged(status, controllers, round);
        }
    }

    /**
     * Envoie un message ready
     */
    sendReady(isReady) {
        if (!this.isConnected || !this.controllerId) {
            console.error('❌ Cannot send ready: not connected or no controllerId');
            return;
        }

        const topic = this.mqttConfig.getControllerReadyTopic(this.controllerId);
        const message = {
            ready: isReady,
            controllerId: this.controllerId
        };

        this.publish(topic, message);
        console.log(`🎮 Ready status sent: ${isReady}`);
    }

    /**
     * Envoie un input de jeu (couleur + position + temps)
     */
    sendInput(color, position, executionTime) {
        if (!this.isConnected || !this.controllerId) {
            console.error('❌ Cannot send input: not connected or no controllerId');
            return;
        }

        const topic = this.mqttConfig.getControllerInputTopic(this.controllerId);
        const message = {
            color: color.toUpperCase(),
            position: position,
            executionTime: executionTime,
            timestamp: Date.now()
        };

        this.publish(topic, message);
        console.log(`🎮 Input sent: ${color} at position ${position} (${executionTime}ms)`);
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