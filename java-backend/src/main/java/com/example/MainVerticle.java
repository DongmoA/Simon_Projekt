package com.example;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.example.database.DatabaseClient;
//import com.example.game.GameService;
import com.example.game.GameStateManager;
import com.example.http.HttpController;
import com.example.http.HttpServerVerticle;
import com.example.mqtt.MqttVerticle;
import com.example.object.ObjectController;
import io.vertx.core.AbstractVerticle;
import io.vertx.core.Promise;
import io.vertx.core.Vertx;
import io.vertx.core.json.JsonObject;

public class MainVerticle extends AbstractVerticle {
    private static final Logger logger = LoggerFactory.getLogger(MainVerticle.class);

    @Override
    public void start(Promise<Void> startPromise) {
        setupJDBCPool();
        GameStateManager.getInstance(vertx);

        // Instanzen erstellen
        MqttVerticle mqtt = new MqttVerticle();
        HttpServerVerticle http = new HttpServerVerticle();
        //GameService gs = new GameService();

        // MQTT Verticle zuerst deployen
        vertx.deployVerticle(mqtt)
            .compose(mqttId -> {
                logger.info("MqttVerticle deployed: {}", mqttId);
                
                // Dann HTTP Verticle mit Callback für Setup deployen
                return vertx.deployVerticle(http);
            })
            /* .compose(httpId -> {
                logger.info("HttpServerVerticle deployed: {}", httpId);
                
                // Jetzt die Routen einrichten (nach dem Deployment)
                setupHttpVerticle(http);
                
                // GameService deployen
                //return vertx.deployVerticle(gs);
            })*/
            .onSuccess(gameId -> {
                //logger.info("GameService deployed: {}", gameId);
                logger.info("Alle Verticles und GameStateManager gestartet.");
                startPromise.complete();
            })
            .onFailure(err -> {
                logger.error("Deployment fehlgeschlagen: {}", err.getMessage());
                startPromise.fail(err);
            });
    }

    private void setupJDBCPool() {
        JsonObject config = new JsonObject()
            .put("DB_HOST", System.getenv("DB_HOST") != null ? System.getenv("DB_HOST") : "mariadb")
            .put("DB_PORT", System.getenv("DB_PORT") != null ? Integer.parseInt(System.getenv("DB_PORT")) : 3306)
            .put("DB_NAME", System.getenv("DB_NAME") != null ? System.getenv("DB_NAME") : "simon_game")
            .put("DB_USER", System.getenv("DB_USER") != null ? System.getenv("DB_USER") : "user")
            .put("DB_PASSWORD", System.getenv("DB_PASSWORD") != null ? System.getenv("DB_PASSWORD") : "userpassword");

        DatabaseClient.initialize(vertx, config);
    }

    private void setupHttpVerticle(HttpServerVerticle httpVerticle) {
        // Prüfen, ob der Router existiert, bevor er verwendet wird
        if (httpVerticle.router == null) {
            logger.error("Router ist null! Kann keine Routen einrichten.");
            return;
        }

        final List<HttpController> controllers = List.of(
            new ObjectController(vertx)
        );

        controllers.forEach(controller -> {
            try {
                controller.registerRoutes(httpVerticle.router);
                logger.info("Routen registriert für Controller: {}", controller.getClass().getSimpleName());
            } catch (Exception e) {
                logger.error("Registrierung der Routen für Controller fehlgeschlagen: {}", e.getMessage());
            }
        });
    }

    public static void main(String[] args) {
        Vertx vertx = Vertx.vertx();
        vertx.deployVerticle(new MainVerticle(), res -> {
            if (res.succeeded()) {
                logger.info("Verticle Deployment erfolgreich");
            } else {
                logger.error("Verticle Deployment fehlgeschlagen: {}", res.cause().getMessage());
            }
        });
    }
}