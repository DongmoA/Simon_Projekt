// Variables globales
let gameState = 'waiting';
let currentRound = 0;  // ✅ Commence à 0, sera mis à 1 à la première séquence
let gameScore = 0;
let gameTime = 0;
let moveCount = 0;     // ✅ Commence à 0, sera incrémenté à chaque clic
let isReady = false;
let isLoggedIn = false;
let currentPlayer = null;
let selectedAvatarId = null; // Pour le sélecteur d'avatar
let currentAvatarId = null; // Pour l'avatar actuellement affiché
let isInSession = false; // Nouvelle variable pour tracker l'état de session
let sessionId = null; // ID de la session actuelle
let pendingRequests = new Map(); // Pour tracker les requêtes en cours

// ========== SYSTÈME DE SCORE AVANCÉ (90% SÉQUENCES + 10% VITESSE) ==========
let sequenceScore = 0;        // Score basé sur les bonnes séquences (90%)
let speedScore = 0;           // Score basé sur la vitesse (10%)
let totalSequences = 0;       // Nombre total de séquences reçues
let correctSequences = 0;     // Nombre de séquences correctement complétées
let totalInputTime = 0;       // Temps total passé en phase d'input
let inputStartTime = null;    // Début de la phase d'input actuelle
let lastInputTime = 0;        // Temps du dernier input pour calculer la vitesse
let fastestInputTime = Infinity; // Temps d'input le plus rapide
let slowestInputTime = 0;     // Temps d'input le plus lent
let averageInputTime = 0;     // Temps d'input moyen

// ========== VARIABLES POUR LES SÉQUENCES SIMON ==========
let currentGameSequence = []; // Séquence actuelle reçue du backend
let playerSequenceIndex = 0;  // Position du joueur dans la séquence
let isSequenceDisplaying = false; // Indique si une séquence est en cours d'affichage
let isInputPhase = false;     // Indique si c'est la phase de saisie du joueur
let sequenceDisplaySpeed = 1000; // Vitesse d'affichage des séquences (ms)

// ========== GESTION DES TIMEOUTS ==========
let inputTimeoutId = null;    // ID du timeout pour la saisie
let inputTimeoutDuration = 11000; // 11 secondes (1 seconde avant le backend)
let inputPhaseStartTime = null;    // Temps de début de la phase de saisie

// ========== CONFIGURATION AUDIO SIMON ==========
const SIMON_AUDIO_CONFIG = {
    // Fréquences audio pour chaque couleur (en Hz)
    frequencies: {
        red: 220,    // La grave
        green: 277,  // Do# 
        blue: 330,   // Mi
        yellow: 415  // Sol#
    },
    // Durée des sons (en ms)
    toneDuration: 400,
    // Volume (0.0 à 1.0)
    volume: 0.3
};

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

// ========== SYSTÈME AUDIO SIMON ==========

/**
 * Joue un son pour une couleur donnée
 * @param {string} color - La couleur ('red', 'green', 'blue', 'yellow')
 * @param {number} duration - Durée du son en ms (optionnel)
 */
function playColorSound(color, duration = null) {
    try {
        const frequency = SIMON_AUDIO_CONFIG.frequencies[color];
        if (!frequency) {
            console.warn(`[AUDIO] Fréquence inconnue pour la couleur: ${color}`);
            return;
        }
        
        const actualDuration = duration || SIMON_AUDIO_CONFIG.toneDuration;
        
        // Créer le contexte audio
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // Créer l'oscillateur (générateur de son)
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        // Configurer l'oscillateur
        oscillator.type = 'sine'; // Onde sinusoïdale pour un son doux
        oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
        
        // Configurer le volume avec fade in/out pour éviter les clics
        gainNode.gain.setValueAtTime(0, audioContext.currentTime);
        gainNode.gain.linearRampToValueAtTime(SIMON_AUDIO_CONFIG.volume, audioContext.currentTime + 0.01);
        gainNode.gain.linearRampToValueAtTime(SIMON_AUDIO_CONFIG.volume, audioContext.currentTime + actualDuration / 1000 - 0.01);
        gainNode.gain.linearRampToValueAtTime(0, audioContext.currentTime + actualDuration / 1000);
        
        // Connecter les nœuds audio
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        // Jouer le son
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + actualDuration / 1000);
        
        // Nettoyer le contexte audio après utilisation
        setTimeout(() => {
            audioContext.close();
        }, actualDuration + 100);
        
        console.log(`[AUDIO] Son joué pour ${color} (${frequency}Hz, ${actualDuration}ms)`);
        
    } catch (error) {
        console.error('[AUDIO] Erreur lors de la lecture du son:', error);
    }
}

/**
 * Joue un son et anime visuellement une couleur
 * @param {string} color - La couleur à jouer
 * @param {number} duration - Durée de l'animation/son (optionnel)
 */
function playColorWithAnimation(color, duration = null) {
    // Animation visuelle
    animateQuarter(color);
    
    // Son audio
    playColorSound(color, duration);
    
    console.log(`[SIMON] Couleur jouée: ${color}`);
}

// ========== GESTION DES SÉQUENCES SIMON ==========

