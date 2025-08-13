let players = [];
let lobbyState = 'waiting'; // 'waiting' or 'playing'
let currentEditingPlayer = null;
let mqttClient = null; // Nouveau: client MQTT pour le lobby
let pollingInterval = null; // ✅ NEW: Reference to polling to be able to stop it
let isGameStarting = false; // ✅ NEW: Flag to check if the game has started
// ✅ NEW: Backend configuration for name editing
const CONFIG = {
    BACKEND_URL: '', // Sera rempli automatiquement
    API_ENDPOINTS: {
        updateUsername: '/api/player/username',
        getPlayer: '/api/player/',
        updatePlayer: '/api/player/update'
    },
    STORAGE_KEYS: {
        USER: 'simon_user'
    }
};

// ✅ SIMPLIFIED: Basic error messages
const ERROR_MESSAGES = {
    EMPTY_FIELDS: 'Bitte füllen Sie alle Felder aus',
    NAME_TOO_SHORT: 'Der Name muss mindestens 3 Zeichen lang sein',
    NAME_TOO_LONG: 'Der Name darf maximal 15 Zeichen lang sein',
    NETWORK_ERROR: 'Netzwerkfehler. Bitte versuchen Sie es später erneut'
};

// ✅ NEW: Success messages in German
const SUCCESS_MESSAGES = {
    USERNAME_UPDATED: 'Benutzername erfolgreich aktualisiert!',
    PLAYER_UPDATED: 'Spieler erfolgreich aktualisiert!'
};

// ✅ NEW: Avatar configuration with real files (like in home.js)
const avatarOptions = [
    { id: 1, name: 'Avatar 1', class: 'avatar-1' },
    { id: 2, name: 'Avatar 2', class: 'avatar-2' },
    { id: 3, name: 'Avatar 3', class: 'avatar-3' },
    { id: 4, name: 'Avatar 4', class: 'avatar-4' },
    { id: 5, name: 'Avatar 5', class: 'avatar-5' },
    { id: 6, name: 'Avatar 6', class: 'avatar-6' },
    { id: 7, name: 'Avatar 7', class: 'avatar-7' },
    { id: 8, name: 'Avatar 8', class: 'avatar-8' },
    { id: 9, name: 'Avatar 9', class: 'avatar-9' }
];

let highScores = [
    { rank: 1, player: 'SimonMaster', score: 2450, round: 12, time: '04:32' },
    { rank: 2, player: 'GamerPro', score: 2180, round: 11, time: '03:58' },
    { rank: 3, player: 'ColorKing', score: 1950, round: 10, time: '03:24' },
    { rank: 4, player: 'PatternMaster', score: 1750, round: 9, time: '02:45' },
    { rank: 5, player: 'MemoryChamp', score: 1580, round: 8, time: '02:18' },
    { rank: 6, player: 'QuickFinger', score: 1420, round: 8, time: '02:01' },
    { rank: 7, player: 'Player1', score: 1250, round: 7, time: '01:45' },
    { rank: 8, player: 'FlashReflx', score: 1180, round: 7, time: '01:38' },
    { rank: 9, player: 'ButtonBasher', score: 980, round: 6, time: '01:22' },
    { rank: 10, player: 'NewbieGamer', score: 850, round: 5, time: '01:15' }
];

document.addEventListener('DOMContentLoaded', function() {
    initializeLobby();
    initializeParticles();
    initializeMQTTConnection(); // Nouveau: initialiser MQTT
    loadPlayersFromServer(); // Nouveau: charger les joueurs depuis le serveur
    
    // Démarrer le polling périodique
    startPeriodicPolling();
    
    // Attendre un peu avant de configurer les événements pour s'assurer que toutes les fonctions sont définies
    setTimeout(() => {
        setupEventListeners();
        setupNameValidation(); // ✅ NEW: Initialize name validation
        document.body.classList.add('loaded');
    }, 100);
});

function initializeLobby() {
    console.log('🎮 Lobby initialized');
    
    // Initialiser avec une liste vide - les joueurs seront chargés depuis le serveur
    players = [];
    
    updatePlayersDisplay();
    updateLobbyStatus();
}

// ✅ NEW: Utility functions for user management
function getCurrentUser() {
    const userData = localStorage.getItem(CONFIG.STORAGE_KEYS.USER);
    return userData ? JSON.parse(userData) : null;
}

function isUserLoggedIn() {
    const user = getCurrentUser();
    return user && user.token;
}

function getBackendUrl() {
    // Détecter automatiquement l'URL du backend
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'http://localhost:8080';
    } else {
        // En production, utiliser la même origine
        return window.location.origin;
    }
}

