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
import io.vertx.core.http.HttpMethod;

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
    "accept",
    "authorization"
);

Set<HttpMethod> allowedMethods = Set.of(
    HttpMethod.GET, 
    HttpMethod.POST, 
    HttpMethod.PUT, 
    HttpMethod.DELETE, 
    HttpMethod.OPTIONS
);
CorsHandler corsHandler = CorsHandler.create(".*")  // Pattern pour tous les domaines
    .allowedMethod(HttpMethod.GET)
    .allowedMethod(HttpMethod.POST)
    .allowedMethod(HttpMethod.PUT)         // ← CRITIQUE
    .allowedMethod(HttpMethod.DELETE)
    
    .allowedMethod(HttpMethod.OPTIONS)     // ← CRITIQUE
    .allowedHeader("Access-Control-Allow-Headers")
    .allowedHeader("Content-Type")
    .allowedHeader("Access-Control-Allow-Method")
    .allowedHeader("Access-Control-Allow-Origin")
    .allowedHeader("Access-Control-Allow-Credentials")
    .allowedHeader("x-requested-with")
    .allowedHeader("origin")
    .allowedHeader("accept")
    .allowedHeader("authorization");

router.route().handler(corsHandler);

// Handler OPTIONS manuel pour être absolument sûr
router.options("/*").handler(ctx -> {
    logger.info("🔧 OPTIONS request pour: {}", ctx.request().path());
    
    ctx.response()
        .putHeader("Access-Control-Allow-Origin", "*")
        .putHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        .putHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-requested-with, origin, accept")
        .putHeader("Access-Control-Max-Age", "86400")
        .setStatusCode(204)
        .end();
});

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

    // Dans la méthode handleGetAvatar(), modifier la validation :
// REMPLACER complètement votre méthode handleGetAvatar() par celle-ci :

public void handleGetAvatar(RoutingContext ctx) {
    String avatarId = ctx.pathParam("avatarId");
    
    logger.info("🎯 === DEMANDE AVATAR AVEC DEBUG COMPLET ===");
    logger.info("🆔 Avatar ID: {}", avatarId);
    
    try {
        int id = Integer.parseInt(avatarId);
        
        if (id < 1 || id > 9) {
            logger.warn("❌ ID invalide: {}", id);
            ctx.response().setStatusCode(404).end("Avatar not found");
            return;
        }

        // TOUS les chemins possibles à tester
        String[] allPossiblePaths = {
            // Chemins relatifs depuis le répertoire de travail
            "src/main/java/com/example/avatars/" + id + ".jpeg",
            "java-backend/src/main/java/com/example/avatars/" + id + ".jpeg",
            "./src/main/java/com/example/avatars/" + id + ".jpeg",
            
            // Chemins absolus
            "/home/alex-roy/Schreibtisch/Informatiksprojekt/group-53/java-backend/src/main/java/com/example/avatars/" + id + ".jpeg",
            
            // Autres possibilités
            "avatars/" + id + ".jpeg",
            "./avatars/" + id + ".jpeg",
            "../avatars/" + id + ".jpeg",
            
            // Chemins depuis resources (au cas où)
            "src/main/resources/avatars/" + id + ".jpeg",
            
            // Chemins depuis le dossier parent
            "../java-backend/src/main/java/com/example/avatars/" + id + ".jpeg"
        };

        logger.info("📂 Répertoire de travail actuel: {}", System.getProperty("user.dir"));
        
        // Test de chaque chemin avec diagnostic complet
        testAllPathsWithDiagnostic(ctx, allPossiblePaths, 0, id);
        
    } catch (NumberFormatException e) {
        logger.error("❌ Format ID invalide: {}", avatarId);
        ctx.response().setStatusCode(400).end("Invalid avatar ID format");
    }
}

