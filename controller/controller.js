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
let isInSession = false; // Nouvelle variable pour tracker l'état de session
let sessionId = null; // ID de la session actuelle
let pendingRequests = new Map(); // Pour tracker les requêtes en cours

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
  
  // Charger les avatars disponibles
  loadAvailableAvatars().then(success => {
    if (success) {
      console.log('[AVATAR] Avatars chargés avec succès depuis l\'API');
    } else {
      console.log('[AVATAR] Utilisation des avatars statiques');
    }
  });
  
  // Mettre à jour aussi le panneau de contrôle
  document.getElementById('playerName').textContent = currentPlayer.name;
  document.getElementById('playerStatus').textContent = 'Angemeldet';
  document.getElementById('playerStatus').className = 'player-status angemeldet';
  
  // S'assurer que l'état des boutons est correctement mis à jour
  updateButtonStates();
  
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
    console.log('[AUTH] Logging out player:', currentPlayer?.name);
    
    // Nettoyer les états de session
    if (isInSession) {
        console.log('[LOBBY] Player was in session, cleaning up...');
        // Nettoyer les requêtes en cours
        cleanupPendingRequests();
        
        // Remettre à zéro les états de session
        isInSession = false;
        isReady = false;
        sessionId = null;
    }
    
    // Nettoyer les états de jeu
    gameState = 'waiting';
    currentRound = 1;
    gameScore = 0;
    gameTime = 0;
    moveCount = 1;
    
    // Nettoyer les états d'authentification
    isLoggedIn = false;
    currentPlayer = null;
    selectedAvatarId = null;
    currentAvatarId = null;
    
    // Nettoyer l'interface
    hideLogin();
    hideRegister();
    updateAvatarDisplay(null, null);
    updateButtonStates();
    updatePlayerStatus('Nicht angemeldet');
    
    // Nettoyer les champs de saisie
    usernameInput.value = '';
    passwordInput.value = '';
    registerUsernameInput.value = '';
    registerPasswordInput.value = '';
    registerPasswordConfirmInput.value = '';
    
    // Nettoyer les variables globales
    window.currentPlayerId = null;
    window.pendingLoginRequest = null;
    window.pendingRegisterRequest = null;
    
    console.log('[AUTH] Player logged out successfully');
    showMessage('Abgemeldet', 'Du wurdest erfolgreich abgemeldet', 2000, 'success');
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

// Fonction pour mettre à jour l'état des boutons de manière cohérente
function updateButtonStates() {
    console.log('[DEBUG] updateButtonStates() called - isLoggedIn:', isLoggedIn, 'isInSession:', isInSession, 'sessionId:', sessionId);
    console.log('[DEBUG] Current button text before update:', joinSessionBtn.textContent);
    console.log('[DEBUG] Current button classes before update:', joinSessionBtn.className);
    
    if (!isLoggedIn) {
        // Utilisateur non connecté
        console.log('[DEBUG] User not logged in, disabling buttons');
        joinSessionBtn.textContent = 'Session Beitreten';
        joinSessionBtn.classList.remove('danger');
        joinSessionBtn.disabled = true;
        readyBtn.textContent = 'Bereit';
        readyBtn.classList.remove('danger');
        readyBtn.disabled = true;
        updatePlayerStatus('Nicht angemeldet');
        return;
    }
    
    // Utilisateur connecté
    console.log('[DEBUG] User is logged in, enabling buttons');
    joinSessionBtn.disabled = false;
    readyBtn.disabled = false;
    
    if (isInSession) {
        // Utilisateur dans une session
        console.log('[DEBUG] User is in session, transforming button to "Session Verlassen"');
        joinSessionBtn.textContent = 'Session Verlassen';
        joinSessionBtn.classList.add('danger');
        joinSessionBtn.title = `In Session ${sessionId || 'Unbekannt'}`;
        readyBtn.disabled = false;
        
        if (isReady) {
            readyBtn.textContent = 'Nicht Bereit';
            readyBtn.classList.add('danger');
            readyBtn.title = 'Klicken um nicht bereit zu sein';
            updatePlayerStatus('Bereit');
        } else {
            readyBtn.textContent = 'Bereit';
            readyBtn.classList.remove('danger');
            readyBtn.title = 'Klicken um bereit zu sein';
            updatePlayerStatus('Wartend');
        }
    } else {
        // Utilisateur pas dans une session
        console.log('[DEBUG] User not in session, button stays "Session Beitreten"');
        joinSessionBtn.textContent = 'Session Beitreten';
        joinSessionBtn.classList.remove('danger');
        joinSessionBtn.title = 'Klicken um einer Session beizutreten';
        readyBtn.textContent = 'Bereit';
        readyBtn.classList.remove('danger');
        readyBtn.disabled = true;
        readyBtn.title = 'Muss zuerst einer Session beitreten';
        isReady = false;
        updatePlayerStatus('Angemeldet');
    }
    
    console.log('[DEBUG] Button text after update:', joinSessionBtn.textContent);
    console.log('[DEBUG] Button classes after update:', joinSessionBtn.className);
    console.log('[DEBUG] Button disabled state:', joinSessionBtn.disabled);
    
    // Mettre à jour l'affichage des informations de session
    updateSessionInfo();
}

