# 🎮 Session Management System - Simon Arcade

## 📋 Vue d'ensemble

Ce système permet aux joueurs de rejoindre et quitter des sessions de jeu depuis leur contrôleur via MQTT. Le bouton "Session Beitreten" se transforme en "Session Verlassen" une fois que le joueur a rejoint une session.

## 🔄 Flux de fonctionnement

### 1. Connexion initiale
- Le joueur s'authentifie via le contrôleur
- Le contrôleur se connecte au broker MQTT
- Le joueur peut maintenant rejoindre une session

### 2. Rejoindre une session
- Le joueur clique sur "Session Beitreten"
- Le contrôleur envoie une demande MQTT `LOBBY_SESSION_JOIN`
- Le backend Java traite la demande et crée/assigne une session
- Le contrôleur reçoit une réponse `LOBBY_SESSION_JOIN_RESPONSE`
- Le bouton devient "Session Verlassen" (rouge)
- Le joueur peut maintenant cliquer sur "Bereit"

### 3. Quitter une session
- Le joueur clique sur "Session Verlassen"
- Le contrôleur envoie une demande MQTT `LOBBY_SESSION_LEAVE`
- Le backend Java traite la demande et retire le joueur
- Le contrôleur reçoit une réponse `LOBBY_SESSION_LEAVE_RESPONSE`
- Le bouton redevient "Session Beitreten" (bleu)
- L'état "Bereit" est réinitialisé

### 4. Gestion des états "Bereit"
- Le joueur clique sur "Bereit" pour indiquer qu'il est prêt
- Le contrôleur envoie une demande MQTT `LOBBY_SESSION_READY`
- Le backend met à jour l'état du joueur
- Le bouton devient "Nicht Bereit" (rouge)
- Le joueur peut cliquer à nouveau pour ne plus être prêt

## 🏗️ Architecture

### Frontend (Contrôleur)
- **Fichier principal**: `controller/controller.js`
- **Interface**: `controller/controller.html`
- **Gestion MQTT**: `controller/mqtt-service.js`

### Backend (Java)
- **Contrôleur MQTT**: `java-backend/src/main/java/com/example/mqtt/MqttController.java`
- **Gestionnaire d'état**: `java-backend/src/main/java/com/example/game/GameStateManager.java`
- **Service MQTT**: `java-backend/src/main/java/com/example/mqtt/MqttService.java`

### Lobby
- **Fichier principal**: `lobby/lobby.js`
- **Interface**: `lobby/lobby.html`

## 📡 Topics MQTT

### Demandes
- `lobby/session/join` - Rejoindre une session
- `lobby/session/leave` - Quitter une session
- `lobby/session/ready` - Changer l'état "prêt"

### Réponses
- `lobby/session/join/response` - Réponse à la demande de rejoindre
- `lobby/session/leave/response` - Réponse à la demande de quitter
- `lobby/session/ready/response` - Réponse à la demande de changement d'état

### Notifications
- `lobby/session/update` - Mise à jour générale de la session
- `lobby/session/player_joined` - Notification qu'un joueur a rejoint
- `lobby/session/player_left` - Notification qu'un joueur a quitté
- `lobby/session/player_ready` - Notification qu'un joueur a changé d'état

## 🚀 Fonctionnalités

### ✅ Implémentées
- [x] Rejoindre une session
- [x] Quitter une session
- [x] Gestion des états "prêt"
- [x] Transformation automatique des boutons
- [x] Gestion des erreurs et timeouts
- [x] Nettoyage automatique des requêtes expirées
- [x] Restauration d'état après reconnexion MQTT
- [x] Notifications en temps réel
- [x] Mode debug pour les tests

### 🔧 Améliorations apportées
- **Gestion des requêtes en cours**: Suivi des demandes avec timeouts
- **Gestion des erreurs robuste**: Messages d'erreur détaillés et récupération automatique
- **Synchronisation d'état**: Mise à jour immédiate de l'interface utilisateur
- **Reconnexion intelligente**: Restauration automatique de l'état de session
- **Nettoyage automatique**: Suppression des requêtes expirées
- **Mode debug**: Outils de test et de diagnostic

## 🧪 Tests

### Page de test
Ouvrez `test-session.html` pour tester le système :

1. **Ouvrez le contrôleur**: `controller/controller.html`
2. **Ouvrez le lobby**: `lobby/lobby.html`
3. **Utilisez la page de test** pour vérifier le fonctionnement

### Fonctions de debug
En mode développement (localhost), utilisez la console :

```javascript
// Contrôleur
window.debugController.getState()           // État actuel
window.debugController.simulateJoinSession() // Simuler rejoindre
window.debugController.simulateLeaveSession() // Simuler quitter
window.debugController.simulateReadyToggle()  // Simuler ready
window.debugController.cleanup()            // Nettoyer

// Lobby
window.debugLobby.gameState()              // État du lobby
window.debugLobby.addTestPlayers()         // Ajouter des joueurs de test
window.debugLobby.resetSession()           // Réinitialiser
window.debugLobby.startSimulation()        // Démarrer simulation
```

## 📱 Interface utilisateur

### États des boutons
- **"Session Beitreten"** (bleu): Le joueur peut rejoindre une session
- **"Session Verlassen"** (rouge): Le joueur est dans une session
- **"Bereit"** (bleu): Le joueur n'est pas prêt
- **"Nicht Bereit"** (rouge): Le joueur est prêt

### Indicateurs visuels
- **Statut du joueur**: Affiché sous le nom du joueur
- **Informations de session**: ID de session affiché quand actif
- **Messages de feedback**: Notifications pour toutes les actions

## 🔍 Dépannage

### Problèmes courants

#### 1. Le bouton ne change pas
- Vérifiez la connexion MQTT
- Regardez la console pour les erreurs
- Vérifiez que le backend Java fonctionne

#### 2. Erreurs de timeout
- Vérifiez la latence réseau
- Augmentez les valeurs de timeout si nécessaire
- Vérifiez que le backend répond rapidement

#### 3. État désynchronisé
- Utilisez `window.debugController.cleanup()`
- Reconnectez-vous au contrôleur
- Vérifiez les logs du backend

### Logs utiles
- **Contrôleur**: Console du navigateur
- **Backend Java**: Logs de l'application
- **MQTT**: Broker Mosquitto

## 🚀 Démarrage rapide

1. **Démarrer le backend Java**
   ```bash
   cd java-backend
   ./mvnw spring-boot:run
   ```

2. **Démarrer le broker MQTT** (si pas déjà fait)
   ```bash
   docker-compose up mosquitto
   ```

3. **Ouvrir le contrôleur**
   ```
   controller/controller.html
   ```

4. **Ouvrir le lobby**
   ```
   lobby/lobby.html
   ```

5. **Tester le système**
   ```
   test-session.html
   ```

## 📚 Références

- **MQTT**: [Eclipse Paho](https://www.eclipse.org/paho/)
- **Backend**: Spring Boot + Vert.x
- **Frontend**: JavaScript vanilla + HTML/CSS
- **Architecture**: Event-driven + MQTT pub/sub

## 🤝 Contribution

Pour améliorer le système :
1. Testez d'abord avec la page de test
2. Vérifiez la compatibilité MQTT
3. Mettez à jour cette documentation
4. Testez sur différents navigateurs

---

**Note**: Ce système est conçu pour être robuste et récupérer automatiquement des erreurs de connexion. En cas de problème, vérifiez d'abord les logs et utilisez les outils de debug.

