// Variables globales
let gameState = 'waiting';
let currentRound = 1;
let gameScore = 0;
let gameTime = 0;
let moveCount = 1;
let isReady = false;
let isLoggedIn = false;
let currentPlayer = null;
let selectedAvatarId = null; // Pour le sélecteur d'avatar
let currentAvatarId = null; // Pour l'avatar actuellement affiché

// Generate unique controller ID for this browser session
window.controllerId = 'controller_' + Math.random().toString(36).substring(2, 15) + '_' + Date.now().toString(36);
console.log('[CONTROLLER] Generated unique controller ID:', window.controllerId);

// Éléments DOM
const quarters = document.querySelectorAll('.simon-quarter');
const gameMessage = document.getElementById('gameMessage');
const messageTitle = document.getElementById('messageTitle');
const messageText = document.getElementById('messageText');
const joinSessionBtn = document.getElementById('joinSessionBtn');
const readyBtn = document.getElementById('readyBtn');
const resetBtn = document.getElementById('resetBtn');
const networkStatus = document.getElementById('networkStatus');
const playerStatus = document.getElementById('playerStatus');

// Éléments d'avatar et login
const avatarContainer = document.getElementById('avatarContainer');
const avatarPlaceholder = document.getElementById('avatarPlaceholder');
const playerCard = document.getElementById('playerCard');
const loginModal = document.getElementById('loginModal');
const usernameInput = document.getElementById('usernameInput');
const passwordInput = document.getElementById('passwordInput');
const loginSubmitBtn = document.getElementById('loginSubmitBtn');
const cancelLoginBtn = document.getElementById('cancelLoginBtn');
const registerLink = document.getElementById('registerLink');

const logoutBtn = document.getElementById('logoutBtn');

// Éléments d'inscription
const registerModal = document.getElementById('registerModal');
const registerUsernameInput = document.getElementById('registerUsernameInput');
const registerPasswordInput = document.getElementById('registerPasswordInput');
const registerPasswordConfirmInput = document.getElementById('registerPasswordConfirmInput');
const registerSubmitBtn = document.getElementById('registerSubmitBtn');
const cancelRegisterBtn = document.getElementById('cancelRegisterBtn');
const backToLoginLink = document.getElementById('backToLoginLink');

// Fonctions d'interface
function showMessage(title, text, duration = 3000, type = 'info') {
  messageTitle.textContent = title || '';
  messageText.textContent = text || '';
  gameMessage.style.display = 'block';
  
  // Reset inline styles
  gameMessage.style.backgroundColor = '';
  gameMessage.style.border = '';
  gameMessage.style.color = '';

  // Apply simple color coding by type
  if (type === 'success') {
    gameMessage.style.backgroundColor = 'rgba(46, 204, 113, 0.15)'; // green-ish
    gameMessage.style.border = '1px solid #2ecc71';
    gameMessage.style.color = '#2ecc71';
  } else if (type === 'error') {
    gameMessage.style.backgroundColor = 'rgba(231, 76, 60, 0.15)'; // red-ish
    gameMessage.style.border = '1px solid #e74c3c';
    gameMessage.style.color = '#e74c3c';
  } else {
    gameMessage.style.backgroundColor = 'rgba(52, 152, 219, 0.12)'; // info blue-ish
    gameMessage.style.border = '1px solid #3498db';
    gameMessage.style.color = '#3498db';
  }
  
  if (duration > 0) {
    setTimeout(() => {
      gameMessage.style.display = 'none';
    }, duration);
  }
}

function updateNetworkStatus(connected) {
  if (connected) {
    networkStatus.textContent = 'MQTT Verbunden';
    networkStatus.className = 'network-status connected';
  } else {
    networkStatus.textContent = 'MQTT Getrennt';
    networkStatus.className = 'network-status disconnected';
  }
}

function updatePlayerStatus(status) {
  playerStatus.textContent = status;
  playerStatus.className = `player-status ${status.toLowerCase().replace(' ', '-')}`;
}

function updateGameStats() {
  document.getElementById('gameScore').textContent = gameScore;
  document.getElementById('roundCount').textContent = currentRound;
  document.getElementById('moveCount').textContent = moveCount;
}