/**
 * Met à jour l'affichage des informations de session
 */
function updateSessionInfo() {
    const sessionInfo = document.getElementById('sessionInfo');
    if (sessionInfo) {
        if (isInSession && sessionId) {
            sessionInfo.textContent = `Session: ${sessionId}`;
            sessionInfo.style.display = 'block';
        } else {
            sessionInfo.style.display = 'none';
        }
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
joinSessionBtn.addEventListener('click', async () => {
  console.log('[DEBUG] joinSessionBtn clicked');
  console.log('[DEBUG] Current state - isLoggedIn:', isLoggedIn, 'isInSession:', isInSession);
  
  if (!isLoggedIn) {
    console.log('[DEBUG] User not logged in, showing message');
    showMessage('Nicht angemeldet', 'Bitte melde dich zuerst an!', 2000, 'info');
    return;
  }
  
  // Vérifier si le joueur est déjà dans une session
  if (isInSession) {
    console.log('[DEBUG] User is in session, calling handleLeaveSession');
    // Déconnexion de session
    await handleLeaveSession();
  } else {
    console.log('[DEBUG] User is not in session, calling handleJoinSession');
    // Connexion à une session
    await handleJoinSession();
  }
});

/**
 * Gère la demande de rejoindre une session
 */
async function handleJoinSession() {
  console.log('[DEBUG] handleJoinSession() called');
  console.log('[DEBUG] Current state - isLoggedIn:', isLoggedIn, 'isInSession:', isInSession, 'currentPlayer:', currentPlayer);
  
  try {
    showMessage('Session beitreten', 'Suche nach verfügbaren Sessions...', 2000, 'info');
    updatePlayerStatus('Suche Session');
    
    if (!window.mqttService.getConnectionStatus()) {
      console.log('[DEBUG] MQTT not connected');
      showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000, 'error');
      return;
    }
    
    console.log('[DEBUG] MQTT is connected, proceeding with join request');
    
    // Mettre à jour l'état local immédiatement pour une meilleure UX
    isInSession = true;
    sessionId = 'pending'; // Temporaire jusqu'à la réponse du serveur
    
    // Mettre à jour l'interface immédiatement
    console.log('[DEBUG] Updated local state - isInSession:', isInSession, 'sessionId:', sessionId);
    updateButtonStates();
    updatePlayerStatus('Suche Session');
    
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
    console.log('[DEBUG] Publishing to topic: LOBBY_SESSION_JOIN');
    
    // Stocker la requête en cours
    pendingRequests.set(requestId, {
      type: 'join',
      timestamp: Date.now(),
      payload: joinPayload
    });
    
    // Publier la demande MQTT
    const publishResult = window.mqttService.publish('LOBBY_SESSION_JOIN', joinPayload);
    console.log('[DEBUG] MQTT publish result:', publishResult);
    console.log('[DEBUG] MQTT join request published, waiting for response...');
    
    // Pas de timeout - laisser la requête en attente jusqu'à la réponse
    
  } catch (error) {
    console.error('[LOBBY] Error joining session:', error);
    showMessage('Fehler', 'Fehler beim Beitreten der Session: ' + error.message, 3000, 'error');
    updatePlayerStatus('Angemeldet');
    
    // Remettre l'état local en cas d'erreur
    isInSession = false;
    sessionId = null;
    updateButtonStates();
  }
}

/**
 * Gère la demande de quitter une session
 */
async function handleLeaveSession() {
  try {
    console.log('[DEBUG] handleLeaveSession() called');
    console.log('[DEBUG] Current state before leaving - isInSession:', isInSession, 'sessionId:', sessionId);
    
    showMessage('Session verlassen', 'Verlasse die Session...', 2000, 'info');
    updatePlayerStatus('Session verlassen');
    
    if (!window.mqttService.getConnectionStatus()) {
      showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000, 'error');
      return;
    }
    
    // Mettre à jour l'état local immédiatement pour une meilleure UX
    isInSession = false;
    isReady = false;
    sessionId = null;
    
    // Mettre à jour l'interface immédiatement
    console.log('[DEBUG] Updated local state - isInSession:', isInSession, 'sessionId:', sessionId);
    updateButtonStates();
    updatePlayerStatus('Angemeldet');
    
    const requestId = 'leave_' + Date.now();
    const leavePayload = {
      requestId,
      controllerId: window.controllerId,
      playerId: window.currentPlayerId || null,
      username: currentPlayer.name,
      timestamp: new Date().toISOString()
    };
    
    console.log('[LOBBY] Publishing MQTT leave request:', leavePayload);
    
    // Stocker la requête en cours
    pendingRequests.set(requestId, {
      type: 'leave',
      timestamp: Date.now(),
      payload: leavePayload
    });
    
    // Publier la demande MQTT
    const publishResult = window.mqttService.publish('LOBBY_SESSION_LEAVE', leavePayload);
    console.log('[DEBUG] MQTT publish result:', publishResult);
    
    // Pas de timeout - laisser la requête en attente jusqu'à la réponse
    
  } catch (error) {
    console.error('[LOBBY] Error leaving session:', error);
    showMessage('Fehler', 'Fehler beim Verlassen der Session: ' + error.message, 3000, 'error');
    updatePlayerStatus('In Session');
  }
}

