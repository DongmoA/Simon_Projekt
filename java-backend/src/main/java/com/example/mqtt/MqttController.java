package com.example.mqtt;

import io.vertx.core.Vertx;
import io.vertx.core.json.JsonObject;
import io.vertx.mqtt.MqttClient;
import io.netty.handler.codec.mqtt.MqttQoS;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * MQTT Controller - Simple Router
 */
public class MqttController {
    private static final Logger logger = LoggerFactory.getLogger(MqttController.class);
    
    private final MqttClient mqttClient;
    private final MqttService mqttService;
    
    public MqttController(MqttClient mqttClient, Vertx vertx) {
        this.mqttClient = mqttClient;
        this.mqttService = new MqttService(vertx);
    }
    
    public void registerEventBusConsumers() {
        // EventBus consumers if needed
    }
    
    public void registerMqttConsumers() {
        // Subscribe to controller ready topics
        String readyTopicPattern = MqttTopics.CONTROLLER_BASE + "+/ready";
        // Subscribe to get web controller register
        String registerTopicPattern = MqttTopics.CONTROLLER_BASE + "+/register";
        
        mqttClient.subscribe(readyTopicPattern, MqttQoS.AT_LEAST_ONCE.value());
        mqttClient.subscribe(registerTopicPattern, MqttQoS.AT_LEAST_ONCE.value());
        
        // Handle incoming messages
        mqttClient.publishHandler(message -> {
            String topic = message.topicName();
            String payload = message.payload().toString();
            
            if (topic.contains("/ready")) {
                String controllerId = extractControllerIdFromTopic(topic);
                JsonObject msg = new JsonObject(payload);
                boolean isReady = msg.getBoolean("ready", false);
                
                mqttService.handleControllerReady(controllerId, isReady);
            }
            
            if (topic.contains("/register")) {
                String controllerId = extractControllerIdFromTopic(topic);
                JsonObject msg = new JsonObject(payload);
                boolean register = msg.getBoolean("register", false);
                
                mqttService.handleControllerRegister(controllerId, register);
            }
        });
    }
    
    private String extractControllerIdFromTopic(String topic) {
        String[] parts = topic.split("/");
        for (int i = 0; i < parts.length - 1; i++) {
            if ("controller".equals(parts[i])) {
                return parts[i + 1];
            }
        }
        return null;
    }
}