/**
 * Affiche une séquence Simon avec effets visuels et sons
 * @param {Array} sequence - Tableau des couleurs ['red', 'green', 'blue', 'yellow']
 * @param {number} speed - Vitesse d'affichage en ms (optionnel)
 */
async function displaySimonSequence(sequence, speed = null) {
    if (!Array.isArray(sequence) || sequence.length === 0) {
        console.warn('[SIMON] Séquence invalide ou vide:', sequence);
        return;
    }
    
    const displaySpeed = speed || sequenceDisplaySpeed;
    isSequenceDisplaying = true;
    isInputPhase = false;
    
    console.log(`[SIMON] Affichage de la séquence:`, sequence);
    
    // Message pour tous les joueurs actifs
    showMessage('👀 Merke dir die Sequenz!', `Runde ${currentRound} - ${sequence.length} Farben`, displaySpeed * sequence.length + 1000, 'info');
    
    // Désactiver les clics pendant l'affichage (sauf pour l'audio)
    setQuartersInteractive(false);
    
    try {
        // Petite pause avant de commencer
        await sleep(500);
        
        // Afficher chaque couleur de la séquence
        for (let i = 0; i < sequence.length; i++) {
            const color = sequence[i];
            
            console.log(`[SIMON] Affichage couleur ${i + 1}/${sequence.length}: ${color}`);
            
            // Jouer la couleur (son + animation)
            playColorWithAnimation(color, displaySpeed * 0.6); // Son un peu plus court que l'intervalle
            
            // Attendre avant la couleur suivante
            await sleep(displaySpeed);
        }
        
        // Pause après la séquence
        await sleep(500);
        
        // Activer la phase de saisie seulement pour les joueurs actifs
        if (gameState === 'playing') {
            startInputPhase();
        } else if (gameState === 'eliminated') {
            console.log('[SIMON] 💀 Joueur éliminé - pas de phase de saisie');
            showMessage('💀 Eliminiert', 'Du bist eliminiert - kein Input möglich', 3000, 'error');
        }
        
    } catch (error) {
        console.error('[SIMON] Erreur lors de l\'affichage de la séquence:', error);
        showMessage('Erreur', 'Erreur lors de l\'affichage de la séquence', 3000, 'error');
    } finally {
        isSequenceDisplaying = false;
    }
}

/**
 * Démarre la phase de saisie du joueur
 */
function startInputPhase() {
    isInputPhase = true;
    playerSequenceIndex = 0;
    
    // Réactiver les clics
    setQuartersInteractive(true);
    
    console.log('[SIMON] Phase de saisie démarrée');
    showMessage('🎯 Deine Eingabe!', 'Wiederhole die Sequenz', 3000, 'success');
    
    // ✅ Démarrer le timeout pour la saisie
    startInputTimeout();
    
    // Mettre à jour l'affichage
    updateGameStats();
}

/**
 * Change l'apparence des quartiers (mais garde toujours les clics actifs pour l'audio)
 * @param {boolean} gameActive - True pour mode jeu actif, false pour mode attente
 */
function setQuartersInteractive(gameActive) {
    const quarters = document.querySelectorAll('.simon-quarter');
    quarters.forEach(quarter => {
        if (gameActive) {
            quarter.classList.remove('disabled');
            quarter.style.opacity = '1';
            quarter.style.cursor = 'pointer';
        } else {
            quarter.classList.add('disabled');
            quarter.style.opacity = '0.8'; // Légèrement transparent mais toujours visible
            quarter.style.cursor = 'pointer';
        }
        // ⚠️ IMPORTANT : Toujours garder les clics actifs pour l'audio
        quarter.style.pointerEvents = 'auto';
    });
    
    console.log(`[SIMON] Mode quartiers: ${gameActive ? 'jeu actif' : 'attente'} (audio toujours disponible)`);
}

/**
 * Fonction utilitaire pour les pauses
 * @param {number} ms - Durée en millisecondes
 */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ========== GESTION DES TIMEOUTS ==========

/**
 * Démarre le timeout pour la saisie du joueur
 * @param {number} duration - Durée du timeout en ms (optionnel)
 */
function startInputTimeout(duration = null) {
    // Nettoyer le timeout précédent s'il existe
    clearInputTimeout();
    
    const timeoutDuration = duration || inputTimeoutDuration;
    inputStartTime = Date.now();
    
    console.log(`[TIMEOUT] ⏰ Démarrage du timeout de saisie: ${timeoutDuration}ms`);
    
    inputTimeoutId = setTimeout(() => {
        console.log('[TIMEOUT] ⏰ Timeout de saisie atteint');
        handleInputTimeout();
    }, timeoutDuration);
    
    // Afficher un compte à rebours visuel
    showInputCountdown(timeoutDuration);
}

/**
 * Arrête le timeout de saisie
 */
function clearInputTimeout() {
    if (inputTimeoutId) {
        console.log('[TIMEOUT] 🛑 Arrêt du timeout de saisie');
        clearTimeout(inputTimeoutId);
        inputTimeoutId = null;
        inputStartTime = null;
    }
}

/**
 * Gère le timeout de saisie (élimination du joueur)
 */
