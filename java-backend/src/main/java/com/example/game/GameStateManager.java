package com.example.game;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.vertx.core.Future;
import io.vertx.core.Promise;
import io.vertx.core.Vertx;
import io.vertx.core.eventbus.EventBus;
import io.vertx.core.json.JsonObject;
import io.vertx.core.json.JsonArray;

import com.example.database.DatabaseClient;
import com.example.game.GameModel.PlayerState;
import com.example.game.GameModel.PlayerStatus;

/**
 * Manages multiplayer game sessions for Simon Game
 */
public class GameStateManager {

    private static final Logger logger = LoggerFactory.getLogger(GameStateManager.class);

    private static GameStateManager instance;
    private final EventBus eventBus;
    private final Vertx vertx;

    private static final int MAX_PLAYERS = 10;
    
    private final Map<Integer, PlayerState> playerStates = new ConcurrentHashMap<>(); // playerId -> PlayerState
    private final Map<String, Integer> assignedControllers = new ConcurrentHashMap<>(); // controllerId -> playerId
    private int currentLobbyId = -1;
    private int joinOrderCounter = 1;
    
    // Référence au MqttService pour publier les mises à jour
    private com.example.mqtt.MqttService mqttService;

    private GameStateManager(Vertx vertx) {
        this.vertx = vertx;
        this.eventBus = vertx.eventBus();
        logger.info("GameStateManager initialized");
        
        // ✅ NOUVEAU : Initialiser les écouteurs d'événements
        initializeEventListeners();
    }
    
    /**
     * Définir le MqttService pour publier les mises à jour
     */
    public void setMqttService(com.example.mqtt.MqttService mqttService) {
        this.mqttService = mqttService;
        logger.info("🎮 MqttService set in GameStateManager");
    }

    public static synchronized GameStateManager getInstance(Vertx vertx) {
        if (instance == null) {
            instance = new GameStateManager(vertx);
        }
        return instance;
    }

    /**
     * Create or join session - called when player enters multiplayer lobby
     */
    public Future<JsonObject> createOrJoinSession(int playerId, String controllerId) {
        Promise<JsonObject> promise = Promise.promise();

        // Vérifier si le contrôleur est déjà attribué
        if (assignedControllers.containsKey(controllerId)) {
            Integer assignedPlayerId = assignedControllers.get(controllerId);
            if (!assignedPlayerId.equals(playerId)) {
                promise.fail("Controller " + controllerId + " is already assigned to another player");
                return promise.future();
            }
        }

        DatabaseClient.getPlayerProfile(playerId)
            .onSuccess(profile -> {
                if (profile == null) {
                    promise.fail("Player not found");
                    return;
                }

                String username = profile.getString("username");
                Integer avatarIdObj = profile.getInteger("avatar");
                int avatarId = (avatarIdObj != null) ? avatarIdObj : 1;

                // Create lobby if first player
                if (currentLobbyId == -1) {
                    createNewLobby()
                        .onSuccess(lobbyId -> {
                            currentLobbyId = lobbyId;
                            addPlayerToSession(playerId, username, avatarId, controllerId, promise);
                        })
                        .onFailure(error -> {
                            logger.error("Failed to create lobby: {}", error.getMessage());
                            promise.fail("Failed to create session");
                        });
                } else {
                    addPlayerToSession(playerId, username, avatarId, controllerId, promise);
                }
            })
            .onFailure(error -> {
                logger.error("Failed to get player profile: {}", error.getMessage());
                promise.fail("Player profile not found");
            });

        return promise.future();
    }

    /**
     * Add player to current session
     */
    private void addPlayerToSession(int playerId, String username, int avatarId, String controllerId, Promise<JsonObject> promise) {
        if (playerStates.containsKey(playerId)) {
            // Player already in session
            promise.complete(getSessionInfo());
            return;
        }

        if (playerStates.size() >= MAX_PLAYERS) {
            promise.fail("Session is full");
            return;
        }

        // Add player to database lobby
        DatabaseClient.addPlayerToLobby(currentLobbyId, playerId, joinOrderCounter++)
            .onSuccess(added -> {
                if (added) {
                    // Add to local state with all required fields
                    PlayerState playerState = new PlayerState(username, playerId, avatarId, controllerId);
                    playerState.joinOrder = joinOrderCounter - 1;
                    playerState.status = PlayerStatus.WAITING; // Statut par défaut WAITING
                    playerStates.put(playerId, playerState);
                    
                    // Marquer le contrôleur comme attribué
                    assignedControllers.put(controllerId, playerId);

                    logger.info("Player {} (ID: {}) joined session {} with controller {}", username, playerId, currentLobbyId, controllerId);

                    // Notify other players via EventBus
                    eventBus.publish("session.player.joined", new JsonObject()
                        .put("playerId", playerId)
                        .put("username", username)
                        .put("avatarId", avatarId)
                        .put("controllerId", controllerId));

                    // Publier la mise à jour via MQTT
                    publishLobbyUpdate();

                    promise.complete(getSessionInfo());
                } else {
                    promise.fail("Failed to add player to session");
                }
            })
            .onFailure(error -> {
                logger.error("Failed to add player to lobby: {}", error.getMessage());
                promise.fail("Database error");
            });
    }