function animateQuarter(color) {
  const quarter = document.querySelector(`[data-color="${color}"]`);
  if (quarter) {
    quarter.classList.add('active');
    setTimeout(() => {
      quarter.classList.remove('active');
    }, 300);
  }
}

function showLogin() {
  loginModal.style.display = 'flex';
  usernameInput.focus();
  // clear inline feedback if exists
  const fb = document.getElementById('loginFeedback');
  if (fb) { fb.style.display = 'none'; fb.textContent = ''; fb.style.backgroundColor=''; fb.style.border=''; fb.style.color=''; }
}

function hideLogin() {
  loginModal.style.display = 'none';
  usernameInput.value = '';
  passwordInput.value = '';
  const fb = document.getElementById('loginFeedback');
  if (fb) { fb.style.display = 'none'; fb.textContent = ''; }
}

function showRegister() {
  registerModal.style.display = 'flex';
  registerUsernameInput.focus();
  const fb = document.getElementById('registerFeedback');
  if (fb) { fb.style.display = 'none'; fb.textContent = ''; fb.style.backgroundColor=''; fb.style.border=''; fb.style.color=''; }
}

function hideRegister() {
  registerModal.style.display = 'none';
  registerUsernameInput.value = '';
  registerPasswordInput.value = '';
  registerPasswordConfirmInput.value = '';
  const fb = document.getElementById('registerFeedback');
  if (fb) { fb.style.display = 'none'; fb.textContent = ''; }
}

function loginPlayer(username, level = 1, avatarId = null) {
  currentPlayer = {
    name: username,
    level: level,
    avatarId: avatarId,
    playerId: window.currentPlayerId || null
  };
  
  // Mettre à jour l'avatar actuel
  currentAvatarId = avatarId;
  
  isLoggedIn = true;
  avatarPlaceholder.style.display = 'none';
  playerCard.style.display = 'flex';
  
  document.getElementById('loggedPlayerName').textContent = currentPlayer.name;
  document.getElementById('playerLevel').textContent = currentPlayer.level;
  
  // Gérer l'affichage de l'avatar
  updateAvatarDisplay(avatarId, username);
  
  // Mettre à jour aussi le panneau de contrôle
  document.getElementById('playerName').textContent = currentPlayer.name;
  document.getElementById('playerStatus').textContent = 'Angemeldet';
  document.getElementById('playerStatus').className = 'player-status angemeldet';
  
  updateConnectionBadge(true);
  hideLogin();
  showMessage('Angemeldet!', `Willkommen ${currentPlayer.name}!`, 2000, 'success');
}

// Fonction pour gérer l'affichage de l'avatar
function updateAvatarDisplay(avatarId, username) {
  const minecraftAvatar = document.getElementById('minecraftAvatar');
  const avatarImg = document.getElementById('avatarImg');
  
      if (avatarId && typeof avatarId === 'number' && avatarId >= 1 && avatarId <= 9) {
      // Afficher l'image de l'avatar via l'API du backend
      minecraftAvatar.style.display = 'none';
      avatarImg.style.display = 'block';
      
      // Utiliser le même endpoint que le frontend MQTT
      const hostname = window.location.hostname;
      const backendUrl = `http://${hostname}:8080`;
      avatarImg.src = `${backendUrl}/api/avatars/${avatarId}`;
      
      console.log(`[AVATAR] Loading avatar image from: ${avatarImg.src}`);
    } else {
    // Afficher l'initiale du nom d'utilisateur
    minecraftAvatar.style.display = 'flex';
    avatarImg.style.display = 'none';
    minecraftAvatar.textContent = username.charAt(0).toUpperCase();
    
    console.log(`[AVATAR] Using text avatar: ${username.charAt(0).toUpperCase()}`);
  }
}

