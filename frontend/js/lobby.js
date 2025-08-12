// === LOBBY SIMON JAVASCRIPT - Backend Integration ===

// Variables globales
let playerId = 1;
let isReady = false;
let isHost = true;
let maxPlayers = 8;
let players = {};
let messageCount = 0;
let currentSession = null;
let availableAvatars = []; // Nouveau: stockage des avatars récupérés

// Configuration Backend (à adapter selon votre config)
const CONFIG = {
    BACKEND_URL: 'http://localhost:8080', // À adapter
    API_ENDPOINTS: {
        getAvatars: '/api/avatars',
        getAvatar: '/api/avatars',
        getProfile: '/api/player'
    },
    STORAGE_KEYS: {
        USER: 'currentUser'
    }
};

// Couleurs Simon pour les particules
const simonColors = ['red', 'green', 'blue', 'yellow'];

// Noms allemands pour les joueurs simulés
const playerNames = [
    'BlockMeister',
    'PixelKrieger', 
    'SteinBrecher',
    'RedstoneKing',
    'DiamondHunter',
    'CraftMaster',
    'EnderDrache',
    'MinecraftPro'
];

// Données utilisateur locales
let currentUserProfile = null;

// === INITIALISATION ===
document.addEventListener('DOMContentLoaded', function() {
    console.log('🕹️ Initialisation du lobby Simon...');
    
    initializeLobby();
});

async function initializeLobby() {
    try {
        // Charger les avatars depuis l'API
        await loadAvailableAvatars();
        
        // Charger les données utilisateur
        await loadUserData();
        
        // Initialiser l'interface
        initializeInterface();
        
        // Créer les particules
        createParticles();
        
        // Ne pas ajouter le joueur principal ici - il sera ajouté par le backend via polling
        // addPlayer(playerId, getCurrentUserName(), getCurrentUserAvatar(), true, true);
        
        // Simuler l'arrivée de joueurs (désactivé pour le moment)
        // setTimeout(() => simulatePlayerActivity(), 2000);
        
        // Animation d'entrée
        setTimeout(() => {
            document.body.classList.add('loaded');
        }, 100);
        
        // Démarrer le monitoring (inclut le polling du backend)
        startMonitoring();
        
        console.log('✅ Lobby initialisé avec succès - en attente des données du backend');
        
    } catch (error) {
        console.error('❌ Erreur lors de l\'initialisation:', error);
        // Continuer avec les données par défaut
        initializeFallback();
    }
}

// === GESTION DES AVATARS BACKEND ===

/**
 * Charger les avatars disponibles depuis l'API
 */