readyBtn.addEventListener('click', async () => {
  if (!isLoggedIn) {
    showMessage('Nicht angemeldet', 'Bitte melde dich zuerst an!', 2000, 'info');
    return;
  }
  
  // Vérifier si le joueur est dans une session
  if (!isInSession) {
    showMessage('Keine Session', 'Tritt zuerst einer Session bei!', 2000, 'info');
    return;
  }
  
  try {
    // Mettre à jour l'état local immédiatement pour une meilleure UX
    isReady = !isReady;
    updateButtonStates();
    
    // Publier l'état "prêt" via MQTT vers lobby
    if (window.mqttService.getConnectionStatus()) {
      const requestId = 'ready_' + Date.now();
      const readyData = {
        requestId,
        controllerId: window.controllerId,
        playerId: window.currentPlayerId || null,
        isReady: isReady,
        timestamp: new Date().toISOString()
      };
      
      // Stocker la requête en cours
      pendingRequests.set(requestId, {
        type: 'ready',
        timestamp: Date.now(),
        payload: readyData
      });
      
      console.log('[LOBBY] Publishing ready status:', readyData);
      window.mqttService.publish('LOBBY_SESSION_READY', readyData);
      
      // Pas de timeout - laisser la requête en attente jusqu'à la réponse
      
      if (isReady) {
        showMessage('Bereit!', 'Warten auf andere Spieler...', 1500);
      } else {
        showMessage('Nicht bereit', 'Klicke bereit wenn du spielen willst', 1500);
      }
    } else {
      showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000, 'error');
      // Remettre l'état ready à sa valeur précédente en cas d'erreur MQTT
      isReady = !isReady;
      updateButtonStates();
    }
  } catch (error) {
    console.error('[LOBBY] Error updating ready status:', error);
    showMessage('Fehler', 'Fehler beim Aktualisieren des Ready-Status: ' + error.message, 3000, 'error');
    // Remettre l'état ready à sa valeur précédente en cas d'erreur
    isReady = !isReady;
    updateButtonStates();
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
            if (isLoggedIn && isInSession) {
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
            
            if (isLoggedIn && isInSession) {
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
                
                if (isLoggedIn && isInSession) {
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
                
                if (isLoggedIn && isInSession) {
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
        isInSession = false;
        isReady = false;
        updateButtonStates();
        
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
                console.log('[DEBUG] Received lobby/session/join/response:', data);
                console.log('[DEBUG] Current state before processing - isInSession:', isInSession, 'sessionId:', sessionId);
                
                if (data.success && data.session) {
                    // Nettoyer la requête en cours
                    const requestId = data.requestId;
                    if (requestId && pendingRequests.has(requestId)) {
                        pendingRequests.delete(requestId);
                    }
                    
                    // Mettre à jour l'état de session avec les vraies données du serveur
                    isInSession = true;
                    sessionId = data.session.sessionId || null;
                    
                    console.log('[DEBUG] Updated session state - isInSession:', isInSession, 'sessionId:', sessionId);
                    
                    // Vérifier si c'est une restauration d'état
                    if (data.restored) {
                        console.log('[LOBBY] Session state restored successfully');
                        showMessage('Wiederherstellung', 'Session-Status erfolgreich wiederhergestellt!', 2000, 'success');
                    } else {
                        console.log('[LOBBY] Successfully joined session:', data.session);
                        showMessage('Session', 'Erfolgreich beigetreten', 1500, 'success');
                    }
                    
                    // Mettre à jour l'interface
                    console.log('[DEBUG] Calling updateButtonStates()...');
                    updateButtonStates();
                    updatePlayerStatus('In Session');
                    console.log('[DEBUG] Interface updated');
                    
                } else {
                    // Nettoyer la requête en cours
                    const requestId = data.requestId;
                    if (requestId && pendingRequests.has(requestId)) {
                        pendingRequests.delete(requestId);
                    }
                    
                    // Remettre l'état local en cas d'échec
                    isInSession = false;
                    sessionId = null;
                    updateButtonStates();
                    
                    const msg = (data && (data.message || data.error)) ? (data.message || data.error) : 'Session beitreten fehlgeschlagen';
                    showMessage('Fehler', msg, 2500, 'error');
                    updatePlayerStatus('Angemeldet');
                    
                    console.error('[LOBBY] Failed to join session:', data);
                }
            } else if (topic.includes('lobby/session/leave/response')) {
                if (data.success) {
                    // Nettoyer la requête en cours
                    const requestId = data.requestId;
                    if (requestId && pendingRequests.has(requestId)) {
                        pendingRequests.delete(requestId);
                    }
                    
                    // Confirmation que l'état leave a été reçu par le lobby
                    console.log('[LOBBY] Leave status confirmed by lobby');
                    // L'état local a déjà été mis à jour, pas besoin de le changer
                    
                } else {
                    // Nettoyer la requête en cours
                    const requestId = data.requestId;
                    if (requestId && pendingRequests.has(requestId)) {
                        pendingRequests.delete(requestId);
                    }
                    
                    // Remettre l'état local en cas d'échec
                    isInSession = true;
                    sessionId = data.sessionId || 'unknown'; // Remettre l'ancien sessionId si disponible
                    updateButtonStates();
                    updatePlayerStatus('In Session');
                    
                    const msg = (data && (data.message || data.error)) ? (data.message || data.error) : 'Session verlassen fehlgeschlagen';
                    showMessage('Fehler', msg, 2500, 'error');
                    
                }
            } else if (topic.includes('lobby/session/ready/response')) {
                // Nettoyer la requête en cours
                const requestId = data.requestId;
                if (requestId && pendingRequests.has(requestId)) {
                    pendingRequests.delete(requestId);
                }
                
                if (data.success) {
                    console.log('[LOBBY] Ready status confirmed by lobby');
                    // L'état local a déjà été mis à jour
                } else {
                    console.error('[LOBBY] Ready status failed:', data);
                    // Remettre l'état local en cas d'échec
                    isReady = false;
                    updateButtonStates();
                }
            } else if (topic.includes('avatar/list/response')) {
                console.log('[AVATAR] Received avatar list response:', data);
                
                // Traiter la réponse de la liste d'avatars
                if (data.success && data.avatars) {
                    // Stocker les avatars disponibles
                    window.availableAvatars = data.avatars;
                    console.log('[AVATAR] Avatars stockés via MQTT:', window.availableAvatars);
                    
                    // Mettre à jour la grille d'avatars si elle est ouverte
                    if (document.getElementById('avatarSelector').style.display === 'flex') {
                        generateAvatarGrid();
                    }
                    
                    // Résoudre la requête en attente
                    const requestId = data.requestId;
                    if (requestId && pendingRequests.has(requestId)) {
                        const request = pendingRequests.get(requestId);
                        if (request && request.type === 'avatar_list') {
                            request.resolve(true);
                        }
                    }
                } else {
                    console.warn('[AVATAR] Avatar list response failed:', data);
                    // Utiliser le fallback
                    generateStaticAvatars();
                    
                    // Résoudre la requête en attente
                    const requestId = data.requestId;
                    if (requestId && pendingRequests.has(requestId)) {
                        const request = pendingRequests.get(requestId);
                        if (request && request.type === 'avatar_list') {
                            request.resolve(false);
                        }
                    }
                }
            } else if (topic.includes('avatar/update/response')) {
                console.log('[AVATAR] Received avatar update response:', data);
                
                // Traiter la réponse de mise à jour d'avatar
                if (data.success) {
                    console.log('[AVATAR] Avatar update confirmed via MQTT');
                    showMessage('Erfolg', 'Avatar erfolgreich aktualisiert!', 2000, 'success');
                } else {
                    console.error('[AVATAR] Avatar update failed via MQTT:', data);
                    showMessage('Fehler', 'Avatar-Update fehlgeschlagen', 3000, 'error');
                }
                
                // Nettoyer la requête en attente
                const requestId = data.requestId;
                if (requestId && pendingRequests.has(requestId)) {
                    pendingRequests.delete(requestId);
                }
            } else {
                console.log('[MQTT] Unhandled topic:', topic);
            }
        } catch (error) {
            console.error('[MQTT] Error parsing message:', error);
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

/**
 * Gère la reconnexion MQTT et restaure l'état de session si nécessaire
 */
function handleMqttReconnection() {
    console.log('[MQTT] Handling reconnection...');
    
    // Si le joueur était dans une session, essayer de restaurer l'état
    if (isInSession && isLoggedIn && currentPlayer) {
        console.log('[LOBBY] Player was in session, attempting to restore state...');
        
        // Attendre un peu que la connexion soit stable
        setTimeout(() => {
            if (window.mqttService.getConnectionStatus()) {
                // Vérifier l'état de la session
                const requestId = 'restore_' + Date.now();
                const restorePayload = {
                    requestId,
                    controllerId: window.controllerId,
                    playerId: window.currentPlayerId || null,
                    username: currentPlayer.name,
                    action: 'restore_state',
                    timestamp: new Date().toISOString()
                };
                
                console.log('[LOBBY] Publishing restore state request:', restorePayload);
                window.mqttService.publish('LOBBY_SESSION_JOIN', restorePayload);
                
                showMessage('Wiederherstellung', 'Versuche Session-Status wiederherzustellen...', 3000, 'info');
            }
        }, 2000);
    }
}

// Écouter les changements de statut de connexion MQTT
window.mqttService.onConnectionStatusChange((connected) => {
    if (connected) {
        console.log('[MQTT] Connection restored');
        handleMqttReconnection();
    } else {
        console.log('[MQTT] Connection lost');
        // Optionnel : afficher un message d'erreur
        if (isInSession) {
            showMessage('Verbindung verloren', 'MQTT-Verbindung verloren. Versuche Wiederherstellung...', 3000, 'warning');
        }
    }
});

// Initialisation
updateGameStats();
initializeMqtt();
updateButtonStates(); // Initialiser l'état des boutons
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
  
  // Utiliser les avatars chargés ou générés
  const avatars = window.availableAvatars || [];
  
  if (avatars.length === 0) {
    // Si pas d'avatars, en générer des statiques
    generateStaticAvatars();
  }
  
  // Générer les options d'avatar
  avatars.forEach(avatar => {
    const avatarOption = document.createElement('div');
    avatarOption.className = 'avatar-option';
    avatarOption.dataset.avatarId = avatar.id;
    
    let avatarContent = '';
    
    if (avatar.emoji) {
      // Avatar statique avec emoji et couleur
      avatarContent = `
        <div class="static-avatar" style="background-color: ${avatar.color}; width: 60px; height: 60px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 30px;">
          ${avatar.emoji}
        </div>
      `;
    } else {
      // Avatar depuis l'API backend
      const hostname = window.location.hostname;
      const backendUrl = `http://${hostname}:8080`;
      const avatarImageUrl = `${backendUrl}/api/avatars/${avatar.id}`;
      
      avatarContent = `
        <img src="${avatarImageUrl}" alt="Avatar ${avatar.id}" onerror="this.style.border='2px solid red'; console.error('❌ Erreur image avatar ${avatar.id}:', this.src);">
      `;
    }
    
    avatarOption.innerHTML = `
      ${avatarContent}
      <div class="avatar-number">${avatar.name || `Avatar ${avatar.id}`}</div>
      <div class="selection-check">✓</div>
    `;
    
    avatarOption.addEventListener('click', () => selectAvatar(avatar.id));
    avatarGrid.appendChild(avatarOption);
  });
  
  console.log('[AVATAR] Avatar grid generated with', avatars.length, 'options');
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
 * Sauvegarder l'avatar sélectionné via MQTT
 */
async function saveSelectedAvatar() {
  if (!selectedAvatarId || !currentPlayer) {
    showMessage('Fehler', 'Kein Avatar ausgewählt', 3000, 'error');
    return;
  }
  
  try {
    console.log('[AVATAR] Sauvegarde de l\'avatar via MQTT...');
    
    // Vérifier que MQTT est connecté
    if (!window.mqttService || !window.mqttService.getConnectionStatus()) {
      throw new Error('MQTT non connecté');
    }
    
    // Vérifier que nous avons un playerId
    if (!currentPlayer.playerId) {
      throw new Error('Player ID not available. Please reconnect.');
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
    
    console.log('[AVATAR] Envoi de la requête MQTT:', avatarUpdateRequest);
    
    // Publier la requête sur le topic MQTT
    const success = window.mqttService.publish('AVATAR_TOPICS.UPDATE_REQUEST', avatarUpdateRequest);
    
    if (!success) {
      throw new Error('Échec de l\'envoi de la requête MQTT');
    }
    
    // Stocker la requête en attente
    pendingRequests.set(requestId, {
      type: 'avatar_update',
      timestamp: Date.now()
    });
    
    // Attendre la réponse MQTT avec un timeout
    const responseReceived = await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        console.warn('[AVATAR] Timeout MQTT pour la mise à jour');
        resolve(false);
      }, 5000); // 5 secondes de timeout
      
      // Vérifier périodiquement si la réponse est reçue
      const checkInterval = setInterval(() => {
        if (!pendingRequests.has(requestId)) {
          clearInterval(checkInterval);
          clearTimeout(timeout);
          resolve(true);
        }
      }, 100);
    });
    
    if (responseReceived) {
      // La réponse MQTT a été reçue et traitée
      console.log('[AVATAR] Avatar update confirmed via MQTT');
      
      // Mettre à jour l'affichage local
      currentAvatarId = selectedAvatarId;
      currentPlayer.avatarId = selectedAvatarId;
      updateAvatarDisplay(currentAvatarId, currentPlayer.username);
      
      // Fermer le sélecteur
      closeAvatarSelector();
      
      showMessage('Erfolg', 'Avatar erfolgreich aktualisiert!', 3000, 'success');
    } else {
      // Timeout - utiliser le fallback HTTP
      console.log('[AVATAR] Timeout MQTT, utilisation du fallback HTTP...');
      await saveSelectedAvatarHttp();
    }
    
  } catch (error) {
    console.error('[AVATAR] Error updating avatar via MQTT:', error);
    
    // Fallback vers HTTP
    try {
      console.log('[AVATAR] Tentative de fallback HTTP...');
      await saveSelectedAvatarHttp();
    } catch (httpError) {
      console.error('[AVATAR] HTTP fallback also failed:', httpError);
      showMessage('Fehler', 'Avatar-Update fehlgeschlagen (MQTT + HTTP)', 3000, 'error');
    }
  }
}

/**
 * Fallback HTTP pour la sauvegarde d'avatar
 */
async function saveSelectedAvatarHttp() {
  console.log('[AVATAR] Fallback HTTP pour la sauvegarde...');
  
  const hostname = window.location.hostname;
  const backendUrl = `http://${hostname}:8080`;
  const updateUrl = `${backendUrl}/api/player/avatar`;
  
  const requestBody = {
    playerId: currentPlayer.playerId,
    avatarId: selectedAvatarId
  };
  
  const response = await fetch(updateUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody)
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`HTTP ${response.status}: ${response.statusText} - ${errorText}`);
  }
  
  const result = await response.json();
  console.log('[AVATAR] HTTP fallback successful:', result);
  
  // Mettre à jour l'affichage local
  currentAvatarId = selectedAvatarId;
  currentPlayer.avatarId = selectedAvatarId;
  updateAvatarDisplay(currentAvatarId, currentPlayer.username);
  
  // Fermer le sélecteur
  closeAvatarSelector();
  
  showMessage('Erfolg', 'Avatar via HTTP aktualisiert!', 3000, 'success');
}