function logoutPlayer() {
  // Publier l'événement de déconnexion du joueur
  if (window.mqttService.getConnectionStatus() && currentPlayer) {
    const playerData = {
      username: currentPlayer.name,
      timestamp: new Date().toISOString(),
      action: 'logout'
    };
    
    window.mqttService.publish('PLAYER_LEAVE', playerData);
  }
  
  isLoggedIn = false;
  currentPlayer = null;
  currentAvatarId = null; // Réinitialiser l'avatar actuel
  avatarPlaceholder.style.display = 'flex';
  playerCard.style.display = 'none';
  
  // Remettre les valeurs par défaut
  document.getElementById('loggedPlayerName').textContent = 'Nicht angemeldet';
  document.getElementById('playerLevel').textContent = '-';
  document.getElementById('playerName').textContent = 'Gast';
  document.getElementById('playerStatus').textContent = 'Nicht angemeldet';
  document.getElementById('playerStatus').className = 'player-status waiting';
  
  // Réinitialiser l'affichage de l'avatar
  const minecraftAvatar = document.getElementById('playerCard').querySelector('#minecraftAvatar');
  const avatarImg = document.getElementById('playerCard').querySelector('#avatarImg');
  minecraftAvatar.style.display = 'flex';
  minecraftAvatar.textContent = 'S';
  avatarImg.style.display = 'none';
  avatarImg.src = '';
  
  updateNetworkStatus(false);
  showMessage('Abgemeldet', 'Auf Wiedersehen!', 1500);
}

function updateConnectionBadge(online) {
  const badge = document.getElementById('connectionBadge');
  if (online) {
    badge.textContent = 'Online';
    badge.className = 'connection-badge online';
  } else {
    badge.textContent = 'Offline';
    badge.className = 'connection-badge offline';
  }
}

// Event Listeners pour l'avatar et login
avatarPlaceholder.addEventListener('click', showLogin);

cancelLoginBtn.addEventListener('click', hideLogin);

loginSubmitBtn.addEventListener('click', () => {
  const username = usernameInput.value.trim();
  const password = passwordInput.value.trim();
  
  if (username && password) {
    // Real authentication over MQTT
    if (window.mqttService.getConnectionStatus()) {
      const requestId = 'login_' + Date.now();
      const loginData = {
        requestId: requestId,
        controllerId: window.controllerId,
        username: username,
        password: password,
        timestamp: new Date().toISOString()
      };

      console.log('[AUTH] Publishing MQTT login request:', loginData);
      window.mqttService.publish('LOGIN_REQUEST', loginData);

      window.pendingLoginRequest = requestId;
      showMessage('Verbindung...', 'Anmeldung läuft...', 1000, 'info');
    } else {
      showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 3000, 'error');
    }
  } else {
    showMessage('Fehler', 'Bitte alle Felder ausfüllen!', 2000, 'error');
  }
});

logoutBtn.addEventListener('click', logoutPlayer);

registerLink.addEventListener('click', () => {
  hideLogin();
  showRegister();
});

// Event listeners pour l'inscription
cancelRegisterBtn.addEventListener('click', hideRegister);

backToLoginLink.addEventListener('click', () => {
  hideRegister();
  showLogin();
});

registerSubmitBtn.addEventListener('click', () => {
  const username = registerUsernameInput.value.trim();
  const password = registerPasswordInput.value.trim();
  const passwordConfirm = registerPasswordConfirmInput.value.trim();
  
  // Validation des champs
  if (!username || !password || !passwordConfirm) {
    showMessage('Fehler', 'Bitte alle Felder ausfüllen!', 2000);
    return;
  }
  
  // Validation de la longueur du mot de passe
  if (password.length < 4) {
    showMessage('Fehler', 'Das Passwort muss mindestens 4 Zeichen lang sein!', 2000, 'error');
    return;
  }
  
  // Vérification que les mots de passe correspondent
  if (password !== passwordConfirm) {
    showMessage('Fehler', 'Die Passwörter stimmen nicht überein!', 2000);
    return;
  }
  
      // Real registration over MQTT
      if (window.mqttService.getConnectionStatus()) {
        const requestId = 'register_' + Date.now();
        const registerData = {
          requestId: requestId,
          controllerId: window.controllerId,
          username: username,
          password: password,
          timestamp: new Date().toISOString()
        };

        console.log('[AUTH] Publishing MQTT register request:', registerData);
        window.mqttService.publish('REGISTER_REQUEST', registerData);

        window.pendingRegisterRequest = requestId;
        showMessage('Registrierung läuft...', 'Account wird über MQTT erstellt...', 2000, 'info');
      } else {
        showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000, 'error');
      }
});