function handleInputTimeout() {
    console.log('[TIMEOUT] ⏰ Timeout de saisie atteint (frontend)');
    
    if (isInputPhase) {
        // ✅ Vérifier si le joueur a commencé à saisir
        const hasStartedInput = playerSequenceIndex > 0;
        const sequenceLength = currentGameSequence.length;
        
        console.log(`[TIMEOUT] 📊 Analyse: position=${playerSequenceIndex}/${sequenceLength}, commencé=${hasStartedInput}`);
        
        if (!hasStartedInput) {
            // ✅ AUCUNE saisie → ÉLIMINATION IMMÉDIATE
            console.log('[TIMEOUT] ❌ Aucune saisie détectée - ÉLIMINATION IMMÉDIATE');
            
            isInputPhase = false;
            setQuartersInteractive(false);
            gameState = 'eliminated';
            clearInputTimeout();
            playerSequenceIndex = 0;
            
            // Message d'élimination pour inactivité
            showMessage('❌ Keine Eingabe!', 'Du hast nichts geklickt - Eliminiert!', 5000, 'error');
            updatePlayerStatus('💀 Eliminiert (Inaktiv)');
            
            // Signaler au backend
            if (window.mqttService.getConnectionStatus() && isLoggedIn) {
                const timeoutData = {
                    playerId: window.controllerId,
                    reason: 'no_input',
                    timestamp: new Date().toISOString(),
                    sequencePosition: 0
                };
                window.mqttService.publish('PLAYER_TIMEOUT', timeoutData);
            }
            
            // Message d'élimination définitive
            setTimeout(() => {
                showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden', 4000, 'error');
            }, 6000);
            
        } else {
            // ✅ Saisie partielle → ÉLIMINATION pour séquence incomplète
            console.log(`[TIMEOUT] ⚠️ Séquence incomplète (${playerSequenceIndex}/${sequenceLength}) - ÉLIMINATION`);
            
            isInputPhase = false;
            setQuartersInteractive(false);
            gameState = 'eliminated';
            clearInputTimeout();
            playerSequenceIndex = 0;
            
            // Message d'élimination pour séquence incomplète
            showMessage('❌ Unvollständig!', `Nur ${playerSequenceIndex}/${sequenceLength} Farben - Eliminiert!`, 5000, 'error');
            updatePlayerStatus('💀 Eliminiert (Unvollständig)');
            
            // Signaler au backend
            if (window.mqttService.getConnectionStatus() && isLoggedIn) {
                const timeoutData = {
                    playerId: window.controllerId,
                    reason: 'incomplete_sequence',
                    timestamp: new Date().toISOString(),
                    sequencePosition: playerSequenceIndex
                };
                window.mqttService.publish('PLAYER_TIMEOUT', timeoutData);
            }
            
            // Message d'élimination définitive
            setTimeout(() => {
                showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden', 4000, 'error');
            }, 6000);
        }
    }
}

/**
 * Affiche un compte à rebours visuel pour le timeout
 * @param {number} duration - Durée totale en ms
 */