/**
 * Charger les avatars disponibles via MQTT
 * Avec fallback vers des avatars statiques si MQTT n'est pas accessible
 */
async function loadAvailableAvatars() {
  try {
    console.log('[AVATAR] Chargement des avatars via MQTT...');
    
    // Vérifier que MQTT est connecté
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
    
    console.log('[AVATAR] Envoi de la requête MQTT:', avatarRequest);
    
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
      }, 5000); // 5 secondes de timeout
      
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
    console.log('[AVATAR] Utilisation du fallback vers des avatars statiques');
    
    // Fallback: utiliser des avatars statiques
    generateStaticAvatars();
    return false;
  }
}

/**
 * Générer des avatars statiques en cas d'échec de l'API
 */
function generateStaticAvatars() {
  console.log('[AVATAR] Génération d\'avatars statiques...');
  
  // Créer des avatars avec des couleurs et des emojis
  window.availableAvatars = [
    { id: 1, name: 'Avatar 1', color: '#FF6B6B', emoji: '😀' },
    { id: 2, name: 'Avatar 2', color: '#4ECDC4', emoji: '😎' },
    { id: 3, name: 'Avatar 3', color: '#45B7D1', emoji: '🤖' },
    { id: 4, name: 'Avatar 4', color: '#96CEB4', emoji: '🎮' },
    { id: 5, name: 'Avatar 5', color: '#FFEAA7', emoji: '⭐' },
    { id: 6, name: 'Avatar 6', color: '#DDA0DD', emoji: '🚀' },
    { id: 7, name: 'Avatar 7', color: '#98D8C8', emoji: '🎯' },
    { id: 8, name: 'Avatar 8', color: '#F7DC6F', emoji: '🌟' },
    { id: 9, name: 'Avatar 9', color: '#BB8FCE', emoji: '💎' }
  ];
  
  console.log('[AVATAR] Avatars statiques générés:', window.availableAvatars);
}