// Event listener pour Enter dans les champs de login
usernameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') passwordInput.focus();
});

passwordInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') loginSubmitBtn.click();
});

// Event listeners pour Enter dans les champs d'inscription
registerUsernameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') registerPasswordInput.focus();
});

registerPasswordInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') registerPasswordConfirmInput.focus();
});

registerPasswordConfirmInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') registerSubmitBtn.click();
});

// Gestion des clics sur les quartiers
quarters.forEach(quarter => {
  quarter.addEventListener('click', () => {
    if (!isLoggedIn) {
      showMessage('Nicht angemeldet', 'Bitte melde dich zuerst an!', 2000);
      return;
    }
    
    const color = quarter.dataset.color;
    animateQuarter(color);
    
    // Vrai envoi MQTT
    if (window.mqttService.getConnectionStatus()) {
      const gameInput = {
        username: currentPlayer.name,
        color: color,
        timestamp: new Date().toISOString(),
        action: 'button_press'
      };
      
      window.mqttService.publish('GAME_INPUT', gameInput);
      showMessage('Eingabe gesendet', `${color.toUpperCase()} Button über MQTT gesendet`, 1000);
    } else {
      showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000);
    }
    
    // Augmenter le compteur de mouvements
    moveCount++;
    updateGameStats();
  });
});

// Gestion des boutons de contrôle
joinSessionBtn.addEventListener('click', () => {
  if (!isLoggedIn) {
    showMessage('Nicht angemeldet', 'Bitte melde dich zuerst an!', 2000, 'info');
    return;
  }
  
  // Vérifier si le joueur est déjà dans une session
  if (joinSessionBtn.textContent === 'Session verlassen') {
    // Déconnexion de session
    showMessage('Session verlassen', 'Verlasse die Session...', 2000, 'info');
    updatePlayerStatus('Session verlassen');
    
    if (window.mqttService.getConnectionStatus()) {
      const requestId = 'leave_' + Date.now();
      const leavePayload = {
        requestId,
        controllerId: window.controllerId,
        playerId: window.currentPlayerId || null,
        username: currentPlayer.name,
        timestamp: new Date().toISOString()
      };
      console.log('[LOBBY] Publishing MQTT leave request:', leavePayload);
      window.mqttService.publish('LOBBY_SESSION_LEAVE', leavePayload);
      window.pendingLeaveRequest = requestId;
    } else {
      showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000, 'error');
    }
    
    // Remettre le bouton à l'état initial
    joinSessionBtn.textContent = 'Session Beitreten';
    joinSessionBtn.classList.remove('danger');
    
    // Remettre le bouton ready à l'état initial
    isReady = false;
    readyBtn.textContent = 'Bereit';
    readyBtn.classList.remove('danger');
    updatePlayerStatus('Angemeldet');
    
    return;
  }
  
  // Connexion à une session
  showMessage('Session beitreten', 'Suche nach verfügbaren Sessions...', 2000, 'info');
  updatePlayerStatus('Suche Session');
  
  if (window.mqttService.getConnectionStatus()) {
    const requestId = 'join_' + Date.now();
    const joinPayload = {
      requestId,
      controllerId: window.controllerId,
      playerId: window.currentPlayerId || null,
      username: currentPlayer.name,
      avatarId: currentPlayer.avatarId || null,
      timestamp: new Date().toISOString()
    };
    console.log('[LOBBY] Publishing MQTT join request:', joinPayload);
    window.mqttService.publish('LOBBY_SESSION_JOIN', joinPayload);
    window.pendingJoinRequest = requestId;
  } else {
    showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000, 'error');
  }
});

