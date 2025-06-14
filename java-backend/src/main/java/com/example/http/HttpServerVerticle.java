/* 
package com.example.http;

import io.netty.handler.codec.mqtt.MqttQoS;
import io.vertx.core.AbstractVerticle;
import io.vertx.core.Vertx;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.eventbus.EventBus;
import io.vertx.ext.web.Router;
import io.vertx.ext.web.RoutingContext;
import io.vertx.ext.web.handler.BodyHandler;
import io.vertx.ext.web.handler.CorsHandler;
import io.vertx.mqtt.MqttClient;
import io.vertx.mqtt.MqttClientOptions;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.example.game.GameService;
import com.example.database.DatabaseClient;

import java.util.List;
import java.util.Set;

public class HttpServerVerticle extends AbstractVerticle {

    private static final Logger logger = LoggerFactory.getLogger(HttpServerVerticle.class);
    private MqttClient mqttClient;
    GameService game = new GameService();
    


    public Router router = Router.router(vertx);

    @Override
    public void start() {
        // Configure Router
        router.route().handler(BodyHandler.create());

        // CORS Configuration
        Set<String> allowedHeaders = Set.of(
            "x-requested-with",
            "Access-Control-Allow-Origin",
            "origin",
            "Content-Type",
            "accept"
        );
        router.route().handler(CorsHandler.create().allowedHeaders(allowedHeaders));

         vertx.createHttpServer()
            .requestHandler(router)
            .listen(8080,  http -> {
                if (http.succeeded()) {
                    logger.info("HTTP server started on port 8080");
                } else {
                    logger.error("Failed to start HTTP server: {}", http.cause().getMessage());
                }
            });

        // configuration of mqtt 
        configureMqttClient(vertx);


          // --- New Player Registration Route ---
        router.post("/register").handler(this::handleUserRegistration);

        // --- New Player Authentication Route ---
        router.post("/login").handler(this:: handleUserLogin ) ;
     

    }


    private void configureMqttClient(Vertx vertx) {
    MqttClientOptions options = new MqttClientOptions()
        .setClientId("simon-backend")
        .setUsername("your_mqtt_username")
        .setPassword("your_mqtt_password");

    mqttClient = MqttClient.create(vertx, options);

    mqttClient.connect(1883, "mosquitto", ar -> {
        if (ar.succeeded()) {
            logger.info("✅ Connected to MQTT broker");
        } else {
            logger.error("❌ MQTT connection failed: {}", ar.cause().getMessage());
        }
    });
}




    public  void handleUserRegistration(RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();

        if (body == null || !body.containsKey("username") || !body.containsKey("password")) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Missing username or password").encode());
            return;
        }

        String username = body.getString("username");
        String password = body.getString("password");

        DatabaseClient.registerUser(username, password)
            .onSuccess(registered -> {
                if (registered) {
                    ctx.response()
                       .setStatusCode(201)
                       .end(new JsonObject().put("message", "User registered successfully").encode());
                } else {
                    ctx.response()
                       .setStatusCode(409)
                       .end(new JsonObject().put("error", "Username already exists").encode());
                }
            })
            .onFailure(err -> {
                logger.error("Error during registration for user '{}': {}", username, err.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .end(new JsonObject().put("error", "Failed to register user").encode());
            });
    }


    public void handleUserLogin ( RoutingContext ctx) {
     JsonObject body = ctx.body().asJsonObject();
            // Validate request body: check for null or missing username/password
            if (body == null || !body.containsKey("username") || !body.containsKey("password")) {
                ctx.response()
                   .setStatusCode(400) // Bad Request
                   .end(new JsonObject().put("error", "Missing username or password").encode());
                return;
            }

            String username = body.getString("username");
            String password = body.getString("password");

            // Attempt to authenticate the user using the DatabaseClient
            DatabaseClient.authenticateUser(username, password)
                .onSuccess(authenticated -> {
                    if (authenticated) {
                        // User successfully authenticated
                        ctx.response()
                           .setStatusCode(200) // OK
                           .end(new JsonObject().put("message", "Login successful").encode());
                    } else {
                        // Authentication failed (invalid username or password)
                        ctx.response()
                           .setStatusCode(401) // Unauthorized
                           .end(new JsonObject().put("error", "Invalid username or password").encode());
                    }
                })
                .onFailure(err -> {
                    // Log the error and send a 500 Internal Server Error response
                    logger.error("Error during login for user '{}': {}", username, err.getMessage());
                    ctx.response()
                       .setStatusCode(500) // Internal Server Error
                       .end(new JsonObject().put("error", "Failed to authenticate user").encode());
                });

    }

    
    public void startGame () {
            mqttClient.subscribe("simon/game/startGame", 1);


            mqttClient.publishHandler(msg -> {
                logger.info("📥 Received on {}: {}", msg.topicName(), msg.payload().toString());
                sendSequence(game.createSequence());
            });


    }
    
   public void Receivesequence() {

    mqttClient.subscribe("simon/game/ReciveSequence", 1);

    mqttClient.publishHandler(msg -> {
        try {
            // String topic = msg.topicName();
            String payloadStr = msg.payload().toString();

            //logger.info("📥 Received on {}: {}", topic, payloadStr);

            JsonObject payload = new JsonObject(payloadStr);
            String color = payload.getString("color");
            int index = payload.getInteger("index");

            // Map the color to internal representation
            int colorValue = game.mapColorToInt(color) ;

            // Call the method to verify the sequence
            boolean correct =  game.checkSequence(colorValue, index);

            if (correct) {
                logger.info("✅ Correct click at index {}", index);

                if (index == game.sequence.size() ) {
                    logger.info("🎉 Sequence completed");
                    String message = "🎉 Sequence completed" ;
                    sendStatus(message);
                    sendSequence(game.createSequence());
                    // Notify frontend or move to next round
                }

            } else {
                logger.warn("❌ Incorrect click at index {}: expected {}, got {}", index, game.sequence.get(index), colorValue);
                String message = "❌ Incorrect Sequence " ;
                sendStatus(message);
                game.reset();
                // Reset or notify frontend of error
            }

        } catch (Exception e) {
            logger.error("❌ Failed to process MQTT message: {}", e.getMessage());
        }
    });
}




    public void sendSequence(List<Integer> sequence) {
    if (mqttClient == null || !mqttClient.isConnected()) {
        logger.warn("MQTT client is not connected. Cannot send sequence.");
        return;
    }

    JsonObject payload = new JsonObject().put("sequence", sequence);

    mqttClient.publish(
        "simon/game/sendSequence",
        Buffer.buffer(payload.encode()),
        MqttQoS.AT_LEAST_ONCE,
        false, // isDup
        false, // isRetain
        ar -> {
            if (ar.succeeded()) {
                logger.info("✅ Sequence sent: {}", payload.encode());
            } else {
                logger.error("❌ Failed to send sequence: {}", ar.cause().getMessage());
            }
        }
    );
}


public void sendStatus (String message) {
    
    if (mqttClient == null || !mqttClient.isConnected()) {
        logger.warn("MQTT client is not connected. Cannot send sequence.");
        return;
    }

    JsonObject payload = new JsonObject().put("status", message);

    mqttClient.publish(
        "simon/game/sendStatus",
        Buffer.buffer(payload.encode()),
        MqttQoS.AT_LEAST_ONCE,
        false, // isDup
        false, // isRetain
        ar -> {
            if (ar.succeeded()) {
                logger.info("✅ status sent: {}", payload.encode());
            } else {
                logger.error("❌ Failed to send the status: {}", ar.cause().getMessage());
            }
        }
    );

}

    
}


*/

