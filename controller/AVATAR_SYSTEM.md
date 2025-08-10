# Système d'Avatars - Simon Arena Controller

## Vue d'ensemble

Le système d'avatars permet d'afficher des images personnalisées pour chaque utilisateur connecté, en récupérant l'ID de l'avatar depuis la base de données.

## Fonctionnement

### 1. Récupération de l'Avatar ID
- Quand un utilisateur se connecte, le backend renvoie l'ID de l'avatar dans la réponse MQTT
- L'ID de l'avatar est stocké dans `data.userData.avatar`
- Si l'utilisateur n'a pas d'avatar assigné, la valeur est `NULL` ou `undefined`

### 2. Affichage de l'Avatar
- **Avec Avatar ID** : Affiche l'image depuis `/api/avatars/{id}` (endpoint backend)
- **Sans Avatar ID** : Affiche la première lettre du nom d'utilisateur

### 3. Logique d'Affichage
```javascript
function updateAvatarDisplay(avatarId, username) {
  if (avatarId && typeof avatarId === 'number' && avatarId >= 1 && avatarId <= 9) {
    // Afficher l'image de l'avatar
    showAvatarImage(avatarId);
  } else {
    // Afficher l'initiale du nom d'utilisateur
    showTextAvatar(username.charAt(0).toUpperCase());
  }
}
```

## Structure des Fichiers

### Images d'Avatar
- **Emplacement** : `java-backend/src/main/java/com/example/avatars/`
- **Format** : JPEG
- **Nomenclature** : `1.jpeg`, `2.jpeg`, ..., `9.jpeg`
- **URL d'accès** : `http://localhost:8080/avatars/{id}.jpeg`

### Base de Données
```sql
-- Exemple de la table users
id | username | password_hash | avatar_id
1  | roy      | $2a$10$...   | NULL
2  | ange     | $2a$10$...   | NULL  
3  | alexis   | $2a$10$...   | 8
4  | baba     | $2a$10$...   | NULL
5  | nelly    | $2a$10$...   | 3
6  | Leo      | $2a$10$...   | 9
7  | Duval    | $2a$10$...   | 8
8  | junior   | $2a$10$...   | 5
```

## Modifications Apportées

### 1. HTML (`controller.html`)
- Ajout d'un élément `<img>` pour l'image d'avatar
- ID unique pour l'élément texte et l'image

### 2. CSS (`controller.css`)
- Styles pour l'image d'avatar (`.avatar-img`)
- Même dimensions et apparence que l'avatar texte

### 3. JavaScript (`controller.js`)
- Nouvelle fonction `updateAvatarDisplay()`
- Modification de `loginPlayer()` pour gérer les avatars
- Modification de `handleLoginResponse()` pour récupérer l'ID
- Réinitialisation de l'avatar dans `logoutPlayer()`

## Utilisation

### Connexion d'un Utilisateur
1. L'utilisateur saisit ses identifiants
2. Le backend vérifie l'authentification
3. Si valide, le backend renvoie l'ID de l'avatar
4. Le frontend appelle `updateAvatarDisplay(avatarId, username)`
5. L'interface affiche l'image ou le texte approprié

### Déconnexion
1. L'utilisateur clique sur le bouton de déconnexion
2. L'avatar est réinitialisé à l'état par défaut
3. L'interface revient à l'état initial

## Test

Un fichier de test est disponible : `test-avatar.html`
- Affiche toutes les images d'avatar disponibles
- Permet de tester les différents scénarios
- Vérifie que les URLs sont correctes

## Points d'Attention

### 1. Gestion des Erreurs
- Si l'image ne se charge pas, l'utilisateur voit l'avatar texte
- Les logs console indiquent le statut de chargement

### 2. Performance
- Les images sont chargées à la demande
- Pas de préchargement des avatars

### 3. Sécurité
- Les avatars sont servis depuis le backend
- Validation de l'ID (1-9 uniquement)

## Évolutions Futures

- Possibilité d'uploader des avatars personnalisés
- Cache des images d'avatar
- Avatars animés ou GIF
- Système de récompenses d'avatars