readyBtn.addEventListener('click', () => {
  if (!isLoggedIn) {
    showMessage('Nicht angemeldet', 'Bitte melde dich zuerst an!', 2000, 'info');
    return;
  }
  
  // Vérifier si le joueur est dans une session
  if (joinSessionBtn.textContent !== 'Session verlassen') {
    showMessage('Keine Session', 'Tritt zuerst einer Session bei!', 2000, 'info');
    return;
  }
  
  isReady = !isReady;
  if (isReady) {
    readyBtn.textContent = 'Nicht bereit';
    readyBtn.classList.add('danger');
    updatePlayerStatus('Bereit');
    
    // Publier l'état "prêt" via MQTT vers lobby
    if (window.mqttService.getConnectionStatus()) {
      const requestId = 'ready_' + Date.now();
      const readyData = {
        requestId,
        controllerId: window.controllerId,
        playerId: window.currentPlayerId || null,
        isReady: true,
        timestamp: new Date().toISOString()
      };
      window.mqttService.publish('LOBBY_SESSION_READY', readyData);
      window.pendingReadyRequest = requestId;
    }
    
    showMessage('Bereit!', 'Warten auf andere Spieler...', 1500);
  } else {
    readyBtn.textContent = 'Bereit';
    readyBtn.classList.remove('danger');
    updatePlayerStatus('Wartend');
    
    // Publier l'état "non prêt" via MQTT
    if (window.mqttService.getConnectionStatus()) {
      const requestId = 'ready_' + Date.now();
      const readyData = {
        requestId,
        controllerId: window.controllerId,
        playerId: window.currentPlayerId || null,
        isReady: false,
        timestamp: new Date().toISOString()
      };
      window.mqttService.publish('LOBBY_SESSION_READY', readyData);
      window.pendingReadyRequest = requestId;
    }
    
    showMessage('Nicht bereit', 'Klicke bereit wenn du spielen willst', 1500);
  }
});

resetBtn.addEventListener('click', () => {
  gameScore = 0;
  currentRound = 1;
  moveCount = 1;
  gameTime = 0;
  updateGameStats();
  document.getElementById('gameTime').textContent = '00:00';
  document.getElementById('currentRound').textContent = '1';
  showMessage('Reset', 'Spiel wurde zurückgesetzt', 1500);
});

// Gestion du clavier
document.addEventListener('keydown', (event) => {
  if (!isLoggedIn) return;
  
  let color = null;
  switch(event.key.toLowerCase()) {
    case 'q': color = 'red'; break;
    case 'w': color = 'green'; break;
    case 'a': color = 'blue'; break;
    case 's': color = 'yellow'; break;
  }
  
  if (color) {
    animateQuarter(color);
    console.log(`Taste ${event.key.toUpperCase()} gedrückt - ${color}`);
    moveCount++;
    updateGameStats();
  }
});

// Timer de jeu
setInterval(() => {
  if (gameState === 'playing') {
    gameTime++;
    const minutes = Math.floor(gameTime / 60).toString().padStart(2, '0');
    const seconds = (gameTime % 60).toString().padStart(2, '0');
    document.getElementById('gameTime').textContent = `${minutes}:${seconds}`;
  }
}, 1000);

// ========== GAME TIMER AND STATUS HANDLERS ==========

function handleGameTimer(data) {
    console.log('[GAME] Timer update received:', data);
    
    if (data.type === 'countdown' && typeof data.seconds === 'number') {
        const seconds = data.seconds;
        
        if (seconds > 0) {
            // Afficher le message de countdown avec urgence
            showMessage(
                `🎮 Spiel startet in ${seconds}s!`,
                'Nicht bereite Spieler: Bitte "Bereit" klicken!',
                1000, // Durée courte car le message se met à jour chaque seconde
                'info'
            );
            
            // Mettre à jour le statut du joueur
            if (isLoggedIn && joinSessionBtn.textContent === 'Session verlassen') {
                if (isReady) {
                    updatePlayerStatus(`Bereit - Start in ${seconds}s`);
                } else {
                    updatePlayerStatus(`⚠️ NICHT BEREIT - ${seconds}s`);
                }
            }
        } else if (seconds === 0) {
            // Le jeu démarre maintenant
            showMessage(
                '🚀 Spiel gestartet!',
                'Das Simon-Spiel hat begonnen!',
                3000,
                'success'
            );
            
            if (isLoggedIn && joinSessionBtn.textContent === 'Session verlassen') {
                updatePlayerStatus('Spiel läuft');
                gameState = 'playing';
            }
        }
    }
}

