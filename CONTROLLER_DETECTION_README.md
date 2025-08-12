# 🎮 Automatic Controller Detection

## Overview

Cette fonctionnalité implémente une détection automatique des contrôleurs web qui se connectent et se déconnectent en temps réel. Le système utilise MQTT pour la communication en temps réel et HTTP comme fallback.

## 🚀 Features

### ✅ Détection Automatique
- **Connexion automatique** : Les contrôleurs web sont détectés dès qu'ils s'ouvrent
- **Déconnexion automatique** : Les contrôleurs sont retirés quand ils se ferment
- **Heartbeat** : Système de pulsation pour détecter les contrôleurs inactifs
- **Timeout** : Nettoyage automatique des contrôleurs inactifs (10 secondes)

### 📡 Communication
- **MQTT en temps réel** : Mises à jour instantanées via MQTT
- **HTTP fallback** : Polling HTTP si MQTT n'est pas disponible
- **EventBus** : Communication interne entre services

### 🎯 Interface Utilisateur
- **Mises à jour en temps réel** : L'interface se met à jour automatiquement
- **Notifications** : Messages de succès/info pour les connexions/déconnexions
- **Statut détaillé** : Affichage du nombre de contrôleurs par type
- **Indicateur MQTT** : Indication si les mises à jour sont en temps réel

## 🏗️ Architecture

### Frontend (`./frontend/`)
```
index.html          # Interface principale avec détection
script.js           # Logique de détection MQTT + HTTP
```

### Web-Controller (`./web-controller/`)
```
controller.html     # Interface du contrôleur
controller.js       # Logique MQTT + heartbeat
```

### Backend Java
```
MqttService.java    # Gestion des contrôleurs + heartbeat
MqttController.java # Router MQTT
PlayerService.java  # API HTTP pour les contrôleurs
```

## 🔧 Configuration

### MQTT Broker
- **URL** : `ws://localhost:9001` (Mosquitto WebSocket)
- **Topics** :
  - `group-53/controller/{id}/register` : Enregistrement/déconnexion
  - `group-53/connection/status` : Mises à jour de la liste
  - `group-53/controller/{id}/heartbeat` : Pulsation

### Timeouts
- **Heartbeat** : 3 secondes
- **Timeout inactif** : 10 secondes
- **Nettoyage** : Vérification toutes les 5 secondes

## 🧪 Test

### Fichier de Test
Utilisez `test-controller-detection.html` pour tester la fonctionnalité :

1. **Ouvrir** : `http://localhost:8080/test-controller-detection.html`
2. **Tester HTTP** : Vérifier l'endpoint `/api/controller/register`
3. **Tester MQTT** : Vérifier la connexion MQTT
4. **Ouvrir Contrôleur** : Tester l'ouverture d'un contrôleur web

### Tests Automatiques
```bash
# 1. Démarrer le backend
cd java-backend
mvn clean install
java -jar target/your-app.jar

# 2. Ouvrir le frontend
# http://localhost:8080

# 3. Ouvrir un contrôleur
# http://localhost:81/controller.html

# 4. Vérifier la détection automatique
```

## 📊 Fonctionnement

### 1. Connexion d'un Contrôleur
```
1. Contrôleur s'ouvre → controller.js
2. Envoi register MQTT → MqttController
3. MqttService ajoute → registeredControllers
4. Publication update → group-53/connection/status
5. Frontend reçoit → Mise à jour interface
```

### 2. Heartbeat
```
1. Contrôleur envoie heartbeat → Toutes les 3s
2. MqttService met à jour → controllerLastSeen
3. Timer vérifie inactifs → Toutes les 5s
4. Suppression si timeout → > 10s
```

### 3. Déconnexion
```
1. Contrôleur se ferme → beforeunload
2. Envoi disconnect MQTT → register: false
3. MqttService supprime → removeController()
4. Publication update → Interface mise à jour
```

## 🔍 Debug

### Logs Backend
```java
// MqttService.java
logger.info("🎮 {} has registered (Total: {})", controllerId, registeredControllers.size());
logger.info("🔌 {} has disconnected (Total: {})", controllerId, registeredControllers.size());
logger.debug("💓 Heartbeat received from: {}", controllerId);
```

### Logs Frontend
```javascript
// script.js
console.log('📡 Received controller list update:', data.controllers);
console.log('🎮 Controllers updated via MQTT:', controllers.length);
console.log('💓 Heartbeat sent:', controllerId);
```

### Logs Web-Controller
```javascript
// controller.js
console.log('🎮 Register sent:', controllerId);
console.log('💓 Heartbeat sent:', controllerId);
console.log('🔌 Disconnect sent:', controllerId);
```

## 🐛 Troubleshooting

### Problème : Contrôleurs non détectés
1. **Vérifier MQTT** : `ws://localhost:9001` accessible ?
2. **Vérifier HTTP** : `/api/controller/register` répond ?
3. **Vérifier logs** : Erreurs dans la console ?

### Problème : Détection lente
1. **MQTT actif** : Vérifier la connexion MQTT
2. **Heartbeat** : Vérifier les logs heartbeat
3. **Timeout** : Réduire CONTROLLER_TIMEOUT si nécessaire

### Problème : Contrôleurs fantômes
1. **Timeout** : Augmenter CONTROLLER_TIMEOUT
2. **Nettoyage** : Vérifier le timer de nettoyage
3. **Logs** : Vérifier les suppressions automatiques

## 🚀 Améliorations Futures

### Possibles Extensions
- **WebSocket** : Remplacer MQTT par WebSocket natif
- **Persistance** : Sauvegarder l'état des contrôleurs
- **Authentification** : Sécuriser les connexions
- **Métriques** : Dashboard de monitoring
- **Notifications** : Push notifications pour nouveaux contrôleurs

### Optimisations
- **Compression** : Réduire la taille des messages MQTT
- **Cache** : Mise en cache des listes de contrôleurs
- **Batch** : Traitement par lot des mises à jour
- **Retry** : Logique de retry pour les échecs

## 📝 Notes Techniques

### Sécurité
- Les contrôleurs web sont identifiés par un ID unique
- Pas d'authentification requise pour la détection
- Les messages MQTT sont publics (group-53)

### Performance
- Heartbeat toutes les 3 secondes par contrôleur
- Nettoyage toutes les 5 secondes
- Timeout de 10 secondes pour l'inactivité

### Compatibilité
- Fallback HTTP si MQTT indisponible
- Support des contrôleurs physiques et web
- Compatible avec l'architecture existante
