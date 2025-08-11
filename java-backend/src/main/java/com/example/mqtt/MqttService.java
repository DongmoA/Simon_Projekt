package com.example.mqtt;


import io.vertx.core.Vertx;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.example.player.PlayerService;

/**
 * MQTT Service - Simple message handling
 */
public class MqttService {
    private static final Logger logger = LoggerFactory.getLogger(MqttService.class);
    private PlayerService playerService ;
    
    public MqttService(Vertx vertx) {
        this.playerService = PlayerService.getInstance() ;
        this.playerService.setVertx(vertx);
    }
    
    /**
     * Handle controller ready message
     */
    public void handleControllerReady(String controllerId, boolean isReady) {
        logger.info("Controller {} ready status: {}", controllerId, isReady);
        
        // Simple logic here
        if (isReady) {

            logger.info("✅ {} is ready to play", controllerId);

        } else {
            
            logger.info("❌ {} is not ready", controllerId);
        }
    }

    public void handleControllerRegister(String controllerId, boolean register) {
    
    if (register) {
        playerService.addControllers(controllerId);
        logger.info("🎮 {} has registered", controllerId);
    } else {
        playerService.removeControllers(controllerId);
        logger.info("{} has log out", controllerId);
    }
}
}