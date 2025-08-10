# Système MQTT des Avatars

## Vue d'ensemble

Le système MQTT des avatars permet aux contrôleurs de charger et mettre à jour les avatars des joueurs via MQTT au lieu d'HTTP, offrant une communication en temps réel et plus efficace.

## Architecture

### Frontend (Controller)
- **Fichier principal**: `controller/controller.js`
- **Service MQTT**: `controller/mqtt-service.js`
- **Configuration MQTT**: `controller/mqtt-config.js`

### Backend (Java)
- **Contrôleur MQTT**: `java-backend/src/main/java/com/example/mqtt/MqttController.java`
- **Service MQTT**: `java-backend/src/main/java/com/example/mqtt/MqttService.java`
- **Topics MQTT**: `java-backend/src/main/java/com/example/mqtt/MqttTopics.java`

## Topics MQTT

### Topics d'Avatars
- **`group-53/avatar/request`** - Demande de liste d'avatars
- **`group-53/avatar/update`** - Mise à jour d'avatar
- **`group-53/avatar/list/response`** - Réponse avec la liste d'avatars
- **`group-53/avatar/update/response`** - Réponse de mise à jour d'avatar

## Flux de Communication

### 1. Chargement des Avatars
```
Controller → MQTT → Backend
    ↓
Controller ← MQTT ← Backend (liste des avatars)
```

**Requête** (topic: `avatar/request`):
```json
{
  "requestId": "avatar_list_1234567890",
  "controllerId": "controller-001",
  "timestamp": "2024-01-01T12:00:00.000Z"
}
```

**Réponse** (topic: `avatar/list/response`):
```json
{
  "success": true,
  "requestId": "avatar_list_1234567890",
  "timestamp": 1704110400000,
  "avatars": [
    {
      "id": 1,
      "name": "Avatar 1",
      "url": "/api/avatars/1"
    },
    // ... autres avatars
  ]
}
```

### 2. Mise à Jour d'Avatar
```
Controller → MQTT → Backend
    ↓
Controller ← MQTT ← Backend (confirmation)
```

**Requête** (topic: `avatar/update`):
```json
{
  "requestId": "avatar_update_1234567890",
  "controllerId": "controller-001",
  "playerId": 123,
  "avatarId": 5,
  "timestamp": "2024-01-01T12:00:00.000Z"
}
```

**Réponse** (topic: `avatar/update/response`):
```json
{
  "success": true,
  "requestId": "avatar_update_1234567890",
  "playerId": 123,
  "avatarId": 5,
  "timestamp": 1704110400000
}
```

## Implémentation

### Frontend (JavaScript)

#### Chargement des Avatars
```javascript
async function loadAvailableAvatars() {
  try {
    // Vérifier la connexion MQTT
    if (!window.mqttService || !window.mqttService.getConnectionStatus()) {
      console.warn('[AVATAR] MQTT non connecté, utilisation des avatars statiques');
      generateStaticAvatars();
      return false;
    }
    
    // Créer un ID de requête unique
    const requestId = 'avatar_list_' + Date.now();
    
    // Préparer la requête MQTT
    const avatarRequest = {
      requestId: requestId,
      controllerId: window.controllerId,
      timestamp: new Date().toISOString()
    };
    
    // Publier la requête sur le topic MQTT
    const success = window.mqttService.publish('AVATAR_TOPICS.LIST_REQUEST', avatarRequest);
    
    if (!success) {
      throw new Error('Échec de l\'envoi de la requête MQTT');
    }
    
    // Attendre la réponse MQTT avec un timeout
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        console.warn('[AVATAR] Timeout MQTT, utilisation des avatars statiques');
        generateStaticAvatars();
        resolve(false);
      }, 5000);
      
      // Stocker la requête en attente
      pendingRequests.set(requestId, {
        type: 'avatar_list',
        timestamp: Date.now(),
        resolve: (success) => {
          clearTimeout(timeout);
          pendingRequests.delete(requestId);
          resolve(success);
        }
      });
    });
    
  } catch (error) {
    console.warn('[AVATAR] Erreur lors du chargement via MQTT:', error);
    generateStaticAvatars();
    return false;
  }
}
```

#### Sauvegarde d'Avatar
```javascript
async function saveSelectedAvatar() {
  try {
    // Vérifier que MQTT est connecté
    if (!window.mqttService || !window.mqttService.getConnectionStatus()) {
      throw new Error('MQTT non connecté');
    }
    
    // Créer un ID de requête unique
    const requestId = 'avatar_update_' + Date.now();
    
    // Préparer la requête MQTT
    const avatarUpdateRequest = {
      requestId: requestId,
      controllerId: window.controllerId,
      playerId: currentPlayer.playerId,
      avatarId: selectedAvatarId,
      timestamp: new Date().toISOString()
    };
    
    // Publier la requête sur le topic MQTT
    const success = window.mqttService.publish('AVATAR_TOPICS.UPDATE_REQUEST', avatarUpdateRequest);
    
    if (!success) {
      throw new Error('Échec de l\'envoi de la requête MQTT');
    }
    
    // Attendre la réponse MQTT
    // ... gestion de la réponse
    
  } catch (error) {
    console.error('[AVATAR] Error updating avatar via MQTT:', error);
    // Fallback vers HTTP si nécessaire
  }
}
```