// ✅ NEW: Function to display styled messages
function showMessage(message, type = 'info') {
    const messageDiv = document.createElement('div');
    
    let bgColor = 'linear-gradient(135deg, #00ffff, #0099cc)';
    if (type === 'success') bgColor = 'linear-gradient(135deg, #33ff33, #00cc00)';
    if (type === 'error') bgColor = 'linear-gradient(135deg, #ff3333, #cc0000)';
    if (type === 'warning') bgColor = 'linear-gradient(135deg, #ffaa00, #ff8800)';
    
    messageDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${bgColor};
        color: white;
        padding: 15px 20px;
        border-radius: 8px;
        font-family: var(--font-tech);
        font-size: 12px;
        z-index: 1000;
        animation: slideIn 0.3s ease-out;
        box-shadow: 0 0 20px rgba(0, 255, 255, 0.5);
        max-width: 300px;
        word-wrap: break-word;
    `;
    messageDiv.textContent = message;
    
    document.body.appendChild(messageDiv);
    
    setTimeout(() => {
        messageDiv.style.animation = 'slideOut 0.3s ease-out forwards';
        setTimeout(() => {
            if (document.body.contains(messageDiv)) {
                document.body.removeChild(messageDiv);
            }
        }, 300);
    }, 3000);
}

function initializeParticles() {
    const container = document.getElementById('particlesContainer');
    const colors = ['red', 'green', 'blue', 'yellow'];
    
    for (let i = 0; i < 20; i++) {
        const particle = document.createElement('div');
        particle.className = `particle ${colors[Math.floor(Math.random() * colors.length)]}`;
        particle.style.left = Math.random() * 100 + '%';
        particle.style.animationDelay = Math.random() * 8 + 's';
        particle.style.animationDuration = (6 + Math.random() * 4) + 's';
        container.appendChild(particle);
    }
}

// ==================== CONNEXION MQTT LOBBY ====================

function initializeMQTTConnection() {
    // Vérifier si MQTT est disponible
    if (typeof mqtt === 'undefined') {
        console.warn('⚠️ MQTT library not available, using HTTP polling only');
        return;
    }
    
    try {
        // Utiliser les variables d'environnement si disponibles
        let brokerUrl;
        if (typeof window.__ENV__ !== 'undefined') {
            brokerUrl = `ws://${window.__ENV__.MQTT_BROKER_URL}:${window.__ENV__.MQTT_BROKER_PORT}`;
        } else {
            brokerUrl = 'ws://localhost:9001'; // Fallback
        }
        
        console.log(`🔌 Connecting to MQTT broker: ${brokerUrl}`);
        
        mqttClient = mqtt.connect(brokerUrl, {
            clientId: 'lobby-' + Math.random().toString(36).substring(2, 8),
            clean: true,
            reconnectPeriod: 5000,
            connectTimeout: 10000
        });
        
        mqttClient.on('connect', () => {
            console.log('✅ Lobby connected to MQTT broker');
            
            // S'abonner aux mises à jour des joueurs
            mqttClient.subscribe('group-53/lobby/players', (err) => {
                if (err) {
                    console.error('❌ Failed to subscribe to player updates:', err);
                } else {
                    console.log('📡 Subscribed to player updates');
                }
            });
            
            // S'abonner aux mises à jour du statut du lobby
            mqttClient.subscribe('group-53/lobby/status', (err) => {
                if (err) {
                    console.error('❌ Failed to subscribe to lobby status:', err);
                } else {
                    console.log('📡 Subscribed to lobby status');
                }
            });
            
            // ✅ NOUVEAU : S'abonner aux mises à jour des données des contrôleurs
            mqttClient.subscribe('group-53/lobby/controller-data', (err) => {
                if (err) {
                    console.error('❌ Failed to subscribe to controller data updates:', err);
                } else {
                    console.log('📡 Subscribed to controller data updates');
                }
            });
        });
        
        mqttClient.on('message', (topic, message) => {
            if (topic === 'group-53/lobby/players') {
                handlePlayerUpdate(message.toString());
            } else if (topic === 'group-53/lobby/status') {
                handleLobbyStatusUpdate(message.toString());
            } else if (topic === 'group-53/lobby/controller-data') {
                handleControllerDataUpdate(message.toString());
            }
        });
        
        mqttClient.on('error', (error) => {
            console.error('❌ Lobby MQTT Error:', error);
        });
        
        mqttClient.on('close', () => {
            console.log('⚠️ Lobby MQTT connection closed');
        });
        
    } catch (error) {
        console.error('❌ Failed to initialize MQTT connection:', error);
    }
}

function handlePlayerUpdate(message) {
    try {
        console.log('📡 Received MQTT player update:', message);
        
        const data = JSON.parse(message);
        
        console.log('📡 Parsed MQTT data:', JSON.stringify(data, null, 2));
        
        if (data.type === 'player_list_update' && data.players) {
            console.log('📡 Processing MQTT player list update:', data.players);
            
            // Mettre à jour la liste des joueurs
            players = data.players.map(player => {
                const avatarIndex = (player.avatarId - 1) % avatarOptions.length;
                const avatar = avatarOptions[avatarIndex];
                
                const mappedPlayer = {
                    ...player,
                    avatar: avatar
                };
                
                console.log(`📡 MQTT mapped player: ${mappedPlayer.username}, status: "${mappedPlayer.status}"`);
                
                return mappedPlayer;
            });
            
            updatePlayersDisplay();
            updateLobbyStatus();
            
            // Afficher une notification si de nouveaux joueurs sont connectés
            if (data.players.length > 0) {
                showNotification(`${data.players.length} player(s) in lobby`, 'info');
            }
        } else {
            console.log('📡 MQTT message not a player list update:', data);
        }
    } catch (error) {
        console.error('❌ Error parsing player update:', error);
    }
}

function handleLobbyStatusUpdate(message) {
    try {
        const data = JSON.parse(message);
        
        if (data.status) {
            lobbyState = data.status;
            updateLobbyStatus();
            console.log('📡 Lobby status updated:', data.status);
        }
    } catch (error) {
        console.error('❌ Error parsing lobby status update:', error);
    }
}

// ✅ NOUVEAU : Gère les mises à jour des données des contrôleurs
function handleControllerDataUpdate(message) {
    try {
        console.log('📡 Received MQTT controller data update:', message);
        
        const data = JSON.parse(message);
        
        if (data.type === 'controller_data_update' && data.controllers) {
            console.log('📡 Processing controller data update:', data.controllers);
            
            // Mettre à jour les données des joueurs avec les informations des contrôleurs
            updatePlayersWithControllerData(data.controllers);
            
            // Afficher une notification
            showNotification(`Controller data updated for round ${data.round}`, 'info');
        }
    } catch (error) {
        console.error('❌ Error parsing controller data update:', error);
    }
}

// ✅ NOUVEAU : Met à jour les données des joueurs avec les informations des contrôleurs
function updatePlayersWithControllerData(controllerDataArray) {
    console.log('📡 Updating players with controller data:', controllerDataArray);
    
    for (const controllerData of controllerDataArray) {
        const playerIndex = players.findIndex(p => p.controllerId === controllerData.controllerId);
        
        if (playerIndex !== -1) {
            // Mettre à jour les données du joueur avec les informations du contrôleur
            const updatedPlayer = {
                ...players[playerIndex],
                totalMoves: controllerData.totalMoves || 0,
                time: formatTime(controllerData.totalGameTime || 0),
                round: controllerData.completedSequences || 0,
                score: controllerData.finalScore || 0,
                status: controllerData.isEliminated ? 'eliminated' : 
                        controllerData.isActive ? 'active' : 'waiting'
            };
            
            players[playerIndex] = updatedPlayer;
            
            console.log(`📡 Updated player ${updatedPlayer.name || updatedPlayer.username} with controller data:`, {
                controllerId: controllerData.controllerId,
                totalMoves: updatedPlayer.totalMoves,
                time: updatedPlayer.time,
                round: updatedPlayer.round,
                score: updatedPlayer.score,
                status: updatedPlayer.status
            });
        } else {
            console.warn(`⚠️ Player with controller ${controllerData.controllerId} not found in lobby`);
        }
    }
    
    // Mettre à jour l'affichage
    updatePlayersDisplay();
    
    // Afficher une notification
    showNotification(`Updated ${controllerDataArray.length} player(s) with game data`, 'success');
}