function showInputCountdown(duration) {
    const startTime = Date.now();
    
    const countdownInterval = setInterval(() => {
        // Arrêter le countdown si plus en phase d'input OU si éliminé
        if (!isInputPhase || !inputTimeoutId || gameState === 'eliminated') {
            clearInterval(countdownInterval);
            console.log('[COUNTDOWN] 🛑 Arrêt du countdown - phase terminée');
            return;
        }
        
        const elapsed = Date.now() - startTime;
        const remaining = Math.max(0, duration - elapsed);
        const secondsLeft = Math.ceil(remaining / 1000);
        
        if (secondsLeft <= 0) {
            clearInterval(countdownInterval);
            return;
        }
        
        // Afficher l'avertissement dans les dernières secondes
        if (secondsLeft <= 3) {
            showMessage(
                `⏰ ${secondsLeft}s restant!`, 
                'Dépêche-toi de terminer la séquence!', 
                800, 
                'error'
            );
        } else if (secondsLeft <= 5) {
            showMessage(
                `⏰ ${secondsLeft}s restant`, 
                'Plus que quelques secondes...', 
                800, 
                'info'
            );
        }
    }, 1000);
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
    currentRound = 0;  // ✅ Remet à 0
    gameScore = 0;
    gameTime = 0;
    moveCount = 0;     // ✅ Remet à 0
    isInputPhase = false;
    isSequenceDisplaying = false;
    playerSequenceIndex = 0;
    currentGameSequence = [];
    
    // Reset du timer et des timeouts
    resetGameTimer();
    clearInputTimeout();
    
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
    const color = quarter.dataset.color;
    
    // ========== AUDIO TOUJOURS ACTIF (même sans login) ==========
    // Jouer le son et l'animation pour chaque clic
    playColorWithAnimation(color);
    
    // ========== LOGIQUE DE JEU (nécessite login) ==========
    if (!isLoggedIn) {
      showMessage('Nicht angemeldet', 'Melde dich an um zu spielen!', 2000, 'info');
      return;
    }
    
    // En mode éliminé, juste afficher un message informatif
    if (gameState === 'eliminated') {
      showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden - kein Input möglich', 2000, 'error');
      return;
    }
    
    // Vérifier si c'est la phase de saisie
    if (isSequenceDisplaying) {
      showMessage('Warten!', 'Séquence en cours d\'affichage...', 1000, 'info');
      return;
    }
    
    // ✅ Vérifier si le jeu est terminé
    if (gameState === 'finished') {
      showMessage('🏁 Spiel beendet', 'Klicke Reset für ein neues Spiel', 2000, 'info');
      return;
    }
    
    // ========== VALIDATION LOCALE RAPIDE ==========
    // ✅ Vérifier si c'est la bonne couleur (validation préliminaire)
    const expectedColor = currentGameSequence[playerSequenceIndex];
    const isCorrectColor = (color === expectedColor);
    
    console.log(`[SIMON] 🎯 Validation: attendu="${expectedColor}", reçu="${color}", correct=${isCorrectColor}`);
    
    // ========== ENVOI MQTT AVEC NOUVELLE STRUCTURE ==========
    if (window.mqttService.getConnectionStatus()) {
      // Structure corrigée pour correspondre au backend
      const gameInput = {
        playerId: window.controllerId, // Utiliser controllerId comme playerId temporaire
        color: color,
        position: playerSequenceIndex + 1, // Position dans la séquence (1-based)
        timestamp: new Date().toISOString(),
        responseTime: inputStartTime ? Date.now() - inputStartTime : Date.now()
      };
      
      // Publier sur le bon topic (player/{id}/input)
      const inputTopic = `PLAYER_INPUT`; // Le service MQTT va construire le topic complet
      window.mqttService.publish(inputTopic, gameInput);
      
      console.log(`[SIMON] 📤 Envoi input: ${color} à position ${gameInput.position}`);
      
      // ✅ Gestion immédiate selon la couleur
      if (isCorrectColor) {
        // Couleur correcte - incrémenter et continuer
        playerSequenceIndex++;
        console.log(`[SIMON] ✅ Couleur correcte - position suivante: ${playerSequenceIndex}`);
        
        // ✅ Vérifier si la séquence est complète côté frontend
        if (playerSequenceIndex >= currentGameSequence.length) {
          console.log('[SIMON] 🎉 Séquence complète côté frontend !');
          isInputPhase = false;
          setQuartersInteractive(false);
          clearInputTimeout();
          playerSequenceIndex = 0; // Reset pour la prochaine séquence
          showMessage('🎉 Séquence complète!', 'Warte auf Bestätigung...', 2000, 'success');
        }
    } else {
        // Couleur incorrecte - élimination immédiate
        console.log(`[SIMON] ❌ Couleur incorrecte - ÉLIMINATION IMMÉDIATE`);
        isInputPhase = false;
        setQuartersInteractive(false);
        gameState = 'eliminated';
        clearInputTimeout();
        playerSequenceIndex = 0;
        
        // Message d'élimination immédiate
        showMessage('❌ Falsch! Eliminiert!', `Erwartete: ${expectedColor}, bekommen: ${color}`, 5000, 'error');
        updatePlayerStatus('💀 Eliminiert (Falsch)');
        
        // Message d'élimination définitive
        setTimeout(() => {
            showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden', 4000, 'error');
        }, 6000);
      }
      
    } else {
      showMessage('MQTT Fehler', 'Keine Verbindung zur THM!', 2000, 'error');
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
  console.log('[RESET] 🔄 Reset du jeu demandé');
  
  // Remettre à zéro toutes les variables de jeu
  gameScore = 0;
  currentRound = 0;  // ✅ Remet à 0, sera mis à 1 à la première séquence
  moveCount = 0;     // ✅ Remet à 0
  gameState = 'waiting';
  isInputPhase = false;
  isSequenceDisplaying = false;
  playerSequenceIndex = 0;
  currentGameSequence = [];
  
          // Réinitialiser le statut du joueur (sortir du mode éliminé)
        if (isLoggedIn && isInSession) {
            updatePlayerStatus(isReady ? 'Bereit' : 'Wartend');
        }
  
  // Reset du timer et des timeouts
  resetGameTimer();
  clearInputTimeout();
  
  // Mise à jour de l'interface
  updateGameStats();
  setQuartersInteractive(true); // Réactiver les quartiers pour l'audio
  
  showMessage('🔄 Reset', 'Spiel wurde zurückgesetzt', 2000, 'success');
  console.log('[RESET] ✅ Reset terminé');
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

// ========== TIMER DE JEU CONTRÔLÉ ==========
let gameTimerInterval = null;

/**
 * Démarre le timer de jeu
 */
function startGameTimer() {
    if (gameTimerInterval) {
        console.log('[TIMER] Timer déjà en cours');
        return;
    }
    
    console.log('[TIMER] ⏰ Démarrage du timer de jeu');
    gameTimerInterval = setInterval(() => {
  if (gameState === 'playing') {
    gameTime++;
    const minutes = Math.floor(gameTime / 60).toString().padStart(2, '0');
    const seconds = (gameTime % 60).toString().padStart(2, '0');
    document.getElementById('gameTime').textContent = `${minutes}:${seconds}`;
  }
}, 1000);
}

/**
 * Arrête le timer de jeu
 */
function stopGameTimer() {
    if (gameTimerInterval) {
        console.log('[TIMER] ⏹️ Arrêt du timer de jeu');
        clearInterval(gameTimerInterval);
        gameTimerInterval = null;
    }
}

/**
 * Remet à zéro le timer de jeu
 */
function resetGameTimer() {
    console.log('[TIMER] 🔄 Reset du timer de jeu');
    stopGameTimer();
    gameTime = 0;
    document.getElementById('gameTime').textContent = '00:00';
}

// ========== GAME TIMER AND STATUS HANDLERS ==========

function handleGameTimer(data) {
    console.log('[GAME] Timer update received:', data);
    
    // ========== GESTION DES TIMERS DE SAISIE ==========
    if (data.type === 'input' && typeof data.seconds === 'number') {
        const seconds = data.seconds;
        console.log(`[GAME] Timer de saisie: ${seconds}s`);
        
        // Configurer le timeout de saisie basé sur le backend
        inputTimeoutDuration = seconds * 1000;
        
        // Si on est déjà en phase de saisie, redémarrer le timeout
        if (isInputPhase) {
            console.log('[GAME] Redémarrage du timeout avec la nouvelle durée');
            startInputTimeout(inputTimeoutDuration);
        }
        
        return;
    }
    
    // ========== GESTION DES TIMERS DE MÉMORISATION ==========
    if (data.type === 'memorization' && typeof data.seconds === 'number') {
        const seconds = data.seconds;
        console.log(`[GAME] Timer de mémorisation: ${seconds}s`);
        
        showMessage(
            '🧠 Mémorisation',
            `Temps pour mémoriser: ${seconds}s`,
            seconds * 1000,
            'info'
        );
        
        return;
    }
    
    // ========== GESTION DES COUNTDOWNS ==========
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
                // ✅ Démarrer le timer seulement quand le jeu commence
                startGameTimer();
                
                // ✅ Attendre la première séquence - timeout de sécurité
                setTimeout(() => {
                    if (gameState === 'playing' && currentGameSequence.length === 0) {
                        console.warn('[SIMON] ⚠️ Aucune séquence reçue après 5s');
                        showMessage('⚠️ Attente séquence', 'Attente de la première séquence...', 3000, 'info');
                    }
                }, 5000);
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
                // ✅ Arrêter le timer si on retourne en attente
                stopGameTimer();
                
                if (isLoggedIn && isInSession) {
                    updatePlayerStatus(isReady ? 'Bereit' : 'Wartend');
                }
                break;
                
            case 'FINISHED':
                // ✅ Jeu terminé - ARRÊTER TOUT
                console.log('[SIMON] 🏁 Jeu terminé - arrêt complet');
                
                showMessage(
                    '🏁 Spiel beendet',
                    'Alle Spieler eliminiert - Spiel zu Ende!',
                    6000,
                    'error'
                );
                
                        // État final - plus de spectateur
        gameState = 'finished';
        isInputPhase = false;
        isSequenceDisplaying = false;
        
        // Arrêter TOUT
        stopGameTimer();
        clearInputTimeout();
        
        // Réactiver l'audio pour les tests
        setQuartersInteractive(true);
        
        // Réinitialiser les variables de jeu
        currentGameSequence = [];
        playerSequenceIndex = 0;
        
        if (isLoggedIn && isInSession) {
            updatePlayerStatus('🏁 Spiel beendet');
        }
        
        // Proposer un nouveau jeu après un délai
        setTimeout(() => {
            showMessage('🔄 Neues Spiel?', 'Klicke Reset für eine neue Runde!', 10000, 'info');
        }, 8000);
        
        console.log('[SIMON] ✅ Jeu complètement arrêté - aucune séquence ne sera plus affichée');
                break;
        }
    }
}