/**
 * Nettoie toutes les requêtes en cours
 */
function cleanupPendingRequests() {
    pendingRequests.clear();
    console.log('[LOBBY] All pending requests cleaned up');
}

/**
 * Nettoie les requêtes expirées (plus de 30 secondes)
 */
function cleanupExpiredRequests() {
    const now = Date.now();
    const expiredRequests = [];
    
    pendingRequests.forEach((request, requestId) => {
        if (now - request.timestamp > 30000) { // 30 secondes
            expiredRequests.push(requestId);
        }
    });
    
    expiredRequests.forEach(requestId => {
        pendingRequests.delete(requestId);
        console.log(`[LOBBY] Expired request cleaned up: ${requestId}`);
    });
    
    if (expiredRequests.length > 0) {
        console.log(`[LOBBY] Cleaned up ${expiredRequests.length} expired requests`);
    }
}

/**
 * Vérifie l'état des requêtes en cours
 */
function checkPendingRequestsStatus() {
    if (pendingRequests.size > 0) {
        console.log(`[LOBBY] ${pendingRequests.size} pending requests:`, Array.from(pendingRequests.keys()));
        
        pendingRequests.forEach((request, requestId) => {
            const age = Date.now() - request.timestamp;
            console.log(`[LOBBY] Request ${requestId} (${request.type}): ${age}ms old`);
        });
    }
}