// ✅ NOUVEAU : Formate le temps en millisecondes vers MM:SS
function formatTime(milliseconds) {
    if (!milliseconds || milliseconds === 0) return '00:00';
    
    const totalSeconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

// ==================== CHARGEMENT DES JOUEURS ====================

// ✅ NOUVEAU : Charge les données des contrôleurs depuis l'API
async function loadControllerDataFromServer() {
    try {
        const response = await fetch('/api/game/controller-data');
        
        if (response.ok) {
            const data = await response.json();
            
            console.log('📡 Controller data from server:', JSON.stringify(data, null, 2));
            
            if (data.success && data.controllers) {
                updatePlayersWithControllerData(data.controllers);
                console.log(`📡 Loaded controller data for ${data.controllers.length} controllers`);
            } else {
                console.warn('📡 No valid controller data received:', data);
            }
        } else {
            console.warn('Failed to load controller data from server:', response.status);
        }
    } catch (error) {
        console.error('Error loading controller data from server:', error);
    }
}

async function loadPlayersFromServer() {
    // ✅ NEW: Don't reload if in edit mode
    if (currentEditingPlayer) {
        console.log('📡 Skipping server reload - player being edited');
        return;
    }
    
    try {
        const response = await fetch('/api/session/info');
        
        if (response.ok) {
            const data = await response.json();
            
            console.log('📡 Raw session data from server:', JSON.stringify(data, null, 2));
            
            if (data.success && data.session && data.session.players) {
                console.log('📡 Processing players from server:', data.session.players);
                
                players = data.session.players.map(player => {
                    // Mapper l'avatarId numérique vers un avatar
                    const avatarIndex = (player.avatarId - 1) % avatarOptions.length;
                    const avatar = avatarOptions[avatarIndex];
                    
                    const mappedPlayer = {
                        ...player,
                        name: player.username, // Le backend envoie 'username', pas 'name'
                        avatar: avatar
                    };
                    
                    // ✅ DETAILED DEBUG: Display all properties
                    console.log(`📡 Mapped player:`, {
                        originalUsername: player.username,
                        mappedName: mappedPlayer.name,
                        status: mappedPlayer.status,
                        controllerId: mappedPlayer.controllerId,
                        playerId: mappedPlayer.playerId
                    });
                    
                    return mappedPlayer;
                });
                
                updatePlayersDisplay();
                updateLobbyStatus();
                
                console.log(`📡 Loaded ${players.length} players from server:`, players);
            } else {
                console.warn('📡 No valid session data received:', data);
            }
        } else {
            console.warn('Failed to load players from server:', response.status);
        }
    } catch (error) {
        console.error('Error loading players from server:', error);
    }
}

// ==================== POLLING PÉRIODIQUE ====================

function startPeriodicPolling() {
    // Polling toutes les 2 secondes pour récupérer les mises à jour du lobby
    pollingInterval = setInterval(() => {
        loadPlayersFromServer();
        // ✅ NOUVEAU : Charger aussi les données des contrôleurs
        loadControllerDataFromServer();
    }, 2000);
    
    console.log('📡 Started periodic polling for lobby updates and controller data');
}

// ✅ NEW: Stop polling during editing
function stopPeriodicPolling() {
    if (pollingInterval) {
        clearInterval(pollingInterval);
        pollingInterval = null;
        console.log('📡 Stopped periodic polling (editing mode)');
    }
}

// ✅ NEW: Restart polling after editing
function restartPeriodicPolling() {
    if (!pollingInterval) {
        startPeriodicPolling();
        console.log('📡 Restarted periodic polling');
    }
}

function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.classList.add('show');
    }, 100);
    
    setTimeout(() => {
        notification.classList.remove('show');
        setTimeout(() => {
            if (document.body.contains(notification)) {
                document.body.removeChild(notification);
            }
        }, 300);
    }, 3000);
}

function setupEventListeners() {
    document.getElementById('refreshBtn').addEventListener('click', function() {
        console.log('Refreshing players...');
        refreshPlayers();
    });
    
    document.getElementById('startGameBtn').addEventListener('click', function() {
        // Protection contre les doubles clics
        if (isGameStarting) {
            console.log('🚫 Game already starting, ignoring duplicate click');
            return;
        }
        
        console.log('🎮 Start Game button clicked!');
        
        // Désactiver le bouton immédiatement
        this.disabled = true;
        isGameStarting = true;
        
        // ✅ NOUVEAU : Désactiver aussi visuellement
        this.textContent = 'Starting...';
        this.style.opacity = '0.6';
        
        if (typeof startGame === 'function') {
            console.log('🎮 Calling startGame function...');
            startGame();
        } else {
            console.error('❌ startGame function not found!');
            showMessage('Error: startGame function not available', 'error');
            this.disabled = false;
            this.textContent = 'Start Game';
            this.style.opacity = '1';
            isGameStarting = false;
        }
        
        // Réactiver après 5 secondes (plus long pour éviter les problèmes)
        setTimeout(() => {
            this.disabled = false;
            this.textContent = 'Start Game';
            this.style.opacity = '1';
            isGameStarting = false;
        }, 5000);
    });
    
    
    document.getElementById('backBtn').addEventListener('click', function() {
        console.log('Going back to login...');
        goBackToLogin();
    });
    
    document.getElementById('highscoreBtn').addEventListener('click', function() {
        console.log('Opening high score popup...');
        showHighScorePopup();
    });
    
    document.getElementById('closePopupBtn').addEventListener('click', function() {
        hideHighScorePopup();
    });
    
    document.getElementById('popupOverlay').addEventListener('click', function() {
        hideHighScorePopup();
    });
    
    document.getElementById('clearScoresBtn').addEventListener('click', function() {
        clearHighScores();
    });
    
    // Edit player popup events
    document.getElementById('closeEditPopupBtn').addEventListener('click', function() {
        hideEditPlayerPopup();
    });
    
    document.getElementById('editPopupOverlay').addEventListener('click', function() {
        hideEditPlayerPopup();
    });
    
    document.getElementById('cancelEditBtn').addEventListener('click', function() {
        hideEditPlayerPopup();
    });
    
    document.getElementById('saveEditBtn').addEventListener('click', function() {
        console.log('🔘 Bouton SAVE cliqué !');
        console.log('🎯 Fonction savePlayerChanges appelée');
        savePlayerChanges();
    });
}