// ========== NOUVEAUX HANDLERS POUR LES SÉQUENCES SIMON ==========

/**
 * Gère la réception d'une séquence Simon du backend
 */
function handleGameSequence(data) {
    console.log('[SIMON] Séquence reçue du backend:', data);
    
    try {
        // ✅ VÉRIFIER si le jeu est terminé - ne pas afficher de séquences
        if (gameState === 'finished') {
            console.log('[SIMON] 🚫 Jeu terminé - séquence ignorée');
            showMessage('🏁 Jeu terminé', 'Plus de séquences - le jeu est fini!', 3000, 'info');
            return;
        }
        
        // Validation des données
        if (!data.sequence || !Array.isArray(data.sequence)) {
            console.error('[SIMON] Séquence invalide:', data);
            showMessage('Erreur', 'Séquence invalide reçue', 3000, 'error');
            return;
        }
        
        // Mettre à jour les variables globales
        currentGameSequence = data.sequence;
        currentRound = data.round || currentRound;
        sequenceDisplaySpeed = data.displaySpeed || 1000;
        
        console.log(`[SIMON] Round ${currentRound}: ${data.sequence.length} couleurs`);
        
        // S'assurer que le jeu est en état "playing" et que le timer démarre
        if (gameState !== 'playing' && gameState !== 'eliminated') {
            console.log('[SIMON] ⏰ Démarrage du jeu suite à la réception de la séquence');
            gameState = 'playing';
            startGameTimer();
        }
        
        // Ne pas afficher de séquence si le joueur est éliminé
        if (gameState === 'eliminated') {
            console.log('[SIMON] 💀 Joueur éliminé - séquence ignorée');
            showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden', 3000, 'error');
            return; // Sortir immédiatement, ne pas afficher la séquence
        }
        
        // Afficher la séquence avec effets visuels et sons
        displaySimonSequence(data.sequence, sequenceDisplaySpeed);
        
        // Mettre à jour l'affichage du jeu
        updateGameStats();
        
    } catch (error) {
        console.error('[SIMON] Erreur lors du traitement de la séquence:', error);
        showMessage('Erreur', 'Erreur lors du traitement de la séquence', 3000, 'error');
    }
}

