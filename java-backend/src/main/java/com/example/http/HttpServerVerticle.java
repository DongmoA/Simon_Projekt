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

    public Router router  ;

    @Override
    public void start() {
        // Configure Router
        router = Router.router(vertx)  ; 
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
        router.post("/api/register").handler(this::handleUserRegistration);
        router.post("/api/login").handler(this::handleUserLogin);

        router.put("/api/player/username").handler(this::handleUpdateUsername);
        router.put("/api/player/avatar").handler(this::handleUpdateAvatar);
        router.get("/api/avatars/:avatarId").handler(this::handleGetAvatar);
        router.get("/api/avatars").handler(this::handleListAvatars);
        router.get("/api/player/:playerId").handler(this::handleGetPlayerProfile);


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


   
    // Route pour mettre à jour le nom d'utilisateur
    public void handleUpdateUsername(RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();

        if (body == null || !body.containsKey("playerId") || !body.containsKey("newUsername")) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Missing playerId or newUsername").encode());
            return;
        }

        int playerId = body.getInteger("playerId");
        String newUsername = body.getString("newUsername");

        // Validation du nom d'utilisateur
        if (newUsername.trim().isEmpty() || newUsername.length() > 150) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Username must be between 1 and 150 characters").encode());
            return;
        }

        DatabaseClient.updateUsername(playerId, newUsername)
            .onSuccess(updated -> {
                if (updated) {
                    ctx.response()
                       .setStatusCode(200)
                       .end(new JsonObject()
                           .put("message", "Username updated successfully")
                           .put("newUsername", newUsername)
                           .encode());
                } else {
                    ctx.response()
                       .setStatusCode(404)
                       .end(new JsonObject().put("error", "Player not found or username already exists").encode());
                }
            })
            .onFailure(err -> {
                logger.error("Error updating username for player {}: {}", playerId, err.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .end(new JsonObject().put("error", "Failed to update username").encode());
            });
    }

    // Route pour mettre à jour l'avatar
    public void handleUpdateAvatar(RoutingContext ctx) {
        JsonObject body = ctx.body().asJsonObject();

        if (body == null || !body.containsKey("playerId") || !body.containsKey("avatarId")) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Missing playerId or avatarId").encode());
            return;
        }

        int playerId = body.getInteger("playerId");
        int avatarId = body.getInteger("avatarId");

        // Validation de l'avatar (supposons avatars 1-10 disponibles)
        if (avatarId < 1 || avatarId > 9) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Invalid avatar ID. Must be between 1 and 10").encode());
            return;
        }

        DatabaseClient.updatePlayerAvatar(playerId, avatarId)
            .onSuccess(updated -> {
                if (updated) {
                    ctx.response()
                       .setStatusCode(200)
                       .end(new JsonObject()
                           .put("message", "Avatar updated successfully")
                           .put("avatarId", avatarId)
                           .encode());
                } else {
                    ctx.response()
                       .setStatusCode(404)
                       .end(new JsonObject().put("error", "Player not found").encode());
                }
            })
            .onFailure(err -> {
                logger.error("Error updating avatar for player {}: {}", playerId, err.getMessage());
                ctx.response()
                   .setStatusCode(500)
                   .end(new JsonObject().put("error", "Failed to update avatar").encode());
            });
    }

    // Route pour servir les images d'avatar
    public void handleGetAvatar(RoutingContext ctx) {
        String avatarId = ctx.pathParam("avatarId");
        
        try {
            int id = Integer.parseInt(avatarId);
            
            // Validation de l'ID avatar
            if (id < 1 || id > 10) {
                ctx.response()
                   .setStatusCode(404)
                   .end("Avatar not found");
                return;
            }

            // Chemin vers le fichier avatar
            String avatarPath = "/avatars/" + id + ".jpeg";
            
            // Servir le fichier depuis les ressources
            vertx.fileSystem().readFile("src/main/java/com/example" + avatarPath, fileResult -> {
                if (fileResult.succeeded()) {
                    ctx.response()
                       .putHeader("Content-Type", "image/jpeg")
                       .putHeader("Cache-Control", "public, max-age=86400") // Cache 24h
                       .end(fileResult.result());
                } else {
                    // Si le fichier n'existe pas, servir un avatar par défaut
                    ctx.response()
                       .setStatusCode(404)
                       .end("Avatar image not found");
                }
            });

        } catch (NumberFormatException e) {
            ctx.response()
               .setStatusCode(400)
               .end("Invalid avatar ID format");
        }
    }

    // Route pour lister tous les avatars disponibles
    public void handleListAvatars(RoutingContext ctx) {
        JsonArray avatars = new JsonArray();
        
        // Supposons que nous avons 10 avatars (1.jpeg à 10.jpeg)
        for (int i = 1; i <= 10; i++) {
            JsonObject avatar = new JsonObject()
                .put("id", i)
                .put("name", "Avatar " + i)
                .put("url", "/api/avatars/" + i);
            avatars.add(avatar);
        }

        ctx.response()
           .putHeader("Content-Type", "application/json")
           .end(new JsonObject()
               .put("avatars", avatars)
               .put("count", 10)
               .encode());
    }

    // Route pour récupérer le profil d'un joueur
    public void handleGetPlayerProfile(RoutingContext ctx) {
        String playerIdParam = ctx.pathParam("playerId");
        
        try {
            int playerId = Integer.parseInt(playerIdParam);
            
            DatabaseClient.getPlayerProfile(playerId)
                .onSuccess(player -> {
                    if (player != null) {
                        ctx.response()
                           .putHeader("Content-Type", "application/json")
                           .end(player.encode());
                    } else {
                        ctx.response()
                           .setStatusCode(404)
                           .end(new JsonObject().put("error", "Player not found").encode());
                    }
                })
                .onFailure(err -> {
                    logger.error("Error getting player profile {}: {}", playerId, err.getMessage());
                    ctx.response()
                       .setStatusCode(500)
                       .end(new JsonObject().put("error", "Failed to get player profile").encode());
                });

        } catch (NumberFormatException e) {
            ctx.response()
               .setStatusCode(400)
               .end(new JsonObject().put("error", "Invalid player ID format").encode());
        }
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