    /**
     * Update player ready status
     */
    public Future<JsonObject> updatePlayerStatus(int playerId, boolean isReady) {
        Promise<JsonObject> promise = Promise.promise();

        PlayerState playerState = playerStates.get(playerId);
        if (playerState == null) {
            promise.fail("Player not in session");
            return promise.future();
        }

        // Update status
        playerState.status = isReady ? PlayerStatus.READY : PlayerStatus.WAITING;

        String username = playerState.username;
        logger.info("Player {} (ID: {}) status updated to: {}", username, playerId, isReady ? "READY" : "WAITING");

        // Notify via EventBus
        eventBus.publish("session.player.ready", new JsonObject()
            .put("playerId", playerId)
            .put("username", username)
            .put("isReady", isReady));

        promise.complete(getSessionInfo());
        return promise.future();
    }

    /**
     * Remove player from session
     */
    public Future<Boolean> removePlayer(int playerId) {
        Promise<Boolean> promise = Promise.promise();

        PlayerState removed = playerStates.remove(playerId);
        if (removed == null) {
            promise.complete(false);
            return promise.future();
        }

        // Libérer le contrôleur
        String controllerId = removed.controllerId;
        if (controllerId != null && !controllerId.isEmpty()) {
            assignedControllers.remove(controllerId);
            logger.info("Controller {} freed from player {}", controllerId, playerId);
        }

        DatabaseClient.removePlayerFromLobby(currentLobbyId, playerId)
            .onSuccess(ok -> {
                logger.info("Player {} removed from session", playerId);

                // Notify via EventBus
                eventBus.publish("session.player.left", new JsonObject()
                    .put("playerId", playerId)
                    .put("username", removed.username)
                    .put("controllerId", controllerId));

                // Publier la mise à jour via MQTT
                publishLobbyUpdate();

                promise.complete(true);
            })
            .onFailure(error -> {
                logger.error("Failed to remove player from lobby: {}", error.getMessage());
                promise.complete(false);
            });

        return promise.future();
    }

    /**
     * Get current session information
     */
    public JsonObject getSessionInfo() {
        List<JsonObject> playersList = new ArrayList<>();
        
        for (PlayerState playerState : playerStates.values()) {
            JsonObject playerInfo = new JsonObject()
                .put("playerId", playerState.playerId)
                .put("username", playerState.username)
                .put("avatarId", playerState.avatarId)
                .put("controllerId", playerState.controllerId)
                .put("status", playerState.status.toString())
                .put("joinOrder", playerState.joinOrder)
                .put("totalMoves", playerState.totalMoves)
                .put("time", playerState.time)
                .put("round", playerState.round)
                .put("score", playerState.score);
            
            playersList.add(playerInfo);
        }
        
        JsonObject sessionInfo = new JsonObject()
            .put("lobbyId", currentLobbyId)
            .put("players", playersList)
            .put("playerCount", playerStates.size())
            .put("maxPlayers", MAX_PLAYERS);
        
        return sessionInfo;
    }

    /**
     * Get available controllers (not assigned to any player)
     */
    public List<String> getAvailableControllers(List<String> allControllers) {
        List<String> availableControllers = new ArrayList<>();
        
        for (String controllerId : allControllers) {
            if (!assignedControllers.containsKey(controllerId)) {
                availableControllers.add(controllerId);
            }
        }
        
        return availableControllers;
    }

    /**
     * Check if a controller is available
     */
    public boolean isControllerAvailable(String controllerId) {
        return !assignedControllers.containsKey(controllerId);
    }

    /**
     * Get player ID assigned to a controller
     */
    public Integer getPlayerForController(String controllerId) {
        return assignedControllers.get(controllerId);
    }
    
    /**
     * ✅ NOUVEAU : Met à jour les statistiques de jeu d'un joueur
     */
    public void updatePlayerGameStats(String controllerId, int totalMoves, long totalGameTime, 
                                    int completedSequences, int finalScore, boolean isActive, boolean isEliminated) {
        try {
            Integer playerId = assignedControllers.get(controllerId);
            if (playerId != null) {
                PlayerState playerState = playerStates.get(playerId);
                if (playerState != null) {
                    // Mettre à jour les statistiques
                    playerState.totalMoves = totalMoves;
                    playerState.time = formatTime(totalGameTime);
                    playerState.round = completedSequences;
                    playerState.score = finalScore;
                    
                    // Mettre à jour le statut
                    if (isEliminated) {
                        playerState.status = PlayerStatus.ELIMINATED;
                    } else if (isActive) {
                        playerState.status = PlayerStatus.ACTIVE;
                    }
                    
                    logger.debug("📡 Updated player {} stats: moves={}, time={}, round={}, score={}, status={}", 
                        playerState.username, totalMoves, playerState.time, completedSequences, finalScore, playerState.status);
                }
            }
        } catch (Exception e) {
            logger.error("❌ Error updating player game stats: {}", e.getMessage(), e);
        }
    }
    