/**
 * Gère le feedback individuel du joueur
 */
function handlePlayerFeedback(data) {
    console.log('[SIMON] Feedback reçu:', data);
    
    try {
        const type = data.type;
        const message = data.message || '';
        const position = data.position || 0;
        
        switch (type) {
            case 'correct':
                showMessage('✅ Richtig!', message, 1500, 'success');
                console.log(`[SIMON] Input correct à la position ${position}`);
                break;
                
            case 'incorrect':
                showMessage('❌ Falsch! Eliminiert!', message, 5000, 'error');
                console.log(`[SIMON] Input incorrect à la position ${position} - ÉLIMINATION`);
                
                // ÉLIMINATION IMMÉDIATE sur erreur
                isInputPhase = false;
                setQuartersInteractive(false);
                gameState = 'eliminated'; // Élimination immédiate
                clearInputTimeout();
                
                // Afficher le statut d'élimination
                updatePlayerStatus('💀 Eliminiert (Falsch)');
                
                // Réinitialiser pour la prochaine séquence
                playerSequenceIndex = 0;
                
                // Message d'élimination définitive
                setTimeout(() => {
                    showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden', 4000, 'error');
                }, 6000);
                
                console.log('[SIMON] ❌ Joueur éliminé pour erreur - élimination définitive');
                break;
                
            case 'sequence_complete':
                showMessage('🎉 Séquence complète!', message, 2000, 'success');
                console.log(`[SIMON] Séquence complétée au round ${currentRound}`);
                isInputPhase = false;
                setQuartersInteractive(false);
                // ✅ Arrêter le timeout car la séquence est complète
                clearInputTimeout();
                // ✅ Réinitialiser l'index pour la prochaine séquence
                playerSequenceIndex = 0;
                console.log('[SIMON] ✅ Phase d\'input terminée - attente prochaine séquence');
                break;
                
            case 'eliminated':
                showMessage('💀 Eliminiert!', message, 5000, 'error');
                console.log('[SIMON] Joueur éliminé - vérification si tous éliminés');
                isInputPhase = false;
                setQuartersInteractive(false);
                clearInputTimeout();
                
                // Vérifier si c'est une élimination générale (tous les joueurs)
                // Le backend devrait envoyer FINISHED si tous sont éliminés
                // En attendant, passer en mode éliminé
                gameState = 'eliminated';
                
                // Afficher le statut éliminé
                updatePlayerStatus('💀 Eliminiert');
                
                // Message d'élimination définitive
                setTimeout(() => {
                    if (gameState === 'eliminated') { // Seulement si pas encore FINISHED
                        showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden', 4000, 'error');
                    }
                }, 6000);
                break;
                
            case 'timeout':
                showMessage('⏰ Zeit abgelaufen!', message, 3000, 'error');
                console.log('[SIMON] Timeout confirmé par le backend');
                isInputPhase = false;
                setQuartersInteractive(false);
                
                // Le backend a confirmé le timeout - passer en mode éliminé
                gameState = 'eliminated';
                // Arrêter le timer car le joueur est éliminé
                stopGameTimer();
                clearInputTimeout();
                
                // Afficher le statut éliminé
                updatePlayerStatus('💀 Eliminiert (Timeout)');
                
                // Message d'élimination définitive
                setTimeout(() => {
                    showMessage('💀 Eliminiert', 'Du bist aus dem Spiel ausgeschieden', 4000, 'error');
                }, 4000);
                break;
                
            default:
                console.log(`[SIMON] Feedback non géré: ${type} - ${message}`);
                showMessage('Info', message, 2000, 'info');
        }
        
    } catch (error) {
        console.error('[SIMON] Erreur lors du traitement du feedback:', error);
    }
}

/**
 * Gère les résultats de round ou finaux
 */
function handleGameResults(data, type) {
    console.log(`[SIMON] Résultats ${type} reçus:`, data);
    
    try {
        if (type === 'round') {
            // Résultats de round
            const round = data.round || currentRound;
            const playersLeft = data.playersLeft || 0;
            const message = `Round ${round} terminé - ${playersLeft} joueurs restants`;
            
            showMessage('🏁 Round terminé', message, 3000, 'info');
            
        } else if (type === 'final') {
            // Résultats finaux
            const winner = data.winner;
            const finalScore = data.score || 0;
            
            if (winner === currentPlayer?.name) {
                showMessage('🏆 Gewonnen!', `Glückwunsch! Score: ${finalScore}`, 5000, 'success');
            } else {
                showMessage('🎮 Spiel beendet', `Gewinner: ${winner}`, 5000, 'info');
            }
            
            // Réinitialiser l'état du jeu
            gameState = 'finished';
            isInputPhase = false;
            setQuartersInteractive(true); // ✅ Garder l'audio actif même après la fin
            // ✅ Arrêter le timer quand le jeu est terminé
            stopGameTimer();
            clearInputTimeout();
            
            // Afficher les options de fin de jeu
            setTimeout(() => {
                showMessage('🎮 Nouvelle partie?', 'Klicke Reset für ein neues Spiel', 10000, 'info');
            }, 6000);
        }
        
    } catch (error) {
        console.error('[SIMON] Erreur lors du traitement des résultats:', error);
    }
}

