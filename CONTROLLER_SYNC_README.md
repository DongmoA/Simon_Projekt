# 🎮 Controller Data Synchronization

## Vue d'ensemble

Cette fonctionnalité permet de synchroniser automatiquement les données des contrôleurs (score, moves, time, etc.) avec le lobby en temps réel. Les données sont envoyées à la fin de chaque round et à la fin du jeu via MQTT.

## 🔄 Flux de synchronisation

```
GameService → MQTT → Lobby (Frontend)
     ↓
finishRoundInternal() → sendControllerDataToLobby() → group-53/lobby/controller-data
```

## 📁 Fichiers modifiés

### Backend Java

1. **`GameService.java`**
   - Ajout de `sendControllerDataToLobby()` qui envoie les données via MQTT
   - Appelé dans `finishRoundInternal()` et `finishGameInternal()`

2. **`HttpServerVerticle.java`**
   - Nouvelle route `/api/game/controller-data` pour récupérer les données via HTTP

3. **`GameStateManager.java`**
   - Nouvelle méthode `getControllerDataForLobby()` pour formater les données

### Frontend

1. **`lobby.js`**
   - Écoute MQTT sur `group-53/lobby/controller-data`
   - Met à jour automatiquement le tableau des joueurs
   - Polling HTTP de secours toutes les 2 secondes

## 🚀 Utilisation

### 1. Démarrer le backend
```bash
cd java-backend
mvn clean compile
# Démarrer le serveur
```

### 2. Ouvrir le lobby
- Aller sur `frontend/lobby/lobby.html`
- Le lobby se connecte automatiquement à MQTT
- Les données se synchronisent en temps réel

### 3. Tester la synchronisation
- Ouvrir `test-controller-sync.html` dans un navigateur
- Se connecter à MQTT
- Observer les messages de synchronisation

## 📡 Format des données MQTT

### Topic: `group-53/lobby/controller-data`

```json
{
  "type": "controller_data_update",
  "round": 3,
  "timestamp": 1703123456789,
  "controllers": [
    {
      "controllerId": "controller-001",
      "totalMoves": 15,
      "totalGameTime": 45000,
      "completedSequences": 3,
      "finalScore": 1250,
      "finalPosition": 1,
      "isActive": true,
      "isEliminated": false
    }
  ]
}
```

## 🔧 Configuration

### MQTT Broker
- URL: `ws://localhost:9001` (par défaut)
- Topics: `group-53/lobby/*`

### Polling HTTP
- Endpoint: `/api/game/controller-data`
- Fréquence: Toutes les 2 secondes
- Fallback si MQTT indisponible

## 🧪 Tests

### Test de base
1. Démarrer le jeu
2. Jouer quelques rounds
3. Vérifier que le tableau se met à jour

### Test MQTT
1. Ouvrir `test-controller-sync.html`
2. Se connecter à MQTT
3. Observer les messages de synchronisation

### Test HTTP
1. Cliquer sur "Load Controller Data"
2. Vérifier la réponse de l'API

## 🐛 Dépannage

### MQTT non connecté
- Vérifier que le broker MQTT fonctionne
- Vérifier l'URL de connexion
- Regarder les logs du backend

### Données non synchronisées
- Vérifier que `GameService` a un `MqttService` valide
- Vérifier les logs de `sendControllerDataToLobby()`
- Tester l'endpoint HTTP directement

### Frontend ne se met pas à jour
- Vérifier la connexion MQTT dans la console
- Vérifier que les topics sont bien souscrits
- Tester le polling HTTP

## 📝 Logs utiles

### Backend
```
📡 Sent controller data update to lobby for round 3: 4 controllers
📡 Controller data sent to lobby: 4 controllers
```

### Frontend
```
📡 Received MQTT controller data update: {...}
📡 Processing controller data update: [...]
📡 Updated player Player1 with controller data: {...}
```

## 🔮 Améliorations futures

1. **WebSocket** au lieu de MQTT pour une latence plus faible
2. **Compression** des données pour réduire la bande passante
3. **Différentiation** des mises à jour (seulement les changements)
4. **Historique** des scores et statistiques
5. **Notifications** push pour les événements importants