function handleGameStatus(data) {
    console.log('[GAME] Status update received:', data);
    
    if (data.state) {
        switch (data.state) {
            case 'COUNTDOWN':
                // Countdown commencé - message d'avertissement persistant
                showMessage(
                    '⏰ Countdown gestartet!',
                    'Das Spiel startet bald. Stelle sicher, dass du bereit bist!',
                    5000,
                    'info'
                );
                break;
                
            case 'PLAYING':
                // Jeu démarré
                showMessage(
                    '🎮 Spiel aktiv!',
                    'Das Simon-Spiel ist jetzt in Gange!',
                    3000,
                    'success'
                );
                gameState = 'playing';
                
                if (isLoggedIn && joinSessionBtn.textContent === 'Session verlassen') {
                    updatePlayerStatus('Spiel läuft');
                }
                break;
                
            case 'WAITING':
                // Retour à l'attente (countdown annulé)
                showMessage(
                    '⏸️ Countdown abgebrochen',
                    'Nicht genügend bereite Spieler. Warten auf mehr Spieler...',
                    3000,
                    'info'
                );
                gameState = 'waiting';
                
                if (isLoggedIn && joinSessionBtn.textContent === 'Session verlassen') {
                    updatePlayerStatus(isReady ? 'Bereit' : 'Wartend');
                }
                break;
        }
    }
}

// ========== AUTHENTICATION HANDLERS ==========

function handleLoginResponse(data) {
    console.log('[AUTH] Login response received:', data);
    
    if (data.success && data.userData) {
        // Login réussi
        const username = data.userData.username;
        const level = data.userData.level || 1;
        const avatarId = data.userData.avatar || null;
        
        // Connecter le joueur
        loginPlayer(username, level, avatarId);
        
        // Log de l'avatar reçu
        if (avatarId && typeof avatarId === 'number') {
            console.log('[AUTH] Avatar ID received:', avatarId);
        } else {
            console.log('[AUTH] No avatar ID, using text avatar');
        }
        updateNetworkStatus(true);
        
        // Save playerId for lobby actions
        if (data.userData && typeof data.userData.playerId === 'number') {
            window.currentPlayerId = data.userData.playerId;
            // Mettre à jour currentPlayer.playerId si il existe déjà
            if (currentPlayer) {
                currentPlayer.playerId = data.userData.playerId;
            }
        }
        
        // S'assurer que les boutons sont dans leur état initial
        joinSessionBtn.textContent = 'Session Beitreten';
        joinSessionBtn.classList.remove('danger');
        readyBtn.textContent = 'Bereit';
        readyBtn.classList.remove('danger');
        isReady = false;
        updatePlayerStatus('Angemeldet');
        
        showMessage('Angemeldet!', `Willkommen ${username}!`, 2000);
        
        // Nettoyer la demande en attente
        delete window.pendingLoginRequest;
    } else {
        // Login failed - show backend message inside login modal
        const message = (data && (data.message || data.error)) ? (data.message || data.error) : 'Anmeldung fehlgeschlagen!';
        const fb = document.getElementById('loginFeedback');
        if (fb) {
            fb.textContent = message;
            fb.style.display = 'block';
            fb.style.backgroundColor = 'rgba(231, 76, 60, 0.15)';
            fb.style.border = '1px solid #e74c3c';
            fb.style.color = '#e74c3c';
        } else {
            showMessage('', message, 3000, 'error');
        }
    }
}

function handleRegisterResponse(data) {
    console.log('[AUTH] Register response received:', data);
    
    if (data.success && data.userData) {
        // Registration réussie
        const username = data.userData.username;
        
        showMessage('Erfolg!', `Account für ${username} wurde erstellt!`, 3000, 'success');
        
        // Fermer le modal et ouvrir le login
        setTimeout(() => {
            hideRegister();
            showLogin();
        }, 1000);
        
        // Nettoyer la demande en attente
        delete window.pendingRegisterRequest;
    } else {
        // Registration failed - show backend message inside register modal
        const message = (data && (data.message || data.error)) ? (data.message || data.error) : 'Registrierung fehlgeschlagen!';
        const fb = document.getElementById('registerFeedback');
        if (fb) {
            fb.textContent = message;
            fb.style.display = 'block';
            fb.style.backgroundColor = 'rgba(231, 76, 60, 0.15)';
            fb.style.border = '1px solid #e74c3c';
            fb.style.color = '#e74c3c';
        } else {
            showMessage('', message, 3000, 'error');
        }
    }
}