/**
 * Gère la liste des joueurs
 */
function handlePlayersList(data) {
    console.log('[SIMON] Liste des joueurs reçue:', data);
    
    try {
        const players = data.players || [];
        const activePlayers = players.filter(p => p.status === 'ACTIVE').length;
        
        console.log(`[SIMON] ${activePlayers}/${players.length} joueurs actifs`);
        
        // Mettre à jour l'affichage si nécessaire
        // (peut être utilisé pour afficher la liste des joueurs dans l'interface)
        
    } catch (error) {
        console.error('[SIMON] Erreur lors du traitement de la liste des joueurs:', error);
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
            } else if (topic.includes('game/sequence')) {
                handleGameSequence(data);
            } else if (topic.includes('game/results/round')) {
                handleGameResults(data, 'round');
            } else if (topic.includes('game/results/final')) {
                handleGameResults(data, 'final');
            } else if (topic.includes('game/players/list')) {
                handlePlayersList(data);
            } else if (topic.includes('player/feedback')) {
                handlePlayerFeedback(data);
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

// ========== INITIALISATION ==========
console.log('[CONTROLLER] Initialisation du contrôleur Simon...');

// Initialiser l'affichage avec les bonnes valeurs initiales
document.getElementById('gameTime').textContent = '00:00';
document.getElementById('currentRound').textContent = '0';  // ✅ Affiche 0 au début
updateGameStats();

// Initialiser l'état des quartiers (TOUJOURS interactifs pour l'audio)
setQuartersInteractive(true);

// Initialiser MQTT
initializeMqtt();

// Initialiser l'état des boutons
updateButtonStates();

// Message de bienvenue avec mention de l'audio
showMessage('🎮 Simon Arena', 'Klicke auf die Farben für Töne! 🎵 Melde dich an um zu spielen.', 5000, 'info');

console.log('[CONTROLLER] ✅ Contrôleur Simon initialisé avec succès');
console.log('[CONTROLLER] 🎵 Système audio activé - Clique sur les couleurs pour tester!');
console.log('[CONTROLLER] ⏰ Timer de jeu: ARRÊTÉ (démarrera seulement avec le jeu)');

// ========== VÉRIFICATION DES ÉLÉMENTS DOM ==========
console.log(`[CONTROLLER] 🔍 ${quarters.length} quartiers Simon trouvés:`);
quarters.forEach((quarter, index) => {
    const color = quarter.dataset.color;
    console.log(`[CONTROLLER]   ${index + 1}. ${color} quarter (id: ${quarter.id})`);
});

if (quarters.length === 0) {
    console.error('[CONTROLLER] ❌ ERREUR: Aucun quartier Simon trouvé! Vérifiez le HTML.');
} else {
    console.log('[CONTROLLER] ✅ Tous les quartiers sont prêts pour l\'audio!');
    
    // Test rapide des fonctions audio
    if (typeof playColorSound === 'function' && typeof playColorWithAnimation === 'function') {
        console.log('[CONTROLLER] ✅ Fonctions audio disponibles');
    } else {
        console.error('[CONTROLLER] ❌ Fonctions audio manquantes!');
    }
}

// ========== FONCTIONS DE TEST (MODE DÉVELOPPEMENT) ==========
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    // Ajouter des fonctions de test au debugController existant
    if (window.debugController) {
        window.debugController.testAudio = () => {
            console.log('[TEST] Test des sons Simon...');
            const colors = ['red', 'green', 'blue', 'yellow'];
            let i = 0;
            
            const testInterval = setInterval(() => {
                if (i >= colors.length) {
                    clearInterval(testInterval);
                    console.log('[TEST] Test audio terminé');
                    return;
                }
                
                const color = colors[i];
                console.log(`[TEST] Test couleur: ${color}`);
                playColorWithAnimation(color);
                i++;
            }, 800);
        };
        
        window.debugController.testSequence = () => {
            console.log('[TEST] Test d\'une séquence Simon...');
            const testSequence = ['red', 'blue', 'yellow', 'green', 'red'];
            displaySimonSequence(testSequence, 800);
        };
        
        window.debugController.testTimeout = () => {
            console.log('[TEST] Test du timeout de saisie...');
            if (!isInputPhase) {
                // Simuler une phase de saisie
                isInputPhase = true;
                setQuartersInteractive(true);
                showMessage('🧪 Test Timeout', 'Phase de saisie simulée - 5s timeout', 2000, 'info');
            }
            // Démarrer un timeout court pour le test
            startInputTimeout(5000);
        };
        
        window.debugController.testGameSequence = () => {
            console.log('[TEST] Test de la réception d\'une séquence...');
            const mockSequenceData = {
                gameId: 'test-game',
                round: 1,
                sequence: ['red', 'green', 'blue'],
                displaySpeed: 800
            };
            handleGameSequence(mockSequenceData);
        };
        
        window.debugController.testElimination = () => {
            console.log('[TEST] Test de l\'élimination...');
            const mockFeedback = {
                type: 'eliminated',
                message: 'Test elimination - wrong color',
                position: 2
            };
            handlePlayerFeedback(mockFeedback);
        };
        
        window.debugController.testGameEnd = () => {
            console.log('[TEST] Test de la fin de jeu...');
            const mockResults = {
                winner: 'TestPlayer',
                score: 150
            };
            handleGameResults(mockResults, 'final');
        };
        
        window.debugController.testEliminationSequence = () => {
            console.log('[TEST] Test séquence après élimination...');
            // D'abord simuler l'élimination
            window.debugController.testElimination();
            // Puis envoyer une séquence (qui devrait être ignorée)
            setTimeout(() => {
                window.debugController.testGameSequence();
            }, 2000);
        };
        
        window.debugController.testWrongColor = () => {
            console.log('[TEST] Test couleur incorrecte...');
            // Simuler une séquence
            currentGameSequence = ['red', 'green'];
            playerSequenceIndex = 0;
            isInputPhase = true;
            gameState = 'playing';
            
            console.log('[TEST] Séquence: red, green - Clique sur BLUE pour tester l\'élimination');
            showMessage('🧪 Test', 'Clique sur BLUE pour tester l\'erreur', 5000, 'info');
        };
        
        window.debugController.testCorrectSequence = () => {
            console.log('[TEST] Test séquence correcte...');
            // Simuler une séquence courte
            currentGameSequence = ['red'];
            playerSequenceIndex = 0;
            isInputPhase = true;
            gameState = 'playing';
            startInputTimeout(11000);
            
            console.log('[TEST] Séquence: red - Clique sur RED pour tester la validation');
            showMessage('🧪 Test', 'Clique sur RED pour compléter la séquence', 5000, 'info');
        };
        
        window.debugController.testNoInput = () => {
            console.log('[TEST] Test aucune saisie...');
            // Simuler une séquence
            currentGameSequence = ['red', 'green'];
            playerSequenceIndex = 0; // ✅ Aucune saisie
            isInputPhase = true;
            gameState = 'playing';
            
            // Démarrer un timeout court pour le test
            startInputTimeout(3000);
            
            console.log('[TEST] Séquence: red, green - NE CLIQUE SUR RIEN pour tester l\'élimination');
            showMessage('🧪 Test Inaktivität', 'NE CLIQUE SUR RIEN - Test timeout', 2500, 'warning');
        };
        
        window.debugController.testPartialInput = () => {
            console.log('[TEST] Test saisie partielle...');
            // Simuler une séquence de 3 couleurs
            currentGameSequence = ['red', 'green', 'blue'];
            playerSequenceIndex = 0;
            isInputPhase = true;
            gameState = 'playing';
            
            // Démarrer un timeout court
            startInputTimeout(5000);
            
            console.log('[TEST] Séquence: red, green, blue - Clique sur RED puis ATTENDS pour tester saisie partielle');
            showMessage('🧪 Test Partiell', 'Clique RED puis attends le timeout', 4500, 'warning');
        };
        
        window.debugController.testAllEliminated = () => {
            console.log('[TEST] Test tous éliminés...');
            
            // Simuler d'abord une élimination
            const mockFeedback = {
                type: 'eliminated',
                message: 'Test - tous éliminés',
                position: 1
            };
            handlePlayerFeedback(mockFeedback);
            
            // Puis simuler le status FINISHED après 3 secondes
            setTimeout(() => {
                const mockStatus = {
                    gameId: 'test-game',
                    state: 'FINISHED',
                    totalPlayers: 2,
                    activePlayers: 0,
                    currentRound: 2
                };
                handleGameStatus(mockStatus);
            }, 3000);
            
            console.log('[TEST] Élimination → FINISHED dans 3 secondes');
            showMessage('🧪 Test Fin', 'Élimination puis fin de jeu dans 3s', 2500, 'warning');
        };
        
        console.log('🧪 Fonctions de test ajoutées:');
        console.log('  - window.debugController.testAudio() : Test des sons');
        console.log('  - window.debugController.testSequence() : Test d\'une séquence');
        console.log('  - window.debugController.testTimeout() : Test du timeout de saisie');
        console.log('  - window.debugController.testGameSequence() : Test de réception de séquence');
        console.log('  - window.debugController.testElimination() : Test d\'élimination');
        console.log('  - window.debugController.testGameEnd() : Test de fin de jeu');
        console.log('  - window.debugController.testEliminationSequence() : Test séquence après élimination');
        console.log('  - window.debugController.testWrongColor() : Test couleur incorrecte');
        console.log('  - window.debugController.testCorrectSequence() : Test validation correcte');
        console.log('  - window.debugController.testNoInput() : Test aucune saisie');
        console.log('  - window.debugController.testPartialInput() : Test saisie partielle');
        console.log('  - window.debugController.testAllEliminated() : Test tous éliminés → fin de jeu');
        
        // Test automatique après 3 secondes si demandé
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('autotest') === 'true') {
            console.log('[TEST] 🚀 Test automatique dans 3 secondes...');
            setTimeout(() => {
                console.log('[TEST] Lancement du test audio automatique');
                window.debugController.testAudio();
            }, 3000);
        }
    }
}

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