// Méthode de diagnostic complète
private void testAllPathsWithDiagnostic(RoutingContext ctx, String[] paths, int index, int avatarId) {
    if (index >= paths.length) {
        logger.error("💥 AUCUN FICHIER TROUVÉ! Génération SVG par défaut");
        logger.info("📋 === RÉSUMÉ DES TENTATIVES ===");
        for (int i = 0; i < paths.length; i++) {
            logger.info("❌ Chemin [{}]: {}", i + 1, paths[i]);
        }
        logger.info("📋 === FIN RÉSUMÉ ===");
        
        // Servir SVG par défaut
        serveDefaultSvgAvatar(ctx, avatarId);
        return;
    }

    String currentPath = paths[index];
    logger.info("🔍 TEST [{}]/[{}]: {}", index + 1, paths.length, currentPath);

    // Test existence du fichier
    vertx.fileSystem().exists(currentPath, existsResult -> {
        if (existsResult.succeeded()) {
            if (existsResult.result()) {
                logger.info("✅ FICHIER EXISTE au chemin [{}]!", index + 1);
                
                // Le fichier existe, essayer de le lire
                vertx.fileSystem().readFile(currentPath, readResult -> {
                    if (readResult.succeeded()) {
                        logger.info("🎉 SUCCÈS TOTAL! Avatar {} servi depuis: {}", avatarId, currentPath);
                        
                        ctx.response()
                           .putHeader("Content-Type", "image/jpeg")
                           .putHeader("Cache-Control", "public, max-age=86400")
                           .putHeader("Access-Control-Allow-Origin", "*")
                           .putHeader("Access-Control-Allow-Methods", "GET")
                           .putHeader("Access-Control-Allow-Headers", "Content-Type")
                           .end(readResult.result());
                    } else {
                        logger.error("❌ Fichier existe mais erreur lecture [{}]: {}", 
                                   index + 1, readResult.cause().getMessage());
                        // Continuer avec le chemin suivant
                        testAllPathsWithDiagnostic(ctx, paths, index + 1, avatarId);
                    }
                });
            } else {
                logger.warn("❌ Fichier n'existe pas [{}]: {}", index + 1, currentPath);
                // Continuer avec le chemin suivant
                testAllPathsWithDiagnostic(ctx, paths, index + 1, avatarId);
            }
        } else {
            logger.error("❌ Erreur test existence [{}]: {}", index + 1, existsResult.cause().getMessage());
            // Continuer avec le chemin suivant
            testAllPathsWithDiagnostic(ctx, paths, index + 1, avatarId);
        }
    });
}

// Méthode récursive pour tester les chemins
private void tryServeAvatar(RoutingContext ctx, String[] paths, int index, int avatarId) {
    if (index >= paths.length) {
        // Aucun fichier trouvé, servir un avatar SVG par défaut
        logger.info("🎨 Aucun fichier image trouvé, génération SVG pour avatar {}", avatarId);
        serveDefaultSvgAvatar(ctx, avatarId);
        return;
    }

    String currentPath = paths[index];
    logger.info("🔍 Test chemin [{}]: {}", index + 1, currentPath);

    vertx.fileSystem().readFile(currentPath, result -> {
        if (result.succeeded()) {
            logger.info("✅ SUCCÈS! Avatar {} trouvé au chemin: {}", avatarId, currentPath);
            ctx.response()
               .putHeader("Content-Type", "image/jpeg")
               .putHeader("Cache-Control", "public, max-age=86400")
               .putHeader("Access-Control-Allow-Origin", "*")
               .putHeader("Access-Control-Allow-Methods", "GET")
               .putHeader("Access-Control-Allow-Headers", "Content-Type")
               .end(result.result());
        } else {
            logger.warn("❌ Chemin [{}] échoué: {}", index + 1, result.cause().getMessage());
            // Essayer le chemin suivant
            tryServeAvatar(ctx, paths, index + 1, avatarId);
        }
    });
}