// Initialisation MQTT
function initializeMqtt() {
    // Configurer les callbacks MQTT
    window.mqttService.onConnectionStatusChange((connected) => {
        updateNetworkStatus(connected);
        console.log('MQTT Status changed:', connected);
    });

    window.mqttService.onMessage((topic, message) => {
        console.log('MQTT message received:', topic, message);
        
        try {
            const data = JSON.parse(message);
            
            // Traitement des réponses d'authentification
            if (topic.includes('auth/login/response')) {
                handleLoginResponse(data);
            } else if (topic.includes('auth/register/response')) {
                handleRegisterResponse(data);
            } else if (topic.includes('game/timer')) {
                handleGameTimer(data);
            } else if (topic.includes('game/status')) {
                handleGameStatus(data);
            } else if (topic.includes('lobby/session/join/response')) {
                if (data.success && data.session) {
                    updatePlayerStatus('Wartend');
                    joinSessionBtn.textContent = 'Session verlassen';
                    joinSessionBtn.classList.add('danger');
                    showMessage('Session', 'Erfolgreich beigetreten', 1500, 'success');
                } else {
                    const msg = (data && (data.message || data.error)) ? (data.message || data.error) : 'Session beitreten fehlgeschlagen';
                    showMessage('Fehler', msg, 2500, 'error');
                }
            } else if (topic.includes('lobby/session/leave/response')) {
                if (data.success) {
                    showMessage('Session verlassen', 'Erfolgreich die Session verlassen', 1500, 'success');
                    // Le bouton est déjà remis à l'état initial dans le click handler
                } else {
                    const msg = (data && (data.message || data.error)) ? (data.message || data.error) : 'Session verlassen fehlgeschlagen';
                    showMessage('Fehler', msg, 2500, 'error');
                }
            } else if (topic.includes('lobby/session/ready/response')) {
                if (data.success && data.session) {
                    // nothing else for now
                } else {
                    const msg = (data && (data.message || data.error)) ? (data.message || data.error) : 'Ready fehlgeschlagen';
                    showMessage('Fehler', msg, 2500, 'error');
                }
            }
        } catch (error) {
            console.error('Error parsing MQTT message:', error);
        }
    });

    // Tenter la connexion MQTT
    window.mqttService.connect()
        .then(() => {
            console.log('MQTT connected successfully');
            showMessage('MQTT Verbunden', 'Verbindung zur THM hergestellt!', 2000);
        })
        .catch((error) => {
            console.error('MQTT connection error:', error);
            showMessage('MQTT Fehler', 'Verbindung zur THM fehlgeschlagen!', 3000);
        });
}

// Initialisation
updateGameStats();
initializeMqtt();
showMessage('Simon Arena', 'Klicke auf das Avatar um dich anzumelden!', 4000);

// ==================== AVATAR SELECTOR FUNCTIONS ====================

/**
 * Ouvrir le sélecteur d'avatar
 */
function openAvatarSelector() {
  if (!isLoggedIn || !currentPlayer) {
    showMessage('Fehler', 'Du musst angemeldet sein, um deinen Avatar zu ändern', 3000, 'error');
    return;
  }
  
  // Initialiser la grille d'avatars
  generateAvatarGrid();
  
  // Marquer l'avatar actuel comme sélectionné
  selectedAvatarId = currentAvatarId;
  markSelectedAvatar(selectedAvatarId);
  
  // Afficher le sélecteur
  document.getElementById('avatarSelector').style.display = 'flex';
  
  console.log('[AVATAR] Avatar selector opened');
}

/**
 * Fermer le sélecteur d'avatar
 */
function closeAvatarSelector() {
  document.getElementById('avatarSelector').style.display = 'none';
  selectedAvatarId = null;
  console.log('[AVATAR] Avatar selector closed');
}

/**
 * Générer la grille d'avatars
 */