async function loadAvailableAvatars() {
    try {
        console.log('📡 Chargement des avatars depuis l\'API...');
        
        const response = await fetch(`${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getAvatars}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const avatarsData = await response.json();
            console.log('✅ Avatars récupérés:', avatarsData);
            
            // Le backend retourne: { "avatars": [...], "count": 9 }
            availableAvatars = avatarsData.avatars || [];
            console.log('📦 Avatars stockés:', availableAvatars);
        } else {
            throw new Error(`Erreur ${response.status}: ${response.statusText}`);
        }
        
    } catch (error) {
        console.error('❌ Erreur lors du chargement des avatars:', error);
        generateStaticAvatars();
    }
}

/**
 * Générer les avatars en mode fallback statique
 */
function generateStaticAvatars() {
    availableAvatars = [];
    for (let i = 1; i <= 9; i++) {
        availableAvatars.push({
            id: i,
            name: `Avatar ${i}`,
            url: `${CONFIG.API_ENDPOINTS.getAvatar}/${i}`
        });
    }
    console.log('📦 Avatars statiques générés:', availableAvatars);
}

/**
 * Obtenir l'URL d'un avatar par son ID
 */
function getAvatarUrl(avatarId) {
    const avatarUrl = `${CONFIG.BACKEND_URL}/api/avatars/${avatarId}`;
    console.log(`🖼️ URL avatar ${avatarId}:`, avatarUrl);
    return avatarUrl;
}

// === GESTION DES DONNÉES UTILISATEUR ===

/**
 * Récupérer l'utilisateur actuel depuis le localStorage
 */
function getCurrentUser() {
    try {
        // Essayer d'abord la nouvelle clé 'currentUser'
        const currentUserJson = localStorage.getItem('currentUser');
        if (currentUserJson) {
            const user = JSON.parse(currentUserJson);
            console.log('✅ User data from localStorage (currentUser):', user);
            return user;
        }
        
        // Fallback vers l'ancienne clé
        const userJson = localStorage.getItem(CONFIG.STORAGE_KEYS.USER);
        if (!userJson) {
            console.log('❌ Aucune donnée utilisateur dans localStorage');
            return null;
        }
        
        const user = JSON.parse(userJson);
        console.log('✅ User data from localStorage (legacy):', user);
        
        // Vérifier si on a un playerId
        if (user.userInfo && user.userInfo.playerId) {
            user.playerId = user.userInfo.playerId;
        } else if (user.userInfo && user.userInfo.PID) {
            user.playerId = user.userInfo.PID;
        }
        
        return user;
    } catch (error) {
        console.error('❌ Erreur lors de la récupération de l\'utilisateur:', error);
        return null;
    }
}

/**
 * Obtenir le nom d'utilisateur actuel
 */
function getCurrentUserName() {
    const user = getCurrentUser();
    if (user && user.username) {
        return user.username;
    }
    
    const savedName = localStorage.getItem('userName');
    return savedName || 'Spieler';
}

/**
 * Obtenir l'avatar actuel de l'utilisateur
 */
function getCurrentUserAvatar() {
    const user = getCurrentUser();
    if (user && user.avatarId) {
        return user.avatarId;
    }
    
    // D'abord essayer depuis le profil utilisateur
    if (currentUserProfile && currentUserProfile.avatar) {
        return currentUserProfile.avatar;
    }
    
    // Ensuite depuis localStorage
    const savedAvatar = localStorage.getItem('userAvatar');
    if (savedAvatar) {
        return savedAvatar.replace('.jpeg', '');
    }
    
    return 1; // Avatar par défaut
}

/**
 * Charger les données utilisateur
 */
async function loadUserData() {
    const user = getCurrentUser();
    if (!user) {
        console.warn('⚠️ Aucun utilisateur connecté, utilisation des données par défaut');
        return;
    }
    
    // Essayer de charger le profil depuis l'API
    if (user.playerId) {
        try {
            const profileUrl = `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getProfile}/${user.playerId}`;
            console.log('📡 Chargement du profil:', profileUrl);
            
            const response = await fetch(profileUrl, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            if (response.ok) {
                currentUserProfile = await response.json();
                console.log('✅ Profil utilisateur chargé:', currentUserProfile);
            } else {
                console.warn('⚠️ Impossible de charger le profil, utilisation des données locales');
            }
        } catch (error) {
            console.error('❌ Erreur lors du chargement du profil:', error);
        }
    }
}

function initializeFallback() {
    console.log('🔄 Initialisation en mode fallback...');
    
    generateStaticAvatars();
    initializeInterface();
    createParticles();
    addPlayer(playerId, 'TestUser', 1, true, true);
    
    setTimeout(() => {
        document.body.classList.add('loaded');
    }, 100);
    
    startMonitoring();
}

// === GESTION DES JOUEURS ===

function addPlayer(id, name, avatarIndex, isYou = false, host = false, status = 'WAITING', controllerId = '') {
    const playerCard = document.getElementById(`player-${id}`);
    if (!playerCard) return;
    
    players[id] = {
        id,
        name,
        avatar: avatarIndex,
        isReady: status === 'READY',
        isHost: host,
        isYou,
        status: status,
        controllerId: controllerId
    };
    
    playerCard.className = `player-slot occupied ${host ? 'host' : ''}`;
    playerCard.onclick = null;
    
    const displayName = isYou ? `${name} (Du)` : name;
    const avatarUrl = getAvatarUrl(avatarIndex);
    
    // Déterminer le statut à afficher
    let statusText = 'Wartend';
    let statusClass = 'status-waiting';
    
    if (status === 'READY') {
        statusText = 'Bereit!';
        statusClass = 'status-ready';
        playerCard.classList.add('ready');
    } else if (status === 'ACTIVE') {
        statusText = 'Aktiv';
        statusClass = 'status-active';
    } else if (status === 'ELIMINATED') {
        statusText = 'Eliminiert';
        statusClass = 'status-eliminated';
    } else if (status === 'WINNER') {
        statusText = 'Gewinner!';
        statusClass = 'status-winner';
    }
    
    playerCard.innerHTML = `
        ${host ? '<div class="host-crown">👑</div>' : ''}
        <img src="${avatarUrl}" alt="${displayName}" class="player-avatar-slot" 
             onerror="console.error('❌ Erreur chargement avatar:', this.src); this.style.border='2px solid red';"
             onload="console.log('✅ Avatar chargé:', this.src);">
        <div class="player-name-slot">${displayName}</div>
        <div class="player-status-slot ${statusClass}">${statusText}</div>
        ${controllerId ? `<div class="controller-id">🎮 ${controllerId}</div>` : ''}
    `;
    
    updatePlayerCount();
    
    if (!isYou) {
        addChatMessage(`🎉 ${name} ist der Arena beigetreten!`);
        createSuccessParticle(playerCard);
        
        // Animation d'apparition
        playerCard.style.transform = 'scale(0.8)';
        playerCard.style.opacity = '0';
        setTimeout(() => {
            playerCard.style.transition = 'all 0.5s ease';
            playerCard.style.transform = 'scale(1)';
            playerCard.style.opacity = '1';
        }, 100);
    }
    
    console.log(`👤 Spieler hinzugefügt: ${name} (ID: ${id}, Status: ${status}, Controller: ${controllerId})`);
}

function removePlayer(id) {
    const playerCard = document.getElementById(`player-${id}`);
    if (!playerCard || !players[id]) return;
    
    const playerName = players[id].name;
    delete players[id];
    
    // Animation de disparition
    playerCard.style.transition = 'all 0.5s ease';
    playerCard.style.transform = 'scale(0.8)';
    playerCard.style.opacity = '0';
    
    setTimeout(() => {
        playerCard.className = 'player-slot empty';
        playerCard.onclick = () => invitePlayer(id);
        playerCard.style.transform = 'scale(1)';
        playerCard.style.opacity = '1';
        playerCard.style.transition = 'all 0.3s ease';
        
        playerCard.innerHTML = `
            <div class="empty-slot">
                <div class="join-icon">➕</div>
                <div>Slot ${id}</div>
                <div style="font-size: 6px; color: #888;">Klicken zum Einladen</div>
            </div>
        `;
    }, 500);
    
    updatePlayerCount();
    addChatMessage(`👋 ${playerName} hat die Arena verlassen`);
    
    console.log(`👤 Spieler entfernt: ${playerName} (ID: ${id})`);
}

function setPlayerReady(id, ready) {
    if (!players[id]) return;
    
    players[id].isReady = ready;
    const playerCard = document.getElementById(`player-${id}`);
    const statusElement = playerCard?.querySelector('.player-status-slot');
    
    if (statusElement) {
        if (ready) {
            playerCard.classList.add('ready');
            statusElement.className = 'player-status-slot status-ready';
            statusElement.textContent = 'Bereit!';
            createSuccessParticle(playerCard);
        } else {
            playerCard.classList.remove('ready');
            statusElement.className = 'player-status-slot status-waiting';
            statusElement.textContent = 'Wartend';
        }
    }
    
    checkAllReady();
    console.log(`⚡ Spieler ${players[id].name} ist ${ready ? 'bereit' : 'nicht bereit'}`);
}

function updatePlayerCount() {
    const count = Object.keys(players).length;
    const totalElement = document.getElementById('totalPlayers');
    if (totalElement) {
        totalElement.textContent = count;
    }
}

function checkAllReady() {
    const allPlayers = Object.values(players);
    const readyPlayers = allPlayers.filter(p => p.isReady);
    
    if (allPlayers.length >= 2 && readyPlayers.length === allPlayers.length) {
        addChatMessage('🚀 Alle Spieler sind bereit!', true);
        addChatMessage('⏱️ Spiel startet in 3 Sekunden...', true);
        
        setTimeout(() => startCountdown(), 1000);
    } else if (readyPlayers.length > 0) {
        addChatMessage(`⚡ ${readyPlayers.length}/${allPlayers.length} Spieler bereit`);
    }
}

// === ACTIONS UTILISATEUR ===

function toggleReady() {
    isReady = !isReady;
    
    const readyBtn = document.getElementById('readyBtn');
    const readyText = document.getElementById('readyText');
    
    if (isReady) {
        readyBtn.classList.add('is-ready');
        readyText.textContent = 'ABBRECHEN';
        addChatMessage('✅ Du bist bereit zum Spielen!', true);
        createSuccessParticle(readyBtn);
    } else {
        readyBtn.classList.remove('is-ready');
        readyText.textContent = 'BEREIT';
        addChatMessage('⏳ Warten...', false);
    }
    
    setPlayerReady(playerId, isReady);
}

function invitePlayer(slotId) {
    if (players[slotId]) return;
    
    const inviteCode = generateInviteCode();
    const inviteLink = `${window.location.origin}${window.location.pathname}?join=${inviteCode}`;
    
    // Copier dans le presse-papier
    if (navigator.clipboard) {
        navigator.clipboard.writeText(inviteLink).then(() => {
            addChatMessage('📋 Einladungslink kopiert!', true);
        }).catch(() => {
            addChatMessage(`📨 Link: ${inviteLink}`);
        });
    } else {
        addChatMessage(`📨 Einladungslink: ${inviteLink}`);
    }
    
    // Animation du bouton
    const slot = document.getElementById(`player-${slotId}`);
    if (slot) {
        slot.style.transform = 'scale(0.95)';
        setTimeout(() => {
            slot.style.transform = 'scale(1)';
        }, 150);
        
        createSuccessParticle(slot);
    }
    
    console.log(`📨 Einladung für Slot ${slotId} erstellt: ${inviteCode}`);
}

function inviteRandomPlayer() {
    const emptySlots = [];
    for (let i = 1; i <= maxPlayers; i++) {
        if (!players[i]) emptySlots.push(i);
    }
    
    if (emptySlots.length === 0) {
        addChatMessage('⚠️ Alle Slots sind belegt!');
        return;
    }
    
    const randomSlot = emptySlots[Math.floor(Math.random() * emptySlots.length)];
    invitePlayer(randomSlot);
}

function leaveLobby() {
    if (confirm('🚪 Arena wirklich verlassen?')) {
        addChatMessage('👋 Du verlässt die Arena...', true);
        
        setTimeout(() => {
            alert('🏠 Zurück zum Hauptmenü');
            // window.location.href = '/home.html';
        }, 1500);
    }
}

function goBack() {
    if (confirm('🔙 Zum Hauptmenü zurückkehren?')) {
        addChatMessage('🔙 Zurück zum Menü...', true);
        setTimeout(() => {
            alert('🏠 Zurück zum Hauptmenü');
            // window.location.href = '/home.html';
        }, 1000);
    }
}

// === FONCTIONS DE JEU ===

function startCountdown() {
    let count = 3;
    const countdown = setInterval(() => {
        addChatMessage(`🎯 ${count}...`, true);
        count--;
        
        if (count < 0) {
            clearInterval(countdown);
            startGame();
        }
    }, 1000);
}

function startGame() {
    addChatMessage('🎮 Simon Minecraft Spiel startet!', true);
    addChatMessage('🎯 Merkt euch die Block-Sequenz!', true);
    
    // Effet de démarrage
    const arena = document.querySelector('.arena-section');
    arena.style.boxShadow = '0 0 50px rgba(0, 255, 255, 0.8)';
    arena.style.transform = 'scale(1.02)';
    
    setTimeout(() => {
        arena.style.boxShadow = '';
        arena.style.transform = 'scale(1)';
        
        alert('🕹️ Simon Minecraft Spiel beginnt!\n\n🎯 Folge der Block-Sequenz!\n\n(Weiterleitung zum Spiel...)');
        // window.location.href = '/simon-minecraft-game.html';
    }, 2000);
}

// === SIMULATION ===

function simulatePlayerActivity() {
    console.log('🤖 Starte Multiplayer Simulation...');
    
    const joinTimes = [3000, 6000, 10000, 15000, 20000];
    
    joinTimes.forEach((delay, index) => {
        setTimeout(() => {
            if (Object.keys(players).length < maxPlayers) {
                const newPlayerId = Object.keys(players).length + 1;
                const nameIndex = newPlayerId - 1;
                const avatarId = (nameIndex % availableAvatars.length) + 1;
                
                addPlayer(newPlayerId, playerNames[nameIndex] || `Spieler${newPlayerId}`, avatarId);
                
                // Parfois devenir prêt
                if (Math.random() > 0.5) {
                    setTimeout(() => {
                        setPlayerReady(newPlayerId, true);
                        addChatMessage(`⚡ ${players[newPlayerId].name} ist bereit!`);
                    }, 2000 + Math.random() * 4000);
                }
            }
        }, delay);
    });
    
    // Départs occasionnels
    setTimeout(() => {
        setInterval(() => {
            const playerIds = Object.keys(players).filter(id => id != playerId);
            if (playerIds.length > 1 && Math.random() > 0.9) {
                const randomPlayerId = playerIds[Math.floor(Math.random() * playerIds.length)];
                removePlayer(parseInt(randomPlayerId));
            }
        }, 20000);
    }, 30000);
}

// === INTERFACE ET UTILITAIRES ===

function initializeInterface() {
    console.log('🎨 Initialisation de l\'interface...');
    
    generatePlayersGrid();
    setupEventListeners();
    updatePlayerCount();
    addChatMessage('🎮 Willkommen in der Minecraft Simon Arena!');
    
    console.log('✅ Interface initialisée');
}

function generatePlayersGrid() {
    const grid = document.getElementById('playersGrid');
    if (!grid) return;
    
    grid.innerHTML = '';
    
    for (let i = 1; i <= maxPlayers; i++) {
        const playerSlot = document.createElement('div');
        playerSlot.className = 'player-slot empty';
        playerSlot.id = `player-${i}`;
        playerSlot.onclick = () => invitePlayer(i);
        
        playerSlot.innerHTML = `
            <div class="empty-slot">
                <div class="join-icon">➕</div>
                <div>Slot ${i}</div>
                <div style="font-size: 6px; color: #888;">Klicken zum Einladen</div>
            </div>
        `;
        
        grid.appendChild(playerSlot);
    }
}

function setupEventListeners() {
    // Raccourcis clavier
    document.addEventListener('keydown', function(e) {
        switch(e.key.toLowerCase()) {
            case ' ':
            case 'enter':
                e.preventDefault();
                toggleReady();
                break;
            case 'escape':
                leaveLobby();
                break;
            case 'i':
                inviteRandomPlayer();
                break;
        }
    });
    
    // Gestion de la déconnexion
    window.addEventListener('beforeunload', function(e) {
        if (Object.keys(players).length > 1) {
            e.preventDefault();
            e.returnValue = 'D\'autres joueurs vous attendent. Voulez-vous vraiment quitter ?';
        }
    });
}

function addChatMessage(message, highlight = false) {
    const chatMessages = document.getElementById('chatMessages');
    if (!chatMessages) return;
    
    const timestamp = new Date().toLocaleTimeString('de-DE', { 
        hour: '2-digit', 
        minute: '2-digit',
        second: '2-digit'
    });
    
    const messageElement = document.createElement('div');
    messageElement.className = `system-message ${highlight ? 'highlight' : ''}`;
    messageElement.innerHTML = `
        <span class="message-time">[${timestamp}]</span>
        <span class="message-text">${message}</span>
    `;
    
    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
    // Limiter le nombre de messages
    const messages = chatMessages.querySelectorAll('.system-message');
    if (messages.length > 20) {
        messages[0].remove();
    }
    
    console.log(`💬 [${timestamp}] ${message}`);
}

// === EFFETS VISUELS ===

function createParticles() {
    const container = document.getElementById('floatingBlocks');
    if (!container) return;
    
    const colors = ['red', 'green', 'blue', 'yellow'];
    
    for (let i = 0; i < 4; i++) {
        const particle = document.createElement('div');
        particle.className = `floating-block block-${colors[i]}`;
        particle.style.left = Math.random() * 100 + '%';
        particle.style.animationDelay = (i * 2.5) + 's';
        particle.style.animationDuration = '10s';
        container.appendChild(particle);
    }
    
    console.log('🧱 Particules créées');
}

function createSuccessParticle(element) {
    const particle = document.createElement('div');
    particle.className = 'success-particle';
    particle.textContent = '✨';
    particle.style.position = 'absolute';
    particle.style.left = '50%';
    particle.style.top = '20%';
    particle.style.transform = 'translateX(-50%)';
    particle.style.zIndex = '1000';
    
    element.style.position = 'relative';
    element.appendChild(particle);
    
    setTimeout(() => {
        particle.remove();
    }, 1000);
}

// === MONITORING ===

function startMonitoring() {
    // Ping simulation
    setInterval(updatePing, 3000);
    
    // Polling des mises à jour du lobby depuis le backend
    setInterval(pollLobbyUpdates, 2000);
    
    // Messages d'aide occasionnels
    const tips = [
        '💡 Tipp: Konzentriere dich auf die Reihenfolge!',
        '🎯 Die Sequenz wird mit jedem Level länger',
        '⚡ Schnelligkeit bringt Bonuspunkte',
        '🏆 Der letzte Spieler gewinnt das Match',
        '🎮 Nutze die Tastatur: Leertaste = Bereit'
    ];
    
    setInterval(() => {
        if (Math.random() > 0.9) {
            const tip = tips[Math.floor(Math.random() * tips.length)];
            addChatMessage(tip);
        }
    }, 30000);
    
    console.log('📊 Monitoring gestartet');
}

/**
 * Polling des mises à jour du lobby depuis le backend
 */
async function pollLobbyUpdates() {
    try {
        const response = await fetch(`${CONFIG.BACKEND_URL}/api/session/info`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const sessionData = await response.json();
            
            if (sessionData.success && sessionData.session) {
                console.log('📡 Session update received:', sessionData.session);
                updateLobbyFromBackend(sessionData.session);
            }
        }
    } catch (error) {
        console.error('❌ Error polling lobby updates:', error);
    }
}

/**
 * Mettre à jour le lobby avec les données du backend
 */
function updateLobbyFromBackend(sessionInfo) {
    // Vider la liste des joueurs existante
    const playersContainer = document.getElementById('playersList');
    if (playersContainer) {
        playersContainer.innerHTML = '';
    }
    
    // Ajouter tous les joueurs du backend
    if (sessionInfo.players && Array.isArray(sessionInfo.players)) {
        sessionInfo.players.forEach(player => {
            const isCurrentUser = player.playerId === getCurrentUser()?.playerId;
            const isHost = player.joinOrder === 1; // Le premier joueur est l'hôte
            
            addPlayer(
                player.playerId,
                player.username,
                player.avatarId,
                isHost,
                isCurrentUser,
                player.status,
                player.controllerId
            );
        });
        
        console.log(`✅ Lobby updated with ${sessionInfo.players.length} players from backend`);
    }
    
    // Mettre à jour les statistiques du lobby
    updateLobbyStats(sessionInfo);
}

/**
 * Mettre à jour les statistiques du lobby
 */
function updateLobbyStats(sessionInfo) {
    const playerCount = sessionInfo.playerCount || 0;
    const maxPlayers = sessionInfo.maxPlayers || 8;
    
    // Mettre à jour l'affichage du nombre de joueurs
    const playerCountElement = document.getElementById('playerCount');
    if (playerCountElement) {
        playerCountElement.textContent = `${playerCount}/${maxPlayers}`;
    }
    
    // Mettre à jour le statut du lobby
    const lobbyStatusElement = document.getElementById('lobbyStatus');
    if (lobbyStatusElement) {
        if (playerCount >= 2) {
            lobbyStatusElement.textContent = 'Ready to start';
            lobbyStatusElement.className = 'status-value status-ready';
        } else {
            lobbyStatusElement.textContent = 'Waiting for players';
            lobbyStatusElement.className = 'status-value status-waiting';
        }
    }
}

function updatePing() {
    const pingElement = document.getElementById('pingDisplay');
    if (!pingElement) return;
    
    const ping = Math.floor(Math.random() * 80) + 10;
    pingElement.textContent = `${ping}ms`;
    pingElement.className = 'status-value ' + (
        ping < 30 ? 'ping-good' : 
        ping < 60 ? 'ping-medium' : 
        'ping-bad'
    );
}

function generateInviteCode() {
    return Math.random().toString(36).substr(2, 8).toUpperCase();
}

// === FONCTIONS GLOBALES ===
window.toggleReady = toggleReady;
window.inviteRandomPlayer = inviteRandomPlayer;
window.leaveLobby = leaveLobby;
window.goBack = goBack;

console.log('🕹️ Lobby Simon JavaScript chargé avec backend integration!');
console.log('⌨️ Raccourcis: Leertaste/Enter = Bereit, Esc = Verlassen, I = Einladen');
console.log('🧱 Prêt pour Multiplayer Action avec avatars backend!');