// Avatar SVG par défaut
private void serveDefaultSvgAvatar(RoutingContext ctx, int avatarId) {
    // Couleurs différentes pour chaque avatar
    String[] colors = {
        "#FF5722", // Rouge-Orange (1)
        "#4CAF50", // Vert (2) 
        "#2196F3", // Bleu (3)
        "#FF9800", // Orange (4)
        "#9C27B0", // Violet (5)
        "#607D8B", // Bleu-Gris (6)
        "#795548", // Marron (7)
        "#E91E63", // Rose (8)
        "#009688"  // Turquoise (9)
    };
    
    String color = colors[(avatarId - 1) % colors.length];
    
    // SVG avec dégradé et style moderne
    String avatarSvg = String.format("""
        <svg width="100" height="100" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <radialGradient id="grad%d" cx="50%%" cy="30%%" r="70%%">
                    <stop offset="0%%" style="stop-color:%s;stop-opacity:1" />
                    <stop offset="100%%" style="stop-color:%s;stop-opacity:0.7" />
                </radialGradient>
                <filter id="shadow%d">
                    <feDropShadow dx="2" dy="2" stdDeviation="3" flood-opacity="0.3"/>
                </filter>
            </defs>
            <circle cx="50" cy="50" r="45" fill="url(#grad%d)" stroke="#ffffff" stroke-width="3" filter="url(#shadow%d)"/>
            <text x="50" y="65" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="white" text-anchor="middle" filter="url(#shadow%d)">%d</text>
        </svg>
        """, avatarId, color, color, avatarId, avatarId, avatarId, avatarId, avatarId);
    
    logger.info("✅ Avatar SVG par défaut généré pour ID: {} avec couleur: {}", avatarId, color);
    
    ctx.response()
       .putHeader("Content-Type", "image/svg+xml")
       .putHeader("Cache-Control", "public, max-age=3600")
       .putHeader("Access-Control-Allow-Origin", "*")
       .putHeader("Access-Control-Allow-Methods", "GET")
       .putHeader("Access-Control-Allow-Headers", "Content-Type")
       .end(avatarSvg);
}
// Dans la méthode handleListAvatars(), modifier aussi :
public void handleListAvatars(RoutingContext ctx) {
    JsonArray avatars = new JsonArray();
    
    // CORRIGÉ: Générer avatars 1-9 (au lieu de 1-10)
    for (int i = 1; i <= 9; i++) {
        JsonObject avatar = new JsonObject()
            .put("id", i)
            .put("name", "Avatar " + i)
            .put("url", "/api/avatars/" + i);
        avatars.add(avatar);
    }

    ctx.response()
       .putHeader("Content-Type", "application/json")
       .putHeader("Access-Control-Allow-Origin", "*") // CORS
       .end(new JsonObject()
           .put("avatars", avatars)
           .put("count", 9) // Corrigé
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
    
    // VERSION PLUS SIMPLE: Étapes séparées
    DatabaseClient.authenticateUser(username, password)
        .onSuccess(authenticated -> {
            if (authenticated) {
                // Si authentifié, récupérer le profil
                DatabaseClient.getPlayerProfileByUsername(username)
                    .onSuccess(playerProfile -> {
                        // Succès: retourner les données avec playerId
                        JsonObject response = new JsonObject()
                            .put("message", "Login successful")
                            .put("success", true)
                            .put("playerId", playerProfile.getInteger("playerId"))
                            .put("username", username);
                        
                        ctx.response()
                            .setStatusCode(200)
                            .putHeader("Content-Type", "application/json")
                            .end(response.encode());
                            
                        logger.info("✅ User '{}' logged in successfully with playerId: {}", 
                                   username, playerProfile.getInteger("playerId"));
                    })
                    .onFailure(err -> {
                        logger.error("Error getting profile for user '{}': {}", username, err.getMessage());
                        ctx.response()
                            .setStatusCode(500)
                            .end(new JsonObject().put("error", "Failed to get user profile").encode());
                    });
            } else {
                // Échec de l'authentification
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


