# 🎮 Simon Controller - Guide d'utilisation

## 📁 Fichiers inclus
- `controller.html` - Interface principale du contrôleur
- `controller.css` - Styles et animations
- `controller.js` - Logique du jeu et communication MQTT
- `env.js` - Configuration MQTT

## 🚀 Comment utiliser

### Option 1 : Ouverture directe
1. Double-cliquer sur `controller.html`
2. Le navigateur s'ouvre automatiquement
3. ✅ CSS et JS se chargent correctement

### Option 2 : Serveur web local (recommandé)
```bash
# Dans le dossier web-controller
python3 -m http.server 8000
# ou
npx serve .

# Puis ouvrir : http://localhost:8000
```

## ⚙️ Configuration MQTT

**Modifier `env.js` selon votre serveur :**

```javascript
window.__ENV__ = {
  MQTT_BROKER_URL: "VOTRE-IP-LOCALE",  // ou serveur public
  MQTT_BROKER_PORT: "9001",
  MQTT_USERNAME: "group-53",
  MQTT_PASSWORD: "X4k#sL8yNp1D",
  MQTT_MESSAGE_PREFIX: "group-53/",
};
```

## 🎯 Fonctionnalités

### Affichage en temps réel
- **SCORE** : Score calculé (séquences + vitesse)
- **ROUND** : Nombre de séquences complétées
- **TIME** : Temps individuel du joueur
- **TIMEOUT** : Compte à rebours avec alerte rouge à 5s

### Système de score équitable
- 85% progression (séquences complétées)
- 15% efficacité (bonus de vitesse)
- Ranking automatique (1, 2, 3...)

## 🧪 Tests disponibles

Ouvrir la console du navigateur et utiliser :

```javascript
// Tester le compte à rebours
window.testGame.testCountdown();

// Vérifier l'état du jeu
console.log(window.testGame.gameState);

// Tester les séquences
window.testGame.testSequence(3);
```

## 🔧 Dépannage

**CSS/JS ne se charge pas ?**
- Vérifier que tous les fichiers sont dans le même dossier
- Utiliser un serveur web local au lieu d'ouvrir directement
- Vérifier la console du navigateur pour les erreurs

**Connexion MQTT échoue ?**
- Vérifier l'IP du serveur MQTT dans `env.js`
- S'assurer que le serveur MQTT est démarré
- Vérifier les credentials (username/password)

## 📊 Informations détaillées

Chaque contrôleur affiche maintenant :
- **completedRounds** : Nombre de rounds terminés
- **totalMoves** : Total des moves réussis (1+2+3+4...)
- **finalPosition** : Ranking final (1, 2, 3...)

---

**Développé par Group-53** 🚀