### Backend (Java)

#### Gestion des Requêtes d'Avatars
```java
private void handleAvatarRequest(JsonObject data) {
    try {
        logger.info("[AVATAR] Received avatar list request: {}", data.encode());
        
        String requestId = data.getString("requestId");
        String controllerId = data.getString("controllerId");
        
        if (requestId == null || controllerId == null) {
            logger.warn("[AVATAR] Invalid avatar request - missing requestId or controllerId");
            return;
        }
        
        // Créer la liste des avatars disponibles
        JsonObject avatarResponse = new JsonObject()
            .put("success", true)
            .put("requestId", requestId)
            .put("timestamp", System.currentTimeMillis())
            .put("avatars", createAvatarList());
        
        // Publier la réponse avec la méthode appropriée
        mqttService.publishAvailableAvatars(avatarResponse);
        
        logger.info("[AVATAR] Sent avatar list response to controller {}: {} avatars", 
                   controllerId, createAvatarList().size());
        
    } catch (Exception e) {
        logger.error("[AVATAR] Error handling avatar request: {}", e.getMessage());
        // Gestion d'erreur...
    }
}
```

#### Gestion des Mises à Jour d'Avatars
```java
private void handleAvatarUpdateRequest(JsonObject data) {
    try {
        logger.info("[AVATAR] Received avatar update request: {}", data.encode());
        
        String requestId = data.getString("requestId");
        String controllerId = data.getString("controllerId");
        Integer playerId = data.getInteger("playerId");
        Integer avatarId = data.getInteger("avatarId");
        
        if (requestId == null || controllerId == null || playerId == null || avatarId == null) {
            logger.warn("[AVATAR] Invalid avatar update request - missing required fields");
            return;
        }
        
        // Mettre à jour l'avatar du joueur dans la base de données
        PlayerService.getInstance().updateAvatar(playerId, avatarId)
            .onSuccess(success -> {
                if (success) {
                    // Envoyer une réponse de succès
                    JsonObject successResponse = new JsonObject()
                        .put("success", true)
                        .put("requestId", requestId)
                        .put("playerId", playerId)
                        .put("avatarId", avatarId)
                        .put("timestamp", System.currentTimeMillis());
                    
                    mqttService.publishAvatarUpdate(successResponse);
                    
                } else {
                    // Envoyer une réponse d'échec
                    JsonObject failureResponse = new JsonObject()
                        .put("success", false)
                        .put("requestId", requestId)
                        .put("playerId", playerId)
                        .put("error", "Player not found")
                        .put("timestamp", System.currentTimeMillis());
                    
                    mqttService.publishAvatarUpdate(failureResponse);
                }
            })
            .onFailure(error -> {
                // Gestion des erreurs...
            });
            
    } catch (Exception e) {
        logger.error("[AVATAR] Error handling avatar update request: {}", e.getMessage());
        // Gestion d'erreur...
    }
}
```

## Test du Système

### Fichier de Test
Un fichier de test est disponible : `test-mqtt-avatars.html`

### Utilisation du Test
1. Ouvrir `test-mqtt-avatars.html` dans un navigateur
2. Configurer l'URL du broker MQTT (par défaut: `ws://localhost:9001`)
3. Configurer l'ID du contrôleur
4. Se connecter au broker MQTT
5. Tester le chargement des avatars
6. Vérifier les logs MQTT

### Prérequis
- Broker MQTT en cours d'exécution (Mosquitto)
- Backend Java démarré
- Connexion WebSocket MQTT activée

## Avantages du Système MQTT

1. **Communication en Temps Réel**: Pas de polling HTTP
2. **Efficacité**: Réduction de la charge serveur
3. **Scalabilité**: Support de multiples contrôleurs
4. **Fiabilité**: Gestion des timeouts et fallbacks
5. **Cohérence**: Même protocole pour toutes les communications

## Fallbacks et Gestion d'Erreurs

### Frontend
- Fallback vers avatars statiques si MQTT échoue
- Fallback vers HTTP si MQTT timeout
- Gestion des reconnexions automatiques

### Backend
- Validation des données d'entrée
- Gestion des erreurs de base de données
- Logs détaillés pour le débogage

## Configuration

### Variables d'Environnement
- `MQTT_MESSAGE_PREFIX`: Préfixe des topics MQTT (défaut: "group-53/")

### Broker MQTT
- Port WebSocket: 9001
- Port TCP: 1883
- Authentification: configurée dans `mosquitto/config/mosquitto.conf`

## Dépannage

### Problèmes Courants
1. **Connexion MQTT échoue**: Vérifier que le broker est démarré
2. **Pas de réponses**: Vérifier les topics et les abonnements
3. **Erreurs de parsing**: Vérifier le format JSON des messages
4. **Timeouts**: Augmenter les délais ou vérifier la latence réseau

### Logs
- Frontend: Console du navigateur
- Backend: Logs Java avec niveau INFO pour les avatars
- Broker: Logs Mosquitto pour les connexions

## Évolutions Futures

1. **Compression des messages** pour réduire la bande passante
2. **Chiffrement MQTT** pour la sécurité
3. **Gestion des avatars personnalisés** uploadés par les utilisateurs
4. **Synchronisation multi-appareils** pour le même joueur
5. **Cache local** des avatars pour améliorer les performances