package com.example.http;

import io.netty.handler.codec.mqtt.MqttQoS;
import io.vertx.core.AbstractVerticle;
import io.vertx.core.Vertx;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.eventbus.EventBus;
import io.vertx.ext.web.Router;
import io.vertx.ext.web.RoutingContext;
import io.vertx.ext.web.handler.BodyHandler;
import io.vertx.ext.web.handler.CorsHandler;
import io.vertx.mqtt.MqttClient;
import io.vertx.mqtt.MqttClientOptions;
import io.vertx.core.json.JsonArray;
import io.vertx.core.json.JsonObject;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.example.game.GameService;
import com.example.database.DatabaseClient;

import java.util.List;
import java.util.Set;

public class HttpServerVerticle extends AbstractVerticle {

    private static final Logger logger = LoggerFactory.getLogger(HttpServerVerticle.class);
    private MqttClient mqttClient;
    GameService game = new GameService();
    public Router router = Router.router(vertx);

    @Override
    public void start() {
        // Configure Router
        router.route().handler(BodyHandler.create());

        // CORS Configuration
        Set<String> allowedHeaders = Set.of(
            "x-requested-with",
            "Access-Control-Allow-Origin",
            "origin",
            "Content-Type",
            "accept"
        );
        router.route().handler(CorsHandler.create().allowedHeaders(allowedHeaders));

        vertx.createHttpServer()
            .requestHandler(router)
            .listen(8080, http -> {
                if (http.succeeded()) {
                    logger.info("HTTP server started on port 8080");
                } else {
                    logger.error("Failed to start HTTP server: {}", http.cause().getMessage());
                }
            });

        configureMqttClient(vertx);

        // Routes
        router.post("/register").handler(this::handleUserRegistration);
        router.post("/login").handler(this::handleUserLogin);
    }