function updatePlayersDisplay() {
    const tableBody = document.getElementById('playersTableBody');
    const emptyLobby = document.getElementById('emptyLobby');
    const playerCount = document.getElementById('playerCount');
    const table = document.querySelector('.table-container');
    
    // Update player count
    playerCount.textContent = players.length;
    
    // ✅ DEBUG: Display player state before display
    console.log('🎯 updatePlayersDisplay - État des joueurs:', players.map(p => ({
        name: p.name,
        username: p.username,
        controllerId: p.controllerId
    })));
    
    if (players.length === 0) {
        table.style.display = 'none';
        emptyLobby.style.display = 'block';
        return;
    }
    
    table.style.display = 'block';
    emptyLobby.style.display = 'none';
    
    // Clear existing rows
    tableBody.innerHTML = '';
    
    // Add player rows
    players.forEach(player => {
        const row = createPlayerRow(player);
        tableBody.appendChild(row);
    });
    
    updateLobbyStatus();
}

function updateLobbyStatus() {
    const statusElement = document.getElementById('lobbyStatus');
    const statusIndicator = statusElement.querySelector('.status-indicator');
    
    if (lobbyState === 'playing') {
        statusIndicator.className = 'status-indicator playing-status';
        statusIndicator.innerHTML = `
            <span class="status-dot"></span>
            Game in Progress
        `;
    } else {
        statusIndicator.className = 'status-indicator waiting-status';
        statusIndicator.innerHTML = `
            <span class="status-dot"></span>
            Waiting for Players
        `;
    }
}

function setLobbyState(state) {
    lobbyState = state;
    updateLobbyStatus();
    console.log('Lobby state changed to:', state);
}

function createPlayerRow(player) {
    const row = document.createElement('tr');
    
    const statusClass = getStatusClass(player.status);
    const statusText = getStatusText(player.status);
    
    // Utiliser le bon nom de propriété (name ou username)
    const playerName = player.name || player.username || 'Unknown Player';
    
    // ✅ DEBUG: Display what is used for display
    console.log('🎨 createPlayerRow - Données du joueur:', {
        playerName: playerName,
        playerNameSource: player.name ? 'name' : 'username',
        originalName: player.name,
        originalUsername: player.username,
        controllerId: player.controllerId
    });
    
    row.innerHTML = `
        <td>
            <div class="player-profile">
                <div class="player-avatar">
                    <img src="${getBackendUrl()}/api/avatars/${player.avatarId || 1}" 
                         alt="Avatar ${player.avatarId || 1}" 
                         class="avatar-image"
                         onerror="this.src='${getBackendUrl()}/api/avatars/1'; console.warn('Avatar ${player.avatarId || 1} not found, using default');" />
                </div>
                <span class="player-name">${playerName}</span>
            </div>
        </td>
        <td><span class="controller-id">${player.controllerId || 'N/A'}</span></td>
        <td>${player.totalMoves || 0}</td>
        <td>${player.time || '00:00'}</td>
        <td>${player.round || 0}</td>
        <td>${player.score || 0}</td>
        <td>
            <span class="status-indicator ${statusClass}">
                <span class="status-dot"></span>
                ${statusText}
            </span>
        </td>
        <td>
            <div class="action-buttons">
                <button class="action-btn edit-btn" onclick="editPlayer('${player.controllerId}')">
                    ✏️
                </button>
                <button class="action-btn kick-btn" onclick="kickPlayer('${player.controllerId}', '${playerName}')">
                    🗑️
                </button>
            </div>
        </td>
    `;
    
    return row;
}

function getStatusClass(status) {
    switch (status?.toLowerCase()) {
        case 'ready': return 'status-ready';
        case 'waiting': return 'status-waiting';
        case 'active': return 'status-active';
        case 'eliminated': return 'status-eliminated';
        case 'winner': return 'status-winner';
        case 'offline': return 'status-offline';
        default: return 'status-waiting';
    }
}

function getStatusText(status) {
    switch (status?.toLowerCase()) {
        case 'ready': return 'Ready';
        case 'waiting': return 'Waiting';
        case 'active': return 'Active';
        case 'eliminated': return 'Eliminated';
        case 'winner': return 'Winner!';
        case 'offline': return 'Offline';
        default: return 'Unknown';
    }
}

function addPlayer(playerData) {
    // Assign default avatar if not provided
    if (!playerData.avatar) {
        playerData.avatar = avatarOptions[Math.floor(Math.random() * avatarOptions.length)];
    }
    
    players.push(playerData);
    updatePlayersDisplay();
    console.log('Player added:', playerData.name);
}

function removePlayer(controllerId) {
    players = players.filter(player => player.controllerId !== controllerId);
    updatePlayersDisplay();
    console.log('Player removed:', controllerId);
}

function updatePlayer(controllerId, updates) {
    const playerIndex = players.findIndex(player => player.controllerId === controllerId);
    if (playerIndex !== -1) {
        players[playerIndex] = { ...players[playerIndex], ...updates };
        updatePlayersDisplay();
        console.log('Player updated:', controllerId, updates);
    }
}

function editPlayer(controllerId) {
    const player = players.find(p => p.controllerId === controllerId);
    if (!player) {
        showMessage('Player not found!', 'error');
        return;
    }
    
    // ✅ SIMPLIFIED: No permission check, direct editing
    console.log('✏️ Édition du joueur:', player.name, 'via contrôleur:', player.controllerId);
    
    // ✅ NEW: Stop polling during editing
    stopPeriodicPolling();
    
    currentEditingPlayer = player;
    showEditPlayerPopup(player);
}