    /**
     * ✅ NOUVEAU : Formate le temps en millisecondes vers MM:SS
     */
    private String formatTime(long milliseconds) {
        if (milliseconds <= 0) return "00:00";
        
        long totalSeconds = milliseconds / 1000;
        long minutes = totalSeconds / 60;
        long seconds = totalSeconds % 60;
        
        return String.format("%02d:%02d", minutes, seconds);
    }

    /**
     * ✅ NOUVEAU : Récupère les données des contrôleurs pour le lobby
     */
    public JsonObject getControllerDataForLobby() {
        try {
            // Créer un objet avec toutes les données des contrôleurs
            JsonObject controllerData = new JsonObject()
                .put("type", "controller_data_response")
                .put("timestamp", System.currentTimeMillis());
            
            // Ajouter les données de chaque contrôleur
            JsonArray controllersArray = new JsonArray();
            for (Map.Entry<String, Integer> entry : assignedControllers.entrySet()) {
                String controllerId = entry.getKey();
                Integer playerId = entry.getValue();
                PlayerState playerState = playerStates.get(playerId);
                
                if (playerState != null) {
                    JsonObject controllerInfo = new JsonObject()
                        .put("controllerId", controllerId)
                        .put("playerId", playerId)
                        .put("username", playerState.username)
                        .put("avatarId", playerState.avatarId)
                        .put("totalMoves", playerState.totalMoves)
                        .put("time", playerState.time)
                        .put("round", playerState.round)
                        .put("score", playerState.score)
                        .put("status", playerState.status.toString())
                        .put("joinOrder", playerState.joinOrder);
                    
                    controllersArray.add(controllerInfo);
                }
            }
            
            controllerData.put("controllers", controllersArray);
            controllerData.put("controllerCount", controllersArray.size());
            
            logger.debug("📡 Generated controller data for lobby: {} controllers", controllersArray.size());
            
            return controllerData;
            
        } catch (Exception e) {
            logger.error("❌ Error generating controller data for lobby: {}", e.getMessage(), e);
            return new JsonObject()
                .put("type", "controller_data_response")
                .put("error", "Failed to generate controller data")
                .put("controllers", new JsonArray())
                .put("controllerCount", 0)
                .put("timestamp", System.currentTimeMillis());
        }
    }

    /**
     * Publier les mises à jour du lobby via MQTT
     */
    private void publishLobbyUpdate() {
        if (mqttService == null) {
            logger.debug("⚠️ MqttService not available for lobby update");
            return;
        }
        
        try {
            JsonObject sessionInfo = getSessionInfo();
            
            // Publier la liste des joueurs
            JsonObject playerUpdate = new JsonObject()
                .put("type", "player_list_update")
                .put("players", sessionInfo.getJsonArray("players"))
                .put("playerCount", sessionInfo.getInteger("playerCount"))
                .put("timestamp", System.currentTimeMillis());
            
            mqttService.publishLobbyMessage("group-53/lobby/players", playerUpdate);
            
            logger.debug("📡 Published lobby update: {} players", 
                sessionInfo.getInteger("playerCount"));
                
        } catch (Exception e) {
            logger.error("❌ Error publishing lobby update: {}", e.getMessage());
        }
    }

    // ==================== PRIVATE HELPER METHODS ====================

    private Future<Integer> createNewLobby() {
        return DatabaseClient.createLobby("Simon Multiplayer Session", MAX_PLAYERS);
    }
    
    /**
     * ✅ NOUVEAU : Initialiser les écouteurs d'événements pour synchroniser les données
     */
    private void initializeEventListeners() {
        // Écouter les mises à jour de nom d'utilisateur
        eventBus.consumer("player.events", message -> {
            try {
                JsonObject event = (JsonObject) message.body();
                String eventType = event.getString("type");
                
                if ("USERNAME_UPDATED".equals(eventType)) {
                    int playerId = event.getInteger("playerId");
                    String newUsername = event.getString("newUsername");
                    
                    // ✅ NOUVEAU : Mettre à jour le nom en mémoire
                    PlayerState playerState = playerStates.get(playerId);
                    if (playerState != null) {
                        String oldUsername = playerState.username;
                        playerState.username = newUsername;
                        
                        logger.info("✅ Username updated in GameStateManager: {} -> {} (Player ID: {})", 
                            oldUsername, newUsername, playerId);
                        
                        // ✅ NOUVEAU : Publier la mise à jour MQTT pour synchroniser le frontend
                        publishLobbyUpdate();
                    } else {
                        logger.warn("⚠️ Player {} not found in session for username update", playerId);
                    }
                }
            } catch (Exception e) {
                logger.error("❌ Error handling player event: {}", e.getMessage());
            }
        });
        
        logger.info("✅ Event listeners initialized in GameStateManager");
    }
}