function generateAvatarGrid() {
  const avatarGrid = document.getElementById('avatarGrid');
  avatarGrid.innerHTML = '';
  
  // Générer les 9 options d'avatar
  for (let i = 1; i <= 9; i++) {
    const avatarOption = document.createElement('div');
    avatarOption.className = 'avatar-option';
    avatarOption.dataset.avatarId = i;
    
    // Construire l'URL de l'avatar
    const hostname = window.location.hostname;
    const backendUrl = `http://${hostname}:8080`;
    const avatarImageUrl = `${backendUrl}/api/avatars/${i}`;
    
    avatarOption.innerHTML = `
      <img src="${avatarImageUrl}" alt="Avatar ${i}" onerror="this.style.border='2px solid red'; console.error('❌ Erreur image avatar ${i}:', this.src);">
      <div class="avatar-number">Avatar ${i}</div>
      <div class="selection-check">✓</div>
    `;
    
    avatarOption.addEventListener('click', () => selectAvatar(i));
    avatarGrid.appendChild(avatarOption);
  }
  
  console.log('[AVATAR] Avatar grid generated with 9 options');
}

/**
 * Sélectionner un avatar
 */
function selectAvatar(avatarId) {
  selectedAvatarId = avatarId;
  markSelectedAvatar(avatarId);
  console.log(`[AVATAR] Avatar ${avatarId} selected`);
}

/**
 * Marquer visuellement l'avatar sélectionné
 */
function markSelectedAvatar(avatarId) {
  // Retirer la sélection de tous les avatars
  document.querySelectorAll('.avatar-option').forEach(option => {
    option.classList.remove('selected');
    option.classList.remove('selected');
  });
  
  // Marquer l'avatar sélectionné
  if (avatarId) {
    const selectedOption = document.querySelector(`[data-avatar-id="${avatarId}"]`);
    if (selectedOption) {
      selectedOption.classList.add('selected');
    }
  }
}

/**
 * Sauvegarder l'avatar sélectionné
 */
async function saveSelectedAvatar() {
  if (!selectedAvatarId || !currentPlayer) {
    showMessage('Fehler', 'Kein Avatar ausgewählt', 3000, 'error');
    return;
  }
  
  try {
    // 1. Mettre à jour la base de données via l'API REST
    const hostname = window.location.hostname;
    const backendUrl = `http://${hostname}:8080`;
    const updateUrl = `${backendUrl}/api/player/avatar`;
    
    // Vérifier que nous avons un playerId
    if (!currentPlayer.playerId) {
      throw new Error('Player ID not available. Please reconnect.');
    }
    
    const requestBody = {
      playerId: currentPlayer.playerId,
      avatarId: selectedAvatarId
    };
    
    console.log('[AVATAR] Sending request to:', updateUrl);
    console.log('[AVATAR] Request body:', requestBody);
    console.log('[AVATAR] Current player:', currentPlayer);
    console.log('[AVATAR] Player ID from currentPlayer:', currentPlayer.playerId);
    
    const response = await fetch(updateUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody)
    });
    
    console.log('[AVATAR] Response status:', response.status);
    console.log('[AVATAR] Response headers:', response.headers);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('[AVATAR] Error response body:', errorText);
      throw new Error(`HTTP ${response.status}: ${response.statusText} - ${errorText}`);
    }
    
    const result = await response.json();
    console.log('[AVATAR] Database update response:', result);
    
    // 2. Envoyer la mise à jour via MQTT pour la synchronisation en temps réel
    const updateMessage = {
      type: 'avatar_update',
      playerId: currentPlayer.playerId,
      avatarId: selectedAvatarId
    };
    
    if (window.mqttService.getConnectionStatus()) {
      window.mqttService.publish('simon/player/update', JSON.stringify(updateMessage));
      console.log('[AVATAR] Avatar update sent via MQTT:', updateMessage);
    }
    
    // 3. Mettre à jour l'affichage local
    currentAvatarId = selectedAvatarId;
    currentPlayer.avatarId = selectedAvatarId; // Mettre à jour l'objet player local
    updateAvatarDisplay(currentAvatarId, currentPlayer.username);
    
    // 4. Fermer le sélecteur
    closeAvatarSelector();
    
    showMessage('Erfolg', 'Avatar erfolgreich in der Datenbank gespeichert!', 3000, 'success');
    
  } catch (error) {
    console.error('[AVATAR] Error updating avatar:', error);
    showMessage('Fehler', 'Fehler beim Aktualisieren des Avatars in der Datenbank', 3000, 'error');
  }
}