function showEditPlayerPopup(player) {
    const popup = document.getElementById('editPlayerPopup');
    const nameInput = document.getElementById('editPlayerName');
    const avatarSelection = document.getElementById('avatarSelection');
    
    // ✅ NEW: Display with real avatars (like in home.js)
    const playerInfo = popup.querySelector('.player-info');
    if (playerInfo) {
        playerInfo.innerHTML = `
            <div class="current-player-display">
                <div class="current-avatar">
                    <img src="${getBackendUrl()}/api/avatars/${player.avatarId || 1}" 
                         alt="Avatar ${player.avatarId || 1}" 
                         class="avatar-image"
                         onerror="this.src='${getBackendUrl()}/api/avatars/1';" />
                </div>
                <div class="current-details">
                    <div class="current-name">${player.name}</div>
                </div>
            </div>
        `;
    }
    
    // Set current name
    nameInput.value = player.name;
    
    // ✅ NEW: Generate avatar options with real files (like in home.js)
    avatarSelection.innerHTML = '';
    avatarOptions.forEach(avatar => {
        const avatarDiv = document.createElement('div');
        avatarDiv.className = 'avatar-option';
        avatarDiv.dataset.avatarId = avatar.id;
        
        // ✅ NOUVEAU : Utiliser les vrais fichiers d'avatar
        const avatarImageUrl = `${getBackendUrl()}/api/avatars/${avatar.id}`;
        avatarDiv.innerHTML = `
            <img src="${avatarImageUrl}" 
                 alt="${avatar.name}" 
                 class="avatar-image"
                 onerror="this.style.border='2px solid red'; console.error('❌ Erreur image avatar ${avatar.id}:', this.src);" />
            <div class="selection-check">✓</div>
        `;
        
        // Mark current avatar as selected
        if (player.avatarId === avatar.id) {
            avatarDiv.classList.add('selected');
        }
        
        avatarDiv.addEventListener('click', function() {
            // Remove selected class from all avatars
            document.querySelectorAll('.avatar-option').forEach(opt => {
                opt.classList.remove('selected');
            });
            // Add selected class to clicked avatar
            this.classList.add('selected');
        });
        
        avatarSelection.appendChild(avatarDiv);
    });
    
    popup.style.display = 'flex';
    nameInput.focus();
    
    // Prevent body scroll when popup is open
    document.body.style.overflow = 'hidden';
    
    // ✅ NOUVEAU : Log pour debug
    console.log('✏️ Popup d\'édition ouvert pour:', player.name, 'avec avatar:', player.avatar.id);
}

// ✅ SIMPLIFIÉ : Validation basique du nom du joueur (comme dans home.js)
function setupNameValidation() {
    const nameInput = document.getElementById('editPlayerName');
    if (!nameInput) return;
    
    nameInput.addEventListener('input', function() {
        const name = this.value.trim();
        const saveBtn = document.getElementById('saveEditBtn');
        
        if (!saveBtn) return;
        
        // ✅ SIMPLIFIÉ : Validation basique comme dans home.js
        if (name.length >= 3 && name.length <= 15) {
            saveBtn.disabled = false;
        } else {
            saveBtn.disabled = true;
        }
    });
}

function hideEditPlayerPopup() {
    const popup = document.getElementById('editPlayerPopup');
    popup.style.display = 'none';
    currentEditingPlayer = null;
    
    // ✅ NOUVEAU : Redémarrer le polling après l'édition
    restartPeriodicPolling();
    
    // Restore body scroll
    document.body.style.overflow = 'auto';
}