    private void configureMqttClient(Vertx vertx) {
        MqttClientOptions options = new MqttClientOptions()
            .setClientId("simon-backend")
            .setUsername("your_mqtt_username")
            .setPassword("your_mqtt_password");

        mqttClient = MqttClient.create(vertx, options);

        mqttClient.connect(1883, "mosquitto", ar -> {
            if (ar.succeeded()) {
                logger.info("✅ Connected to MQTT broker");

                mqttClient.publishHandler(msg -> {
                    String topic = msg.topicName();
                    String payloadStr = msg.payload().toString();

                    switch (topic) {
                        case "simon/game/startGame":
                            logger.info("📥 Game Start triggered");
                            sendSequence(game.createSequence());
                            break;

                        case "simon/game/ReciveSequence":
                            try {
                                JsonObject payload = new JsonObject(payloadStr);
                                String color = payload.getString("color");
                                int index = payload.getInteger("index");

                                int colorValue = game.mapColorToInt(color);
                                boolean correct = false; 
                                if ( index < game.sequence.size()) {
                                correct = game.checkSequence(colorValue, index);
                                } else {
                                    logger.info("❌ Incorrect user input index");
                                }

                                if (correct) {
                                    logger.info("✅ Correct click at index {}", index);
                                    if (index >= game.sequence.size() - 1) {
                                        logger.info("🎉 Sequence completed");
                                        sendStatus("🎉 Sequence completed");
                                        sendSequence(game.createSequence());
                                    }
                                } else {
                                    logger.warn("❌ Incorrect click at index {}: expected {}, got {}", index, game.sequence.get(index), colorValue);
                                    sendStatus("❌ Incorrect Sequence");
                                    game.reset();
                                }
                            } catch (Exception e) {
                                logger.error("❌ Failed to process MQTT message: {}", e.getMessage());
                            }
                            break;

                         case "simon/game/resetGame":
                            logger.info("📥 Game Reset triggered");
                            game.reset();
                            break;    
                            

                        default:
                            logger.warn("📥 Received message on unknown topic: {}", topic);
                            break;
                    }
                });

                mqttClient.subscribe("simon/game/startGame", 0);
                mqttClient.subscribe("simon/game/resetGame", 0);
                mqttClient.subscribe("simon/game/ReciveSequence", 0);

            } else {
                logger.error("❌ MQTT connection failed: {}", ar.cause().getMessage());
            }
        });
    }

    public void handleUserRegistration(RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();

        if (body == null || !body.containsKey("username") || !body.containsKey("password")) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Missing username or password").encode());
            return;
        }

        String username = body.getString("username");
        String password = body.getString("password");

        DatabaseClient.registerUser(username, password)
            .onSuccess(registered -> {
                if (registered) {
                    ctx.response()
                       .setStatusCode(201)
                       .end(new JsonObject().put("message", "User registered successfully").encode());
                } else {
                    ctx.response()
                       .setStatusCode(409)
                       .end(new JsonObject().put("error", "Username already exists").encode());
                }
            })
            .onFailure(err -> {
                logger.error("Error during registration for user '{}': {}", username, err.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .end(new JsonObject().put("error", "Failed to register user").encode());
            });
    }

    public void handleUserLogin(RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();

        if (body == null || !body.containsKey("username") || !body.containsKey("password")) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Missing username or password").encode());
            return;
        }

        String username = body.getString("username");
        String password = body.getString("password");

        DatabaseClient.authenticateUser(username, password)
            .onSuccess(authenticated -> {
                if (authenticated) {
                    ctx.response()
                       .setStatusCode(200)
                       .end(new JsonObject().put("message", "Login successful").encode());
                } else {
                    ctx.response()
                       .setStatusCode(401)
                       .end(new JsonObject().put("error", "Invalid username or password").encode());
                }
            })
            .onFailure(err -> {
                logger.error("Error during login for user '{}': {}", username, err.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .end(new JsonObject().put("error", "Failed to authenticate user").encode());
            });
    }

    public void sendSequence(List<Integer> sequence) {
        if (mqttClient == null || !mqttClient.isConnected()) {
            logger.warn("MQTT client is not connected. Cannot send sequence.");
            return;
        }

        JsonObject payload = new JsonObject().put("sequence", sequence);

        mqttClient.publish(
            "simon/game/sendSequence",
            Buffer.buffer(payload.encode()),
            MqttQoS.AT_LEAST_ONCE,
            false,
            false,
            ar -> {
                if (ar.succeeded()) {
                    logger.info("✅ Sequence sent: {}", payload.encode());
                } else {
                    logger.error("❌ Failed to send sequence: {}", ar.cause().getMessage());
                }
            }
        );
    }

    public void sendStatus(String message) {
        if (mqttClient == null || !mqttClient.isConnected()) {
            logger.warn("MQTT client is not connected. Cannot send status.");
            return;
        }

        JsonObject payload = new JsonObject().put("status", message);

        mqttClient.publish(
            "simon/game/sendStatus",
            Buffer.buffer(payload.encode()),
            MqttQoS.AT_LEAST_ONCE,
            false,
            false,
            ar -> {
                if (ar.succeeded()) {
                    logger.info("✅ Status sent: {}", payload.encode());
                } else {
                    logger.error("❌ Failed to send the status: {}", ar.cause().getMessage());
                }
            }
        );
    }
}


