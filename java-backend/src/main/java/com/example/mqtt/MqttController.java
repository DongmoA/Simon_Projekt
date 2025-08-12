package com.example.mqtt;

import io.vertx.core.Vertx;
import io.vertx.core.json.JsonObject;
import io.vertx.mqtt.MqttClient;
import io.netty.handler.codec.mqtt.MqttQoS;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * MQTT Controller - Router intégré avec GameService
 */
public class MqttController {
    private static final Logger logger = LoggerFactory.getLogger(MqttController.class);
    
    private final MqttClient mqttClient;
    private final MqttService mqttService;
    
    public MqttController(MqttClient mqttClient, Vertx vertx) {
        this.mqttClient = mqttClient;
        this.mqttService = new MqttService(vertx, mqttClient);
    }
    
    public void registerEventBusConsumers() {
        // EventBus consumers if needed
    }
    
    public void registerMqttConsumers() {
        // Subscribe to controller topics
        String readyTopicPattern = MqttTopics.CONTROLLER_BASE + "+/ready";
        String registerTopicPattern = MqttTopics.CONTROLLER_BASE + "+/register";
        String inputTopicPattern = MqttTopics.CONTROLLER_BASE + "+/input";
        
        // Subscribe to game control topics
        String gameStartTopic = MqttTopics.CONTROL_GAME_START;
        String gameStopTopic = MqttTopics.CONTROL_GAME_STOP;
        
        // Subscribe to all topics
        mqttClient.subscribe(readyTopicPattern, MqttQoS.AT_LEAST_ONCE.value());
        mqttClient.subscribe(registerTopicPattern, MqttQoS.AT_LEAST_ONCE.value());
        mqttClient.subscribe(inputTopicPattern, MqttQoS.AT_LEAST_ONCE.value());
        mqttClient.subscribe(gameStartTopic, MqttQoS.AT_LEAST_ONCE.value());
        mqttClient.subscribe(gameStopTopic, MqttQoS.AT_LEAST_ONCE.value());
        
        logger.info("✅ Subscribed to all MQTT topics");
        
        // Handle incoming messages - ROUTER LOGIC
        mqttClient.publishHandler(message -> {
            String topic = message.topicName();
            String payload = message.payload().toString();
            
            logger.debug("📨 Received MQTT message on topic: {}", topic);
            
            try {
                routeMessage(topic, payload);
            } catch (Exception e) {
                logger.error("❌ Error routing message from topic {}: {}", topic, e.getMessage());
            }
        });
        
        logger.info("🎯 MQTT Controller ready - all routes registered");
    }
    
    /**
     * Route les messages MQTT vers les bonnes méthodes
     */
    private void routeMessage(String topic, String payload) {
        // Router les messages des contrôleurs
        if (topic.contains("/ready")) {
            routeReadyMessage(topic, payload);
            
        } else if (topic.contains("/register")) {
            routeRegisterMessage(topic, payload);
            
        } else if (topic.contains("/input")) {
            routeInputMessage(topic, payload);
            
        // Router les commandes de jeu
        } else if (topic.equals(MqttTopics.CONTROL_GAME_START)) {
            routeGameStartMessage(payload);
            
        } else if (topic.equals(MqttTopics.CONTROL_GAME_STOP)) {
            routeGameStopMessage(payload);
            
        } else {
            logger.debug("🤷 Unhandled topic: {}", topic);
        }
    }
    
    /**
     * Route les messages ready
     */
    private void routeReadyMessage(String topic, String payload) {
        String controllerId = extractControllerIdFromTopic(topic);
        
        if (controllerId != null) {
            try {
                JsonObject message = new JsonObject(payload);
                boolean isReady = message.getBoolean("ready", false);
                
                logger.info("🎮 Routing ready message: {} = {}", controllerId, isReady);
                mqttService.handleControllerReady(controllerId, isReady);
                
            } catch (Exception e) {
                logger.error("❌ Error parsing ready message: {}", e.getMessage());
            }
        }
    }
    
    /**
     * Route les messages register
     */
    private void routeRegisterMessage(String topic, String payload) {
        String controllerId = extractControllerIdFromTopic(topic);
        
        if (controllerId != null) {
            try {
                JsonObject message = new JsonObject(payload);
                
                // Vérifier si c'est un heartbeat
                if (message.containsKey("heartbeat")) {
                    logger.debug("💓 Routing heartbeat message: {}", controllerId);
                    mqttService.handleControllerHeartbeat(controllerId);
                    return;
                }
                
                // Sinon, c'est un message register normal
                boolean register = message.getBoolean("register", false);
                
                // Vérifier si c'est une déconnexion explicite
                boolean isExplicitDisconnect = message.getBoolean("disconnect", false);
                
                if (isExplicitDisconnect) {
                    logger.info("🔌 Explicit disconnect from: {}", controllerId);
                }
                
                logger.info("🎮 Routing register message: {} = {} (explicit: {})", 
                    controllerId, register, isExplicitDisconnect);
                mqttService.handleControllerRegister(controllerId, register);
                
            } catch (Exception e) {
                logger.error("❌ Error parsing register message: {}", e.getMessage());
            }
        }
    }
    
    /**
     * Route les messages input (nouveauté pour GameService)
     */
    private void routeInputMessage(String topic, String payload) {
        String controllerId = extractControllerIdFromTopic(topic);
        
        if (controllerId != null) {
            try {
                JsonObject inputData = new JsonObject(payload);
                
                // Vérifier que le message contient les champs requis
                if (inputData.containsKey("color") && 
                    inputData.containsKey("position") && 
                    inputData.containsKey("executionTime")) {
                    
                    logger.info("🎮 Routing input message from: {}", controllerId);
                    mqttService.handleControllerInput(controllerId, inputData);
                    
                } else {
                    logger.warn("⚠️ Invalid input message format from {}: missing required fields", controllerId);
                }
                
            } catch (Exception e) {
                logger.error("❌ Error parsing input message from {}: {}", controllerId, e.getMessage());
            }
        }
    }
    
    /**
     * Route les commandes de démarrage du jeu
     */
    private void routeGameStartMessage(String payload) {
        try {
            logger.info("🚀 Routing game start command");
            mqttService.handleGameStart();
            
        } catch (Exception e) {
            logger.error("❌ Error handling game start: {}", e.getMessage());
        }
    }
    
    /**
     * Route les commandes d'arrêt du jeu
     */
    private void routeGameStopMessage(String payload) {
        try {
            logger.info("🛑 Routing game stop command");
            mqttService.handleGameStop();
            
        } catch (Exception e) {
            logger.error("❌ Error handling game stop: {}", e.getMessage());
        }
    }
    
    /**
     * Extrait le controllerId du topic MQTT
     */
    private String extractControllerIdFromTopic(String topic) {
        try {
            String[] parts = topic.split("/");
            
            for (int i = 0; i < parts.length - 1; i++) {
                if ("controller".equals(parts[i])) {
                    return parts[i + 1];
                }
            }
            
            return null;
        } catch (Exception e) {
            logger.error("❌ Error extracting controllerId from topic {}: {}", topic, e.getMessage());
            return null;
        }
    }
    
    /**
     * Récupère l'instance MqttService (utile pour l'injection)
     */
    public MqttService getMqttService() {
        return mqttService;
    }
}