async function savePlayerChanges() {
    if (!currentEditingPlayer) {
        showMessage('No player being edited!', 'error');
        return;
    }
    
    const nameInput = document.getElementById('editPlayerName');
    const selectedAvatar = document.querySelector('.avatar-option.selected');
    
    const newName = nameInput.value.trim();
    
    // ✅ NOUVEAU : Validation améliorée avec messages en allemand
    if (!newName) {
        showMessage(ERROR_MESSAGES.EMPTY_FIELDS, 'error');
        nameInput.focus();
        return;
    }
    
    if (newName.length < 3) {
        showMessage(ERROR_MESSAGES.NAME_TOO_SHORT, 'error');
        nameInput.focus();
        return;
    }
    
    if (newName.length > 15) {
        showMessage(ERROR_MESSAGES.NAME_TOO_LONG, 'error');
        nameInput.focus();
        return;
    }
    
    // ✅ SUPPRIMÉ : Vérification du nom déjà pris (comme dans home.js)
    // Permettre les noms dupliqués pour simplifier
    
    if (!selectedAvatar) {
        showMessage('Please select an avatar!', 'error');
        return;
    }
    
    // ✅ CORRIGÉ : Get selected avatar data avec conversion en nombre
    const selectedAvatarId = parseInt(selectedAvatar.dataset.avatarId);
    console.log('🎨 Avatar sélectionné ID:', selectedAvatarId, 'Type:', typeof selectedAvatarId);
    
    const newAvatar = avatarOptions.find(avatar => avatar.id === selectedAvatarId);
    console.log('🎨 Avatar trouvé:', newAvatar);
    
    if (!newAvatar) {
        showMessage('Avatar invalide sélectionné!', 'error');
        return;
    }
    
    // ✅ NOUVEAU : Tentative de mise à jour via l'API backend
    try {
        console.log('🎯 Début sauvegarde nom joueur:', newName);
        console.log('👤 Joueur en cours d\'édition:', currentEditingPlayer);
        
        // ✅ SIMPLIFIÉ : Mise à jour directe sans vérifications complexes
        console.log('🎮 Mise à jour du joueur:', currentEditingPlayer.controllerId);
        
        // ✅ CORRIGÉ : Utiliser la même approche que home.js avec playerId
        const backendUrl = getBackendUrl();
        console.log('📡 Envoi de la requête PUT...');
        console.log('🔗 URL:', `${backendUrl}${CONFIG.API_ENDPOINTS.updateUsername}`);
        
        // ✅ DEBUG : Afficher la structure complète du joueur
        console.log('🔍 Structure complète du joueur:', currentEditingPlayer);
        
        // ✅ CORRIGÉ : Utiliser playerId ou PID selon ce qui est disponible
        const playerId = currentEditingPlayer.playerId || currentEditingPlayer.PID || currentEditingPlayer.id;
        if (!playerId) {
            throw new Error('Aucun playerId trouvé pour ce joueur');
        }
        
        console.log('📦 Données:', {
            playerId: playerId,
            newUsername: newName
        });
        
        // Appel API PUT /api/player/username (même route que home.js)
        const response = await fetch(`${backendUrl}${CONFIG.API_ENDPOINTS.updateUsername}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                playerId: playerId,
                newUsername: newName
            })
        });
        
        console.log('📡 Réponse status:', response.status);
        console.log('📡 Réponse OK:', response.ok);
        
        if (!response.ok) {
            throw new Error(`Erreur ${response.status}: ${response.statusText}`);
        }
        
        const result = await response.json();
        console.log('📨 Réponse reçue:', result);
        
        // Vérifier si la mise à jour a réussi
        if (result.message && result.message.includes("successfully") || result.newUsername) {
            console.log('✅ Mise à jour réussie via API');
            updatePlayerLocally(newName, newAvatar);
            showMessage(SUCCESS_MESSAGES.USERNAME_UPDATED, 'success');
            
            // ✅ NOUVEAU : Envoyer la mise à jour au contrôleur via MQTT
            sendPlayerUpdateToController(currentEditingPlayer.controllerId, {
                name: newName,
                avatar: newAvatar
            });
            
        } else {
            console.log('❌ Mise à jour échouée:', result);
            showMessage('Name bereits vergeben oder Spieler nicht gefunden!', 'error');
        }
        
    } catch (error) {
        console.error('❌ Erreur lors de la sauvegarde du nom:', error);
        
        // Fallback : mise à jour locale en cas d'erreur
        console.log('🔄 Fallback: mise à jour locale en cas d\'erreur');
        updatePlayerLocally(newName, newAvatar);
        showMessage(ERROR_MESSAGES.NETWORK_ERROR, 'error');
    } finally {
        // ✅ NOUVEAU : Toujours redémarrer le polling, même en cas d'erreur
        restartPeriodicPolling();
    }
}

// ✅ NOUVEAU : Fonction pour mettre à jour le joueur localement
function updatePlayerLocally(newName, newAvatar) {
    // ✅ CORRIGÉ : Vérifier que newAvatar existe
    if (!newAvatar) {
        console.error('❌ newAvatar est undefined dans updatePlayerLocally');
        showMessage('Erreur: Avatar invalide', 'error');
        return;
    }
    
    // Mettre à jour les données du joueur
    const playerIndex = players.findIndex(p => p.controllerId === currentEditingPlayer.controllerId);
    if (playerIndex !== -1) {
        players[playerIndex].name = newName;
        players[playerIndex].avatarId = newAvatar.id; // ✅ CORRIGÉ : Utiliser avatarId
        
        // Mettre à jour l'affichage
        updatePlayersDisplay();
        
        // ✅ NOUVEAU : Redémarrer le polling après la mise à jour
        restartPeriodicPolling();
        
        // Fermer le popup
        hideEditPlayerPopup();
        
        console.log('✅ Joueur mis à jour localement:', currentEditingPlayer.controllerId, {
            name: newName,
            avatarId: newAvatar.id
        });
    }
}

function refreshPlayers() {
    showMessage('Refreshing players...', 'info');
    
    // Simulate refresh - replace with real logic
    setTimeout(() => {
        updatePlayersDisplay();
        showMessage('Players refreshed!', 'success');
    }, 1000);
}

async function startGame() {
    console.log('🎮 ===== startGame() function called =====');
    
    // Forcer une actualisation des données avant de vérifier
    console.log('🎮 Forcing data refresh before game start...');
    await loadPlayersFromServer();
    
    // Debug: Afficher les statuts de tous les joueurs
    console.log('🎮 Players status check:', players.map(p => ({
        name: p.name || p.username,
        status: p.status,
        statusType: typeof p.status,
        controllerId: p.controllerId
    })));
    
    // Debug: Afficher les données brutes des joueurs
    console.log('🎮 Raw players data:', JSON.stringify(players, null, 2));
    
    // Vérifier que tous les joueurs sont ready (gérer les majuscules/minuscules)
    const readyPlayers = players.filter(player => {
        const status = player.status?.toString().toLowerCase().trim();
        return status === 'ready';
    });
    const totalPlayers = players.length;
    
    console.log(`🎮 Ready players: ${readyPlayers.length}/${totalPlayers}`);
    
    if (totalPlayers === 0) {
        showMessage('No players in lobby!', 'error');
        return;
    }
    
    if (readyPlayers.length === 0) {
        showMessage('No players are ready!', 'error');
        return;
    }
    
    if (readyPlayers.length < totalPlayers) {
        const notReadyPlayers = players.filter(player => {
            const isNotReady = (player.status?.toLowerCase() !== 'ready' && player.status !== 'READY');
            console.log(`🎮 Player ${player.name}: status="${player.status}", isNotReady=${isNotReady}`);
            return isNotReady;
        });
        const notReadyNames = notReadyPlayers.map(p => p.name || p.username).join(', ');
        showMessage(`Waiting for players to be ready: ${notReadyNames}`, 'error');
        return;
    }
    
    if (readyPlayers.length < 2) {
        showMessage('Need at least 2 ready players to start!', 'error');
        return;
    }
    
    // Tous les joueurs sont ready, démarrer le jeu
    console.log('🎮 All players ready, starting game...');
    showMessage(`Starting game with ${readyPlayers.length} players!`, 'success');
    
    // Appeler le backend pour démarrer le jeu
    startGameOnBackend();
}

async function startGameOnBackend() {
    // ✅ NOUVEAU : Protection supplémentaire contre les appels multiples
    if (window.gameStartRequestInProgress) {
        console.log('🚫 Game start request already in progress, ignoring duplicate call');
        return;
    }
    
    window.gameStartRequestInProgress = true;
    
    try {
        const response = await fetch('/api/game/start', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                action: 'start',
                timestamp: Date.now()
            })
        });
        
        if (response.ok) {
            const result = await response.json();
            if (result.success) {
                showMessage('Game started successfully!', 'success');
                setLobbyState('playing');
            } else {
                showMessage(`Failed to start game: ${result.error}`, 'error');
            }
        } else {
            showMessage('Failed to start game on server', 'error');
        }
    } catch (error) {
        console.error('Error starting game:', error);
        showMessage('Error starting game', 'error');
    } finally {
        // ✅ NOUVEAU : Réinitialiser le flag de protection
        window.gameStartRequestInProgress = false;
    }
}

function goBackToLogin() {
    if (confirm('Are you sure you want to go back to login? This will disconnect all players.')) {
        window.location.href = 'index.html';
    }
}

// Add CSS animations for messages
const messageStyle = document.createElement('style');
messageStyle.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
    
    /* ✅ NOUVEAU : Styles pour les inputs d'erreur */
    .error-input {
        border-color: #ff3333 !important;
        box-shadow: 0 0 5px rgba(255, 51, 51, 0.5) !important;
    }
`;
document.head.appendChild(messageStyle);

async function kickPlayer(controllerId, playerName) {
    if (confirm(`Are you sure you want to kick "${playerName}"?\nThis will free up their controller for others to use.`)) {
        
        try {
            console.log(`🗑️ Kicking player: ${playerName} (${controllerId})`);
            
            // ✅ NOUVEAU : Appeler le backend pour supprimer le joueur de la session
            const backendUrl = getBackendUrl();
            
            // ✅ CORRIGÉ : Trouver le playerId associé au controllerId
            const player = players.find(p => p.controllerId === controllerId);
            if (!player || !player.playerId) {
                throw new Error('Player ID not found for this controller');
            }
            
            console.log(`🔍 Found player ID: ${player.playerId} for controller: ${controllerId}`);
            
            const response = await fetch(`${backendUrl}/api/session/leave`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    playerId: player.playerId
                })
            });
            
            if (response.ok) {
                const result = await response.json();
                console.log('✅ Player kicked from session:', result);
                
                // ✅ NOUVEAU : Supprimer le joueur de la liste locale
                const playerIndex = players.findIndex(player => player.controllerId === controllerId);
                if (playerIndex !== -1) {
                    players.splice(playerIndex, 1);
                    updatePlayersDisplay();
                }
                
                showMessage(`Player "${playerName}" has been kicked from the lobby`, 'success');
                
                // ✅ NOUVEAU : Envoyer le signal de déconnexion au contrôleur
                sendDisconnectToController(controllerId);
                
            } else {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
        } catch (error) {
            console.error('❌ Error kicking player:', error);
            showMessage(`Failed to kick player: ${error.message}`, 'error');
        }
    }
}

function showHighScorePopup() {
    const popup = document.getElementById('highscorePopup');
    popup.style.display = 'flex';
    updateLeaderboard();
    
    // Prevent body scroll when popup is open
    document.body.style.overflow = 'hidden';
}

function hideHighScorePopup() {
    const popup = document.getElementById('highscorePopup');
    popup.style.display = 'none';
    
    // Restore body scroll
    document.body.style.overflow = 'auto';
}

function updateLeaderboard() {
    const leaderboardBody = document.getElementById('leaderboardBody');
    leaderboardBody.innerHTML = '';
    
    highScores.forEach(score => {
        const row = createLeaderboardRow(score);
        leaderboardBody.appendChild(row);
    });
}

function createLeaderboardRow(score) {
    const row = document.createElement('tr');
    
    const rankClass = getRankClass(score.rank);
    
    row.innerHTML = `
        <td class="rank-cell ${rankClass}">${score.rank}</td>
        <td class="player-name-cell">${score.player}</td>
        <td class="score-cell">${score.score.toLocaleString()}</td>
        <td>${score.round}</td>
        <td>${score.time}</td>
    `;
    
    return row;
}

function getRankClass(rank) {
    switch (rank) {
        case 1: return 'rank-1';
        case 2: return 'rank-2';
        case 3: return 'rank-3';
        default: return '';
    }
}

function clearHighScores() {
    if (confirm('Are you sure you want to clear all high scores?\nThis action cannot be undone.')) {
        highScores = [];
        updateLeaderboard();
        showMessage('All high scores have been cleared!', 'success');
        console.log('High scores cleared');
    }
}

function addHighScore(playerName, score, round, time) {
    const newScore = {
        rank: 0, // Will be calculated
        player: playerName,
        score: score,
        round: round,
        time: time
    };
    
    highScores.push(newScore);
    
    // Sort by score (highest first)
    highScores.sort((a, b) => b.score - a.score);
    
    // Update ranks and keep only top 10
    highScores = highScores.slice(0, 10).map((score, index) => ({
        ...score,
        rank: index + 1
    }));
    
    console.log('New high score added:', newScore);
    showMessage(`New high score: ${score.toLocaleString()} points!`, 'success');
}

function sendDisconnectToController(controllerId) {
    console.log(`📡 Sending disconnect signal to controller: ${controllerId}`);
    
    // ✅ NOUVEAU : Envoyer le signal de déconnexion via MQTT
    if (mqttClient && mqttClient.connected) {
        try {
            const message = {
                type: 'kicked_from_lobby',
                controllerId: controllerId,
                reason: 'Player was kicked by lobby admin',
                timestamp: Date.now()
            };
            
            const topic = `group-53/controller/${controllerId}/disconnect`;
            mqttClient.publish(topic, JSON.stringify(message));
            
            console.log(`✅ MQTT disconnect signal sent to ${topic}:`, message);
        } catch (error) {
            console.error('❌ Error sending MQTT disconnect signal:', error);
        }
    } else {
        console.log('⚠️ MQTT not available, disconnect signal sent locally only');
    }
    
    // ✅ NOUVEAU : Envoyer aussi via HTTP comme fallback
    sendDisconnectViaHttp(controllerId);
}

// ✅ NOUVEAU : Fonction pour envoyer le signal de déconnexion via HTTP
async function sendDisconnectViaHttp(controllerId) {
    try {
        const backendUrl = getBackendUrl();
        const response = await fetch(`${backendUrl}/api/controller/${controllerId}/disconnect`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                controllerId: controllerId,
                reason: 'kicked_from_lobby',
                timestamp: Date.now()
            })
        });
        
        if (response.ok) {
            console.log(`✅ HTTP disconnect signal sent to controller ${controllerId}`);
        } else {
            console.warn(`⚠️ HTTP disconnect signal failed for controller ${controllerId}:`, response.status);
        }
    } catch (error) {
        console.log('ℹ️ HTTP disconnect signal not available (controller may be offline)');
    }
}