// Nettoyer les requêtes expirées toutes les 30 secondes
setInterval(cleanupExpiredRequests, 30000);

// Vérifier l'état des requêtes toutes les 10 secondes (en mode debug)
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    setInterval(checkPendingRequestsStatus, 10000);
}

// ========================================
// FONCTIONS DE DEBUG (MODE DÉVELOPPEMENT)
// ========================================

// Exposer les fonctions de debug en mode développement
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    window.debugController = {
        // État actuel
        getState: () => ({
            isLoggedIn,
            isInSession,
            isReady,
            sessionId,
            currentPlayer,
            pendingRequests: Array.from(pendingRequests.entries())
        }),
        
        // Actions de test
        simulateJoinSession: () => {
            if (isLoggedIn && !isInSession) {
                handleJoinSession();
            } else {
                console.log('[DEBUG] Cannot simulate join: loggedIn=', isLoggedIn, 'inSession=', isInSession);
            }
        },
        
        simulateLeaveSession: () => {
            if (isInSession) {
                handleLeaveSession();
            } else {
                console.log('[DEBUG] Cannot simulate leave: not in session');
            }
        },
        
        simulateReadyToggle: () => {
            if (isInSession) {
                readyBtn.click();
            } else {
                console.log('[DEBUG] Cannot simulate ready: not in session');
            }
        },
        
        // Nettoyage
        cleanup: () => {
            cleanupPendingRequests();
            console.log('[DEBUG] Controller cleaned up');
        },
        
        // Logs
        logState: () => {
            console.log('[DEBUG] Controller state:', window.debugController.getState());
        }
    };
    
    console.log('🛠️ Mode développement activé. Utilisez window.debugController pour les tests.');
    
    // Log de l'état toutes les 30 secondes en mode debug
    setInterval(() => {
        if (window.debugController) {
            window.debugController.logState();
        }
    }, 30000);
}