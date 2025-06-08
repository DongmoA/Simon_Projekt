package com.example.http;

import io.netty.handler.codec.mqtt.MqttQoS;
import io.vertx.core.AbstractVerticle;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.eventbus.EventBus;
import io.vertx.ext.web.Router;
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


          // --- New Player Registration Route ---
        router.post("/register").handler(ctx -> {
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

            // Attempt to register the user using the DatabaseClient
            DatabaseClient.registerUser(username, password)
                .onSuccess(registered -> {
                    if (registered) {
                        // User successfully registered
                        ctx.response()
                           .setStatusCode(201) // Created
                           .end(new JsonObject().put("message", "User registered successfully").encode());
                    } else {
                        // Registration failed, likely due to username already existing
                        ctx.response()
                           .setStatusCode(409) // Conflict (username already exists)
                           .end(new JsonObject().put("error", "Username already exists").encode());
                    }
                })
                .onFailure(err -> {
                    // Log the error and send a 500 Internal Server Error response
                    logger.error("Error during registration for user '{}': {}", username, err.getMessage());
                    ctx.response()
                       .setStatusCode(500) // Internal Server Error
                       .end(new JsonObject().put("error", "Failed to register user").encode());
                });
        });

        
        // --- New Player Authentication Route ---
        router.post("/login").handler(ctx -> {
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
        });

     
         
     

    MqttClientOptions options = new MqttClientOptions()
    .setClientId("simon-backend")
    .setUsername("your_mqtt_username")
    .setPassword("your_mqtt_password");

     mqttClient = MqttClient.create(vertx, options);

     mqttClient.connect(1883, "mosquitto", ar -> {
    if (ar.succeeded()) {
        logger.info("✅ Connected to MQTT broker");

        mqttClient.subscribe("simon/game/#", 1);

        mqttClient.publishHandler(msg -> {
            logger.info("📥 Received on {}: {}", msg.topicName(), msg.payload().toString());
        });

    
      // Timer périodique toutes les 5 secondes pour publier
        long timerId = vertx.setPeriodic(5_000, id -> {
            
            var sequence = game.createSequence();
            // Pour bien envoyer du JSON valide, utiliser JsonArray.encode()
            String payload = new JsonArray(sequence).encode();

            mqttClient.publish(
                "simon/game/sequence",
                Buffer.buffer(payload),
                MqttQoS.AT_LEAST_ONCE,
                false, false
            );

            logger.info("⏰ Published sequence: {}", payload);
        });

        // Arrêt du timer après 1 minute (60 000 ms)
        vertx.setTimer(60_000, id -> {
            vertx.cancelTimer(timerId);
            logger.info("⏹️ Stopped periodic publishing after 1 minute");
        });

    } else {
        logger.error("❌ MQTT connection failed: {}", ar.cause().getMessage());
    }
    });

    }
}