function sendPlayerUpdateToController(controllerId, updates) {
    console.log(`📡 Sending player update to controller: ${controllerId}`, updates);
    
    // ✅ NOUVEAU : Envoyer la mise à jour via MQTT si disponible
    if (mqttClient && mqttClient.connected) {
        try {
            const message = {
                type: 'player_update',
                controllerId: controllerId,
                updates: updates,
                timestamp: Date.now()
            };
            
            const topic = `group-53/controller/${controllerId}/update`;
            mqttClient.publish(topic, JSON.stringify(message));
            
            console.log(`✅ MQTT update sent to ${topic}:`, message);
        } catch (error) {
            console.error('❌ Error sending MQTT update:', error);
        }
    } else {
        console.log('⚠️ MQTT not available, update sent locally only');
    }
    
    // ✅ NOUVEAU : Envoyer aussi via HTTP si possible
    sendPlayerUpdateViaHttp(controllerId, updates);
}

// ✅ NOUVEAU : Fonction pour envoyer les mises à jour via HTTP
async function sendPlayerUpdateViaHttp(controllerId, updates) {
    try {
        const backendUrl = getBackendUrl();
        const response = await fetch(`${backendUrl}/api/controller/${controllerId}/update`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                controllerId: controllerId,
                updates: updates,
                timestamp: Date.now()
            })
        });
        
        if (response.ok) {
            console.log(`✅ HTTP update sent to controller ${controllerId}`);
        } else {
            console.warn(`⚠️ HTTP update failed for controller ${controllerId}:`, response.status);
        }
    } catch (error) {
        console.log('ℹ️ HTTP update not available (controller may be offline)');
    }
}

// ✅ NOUVEAU : Gestion du loading pour les boutons
function setButtonLoading(button, isLoading) {
    if (!button) return;
    
    const btnText = button.querySelector('.btn-text');
    const loader = button.querySelector('.btn-loader');
    
    if (isLoading) {
        button.classList.add('loading');
        button.disabled = true;
        if (btnText) btnText.style.opacity = '0';
        if (loader) loader.style.display = 'block';
    } else {
        button.classList.remove('loading');
        button.disabled = false;
        if (btnText) btnText.style.opacity = '1';
        if (loader) loader.style.display = 'none';
    }
}

// ✅ NOUVEAU : Fonction pour afficher/masquer le loading global
function showLoading(show) {
    const loadingOverlay = document.getElementById('loadingOverlay');
    if (loadingOverlay) {
        loadingOverlay.style.display = show ? 'flex' : 'none';
    }
}

// ✅ NOUVEAU : Fonction pour gérer les erreurs de validation
function handleValidationError(message, inputElement = null) {
    showMessage(message, 'error');
    if (inputElement) {
        inputElement.focus();
        inputElement.classList.add('error-input');
        setTimeout(() => {
            inputElement.classList.remove('error-input');
        }, 3000);
    }
}

// ✅ NOUVEAU : Fonction pour nettoyer les erreurs de validation
function clearValidationErrors() {
    const errorInputs = document.querySelectorAll('.error-input');
    errorInputs.forEach(input => input.classList.remove('error-input'));
}

// ✅ SUPPRIMÉ : Fonctions de permissions complexes (plus nécessaires)
// L'édition est maintenant directe et simple

// Utility function to get avatar by ID
function getAvatarById(avatarId) {
    return avatarOptions.find(avatar => avatar.id === avatarId) || avatarOptions[0];
}

// Utility function to generate random avatar
function getRandomAvatar() {
    return avatarOptions[Math.floor(Math.random() * avatarOptions.length)];
}

// Function to validate player name
function validatePlayerName(name, excludeControllerId = null) {
    if (!name || name.trim().length === 0) {
        return { valid: false, message: 'Player name cannot be empty!' };
    }
    
    if (name.trim().length > 20) {
        return { valid: false, message: 'Player name too long! (max 20 characters)' };
    }
    
    // Check if name already exists (excluding current player if editing)
    const nameExists = players.some(p => 
        p.controllerId !== excludeControllerId && 
        p.name.toLowerCase() === name.trim().toLowerCase()
    );
    
    if (nameExists) {
        return { valid: false, message: 'Player name already taken!' };
    }
    
    return { valid: true };
}

// Function to handle real-time player updates from external sources
function handleExternalPlayerUpdate(controllerId, updateData) {
    const playerIndex = players.findIndex(p => p.controllerId === controllerId);
    if (playerIndex !== -1) {
        // Update specific fields
        if (updateData.name) players[playerIndex].name = updateData.name;
        if (updateData.avatar) players[playerIndex].avatar = updateData.avatar;
        if (updateData.status) players[playerIndex].status = updateData.status;
        if (updateData.score !== undefined) players[playerIndex].score = updateData.score;
        if (updateData.round !== undefined) players[playerIndex].round = updateData.round;
        if (updateData.time) players[playerIndex].time = updateData.time;
        if (updateData.totalMoves !== undefined) players[playerIndex].totalMoves = updateData.totalMoves;
        
        updatePlayersDisplay();
        console.log('External player update processed:', controllerId, updateData);
    }
}

// Function to handle new player joining
function handlePlayerJoin(playerData) {
    // Ensure player has required fields
    const newPlayer = {
        name: playerData.name || `Player${players.length + 1}`,
        controllerId: playerData.controllerId,
        avatar: playerData.avatar || getRandomAvatar(),
        totalMoves: playerData.totalMoves || 0,
        time: playerData.time || '00:00',
        round: playerData.round || 0,
        score: playerData.score || 0,
        status: playerData.status || 'waiting'
    };
    
    // Validate name
    const validation = validatePlayerName(newPlayer.name);
    if (!validation.valid) {
        // Generate a unique name if validation fails
        let counter = 1;
        let baseName = newPlayer.name.replace(/\d+$/, ''); // Remove any existing numbers
        while (!validatePlayerName(`${baseName}${counter}`).valid) {
            counter++;
        }
        newPlayer.name = `${baseName}${counter}`;
    }
    
    addPlayer(newPlayer);
    showMessage(`${newPlayer.name} joined the lobby!`, 'success');
}

// Function to handle player leaving
function handlePlayerLeave(controllerId) {
    const player = players.find(p => p.controllerId === controllerId);
    if (player) {
        removePlayer(controllerId);
        showMessage(`${player.name} left the lobby`, 'info');
    }
}

// Export functions for external use
window.lobbyAPI = {
    // Player management
    addPlayer: handlePlayerJoin,
    removePlayer: handlePlayerLeave,
    updatePlayer: handleExternalPlayerUpdate,
    kickPlayer: kickPlayer,
    editPlayer: editPlayer,
    
    // ✅ NOUVEAU : Gestion avancée des joueurs
    savePlayerChanges: savePlayerChanges,
    updatePlayerLocally: updatePlayerLocally,
    sendPlayerUpdateToController: sendPlayerUpdateToController,
    
    // Lobby state
    setLobbyState: setLobbyState,
    getLobbyState: () => lobbyState,
    getPlayers: () => [...players],
    
    // Game management
    startGame: startGame,
    
    // High scores
    addHighScore: addHighScore,
    clearHighScores: clearHighScores,
    getHighScores: () => [...highScores],
    
    // ✅ NOUVEAU : Utilitaires avancés
    showMessage: showMessage,
    getAvatarOptions: () => [...avatarOptions],
    validatePlayerName: validatePlayerName,
    getCurrentUser: getCurrentUser,
    isUserLoggedIn: isUserLoggedIn,
    getBackendUrl: getBackendUrl,
    
    // ✅ NOUVEAU : Gestion des erreurs et du loading
    setButtonLoading: setButtonLoading,
    showLoading: showLoading,
    handleValidationError: handleValidationError,
    clearValidationErrors: clearValidationErrors
};

// Example usage for external integration:
window.lobbyAPI.addPlayer({
    name: 'NewPlayer',
    controllerId: 'web-xyz789',
     avatar: window.lobbyAPI.getAvatarOptions()[0],
    status: 'ready'
 });

 window.lobbyAPI.updatePlayer('web-abc123', {
     score: 1500,
    round: 8,
     status: 'ready'
 });

 window.lobbyAPI.setLobbyState('playing');