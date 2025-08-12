let players = [];
let lobbyState = 'waiting'; // 'waiting' or 'playing'
let currentEditingPlayer = null;
let mqttClient = null; // Nouveau: client MQTT pour le lobby

// Avatar configurations
const avatarOptions = [
    { id: 'gaming', emoji: '🎮', class: 'avatar-gaming' },
    { id: 'robot', emoji: '🤖', class: 'avatar-robot' },
    { id: 'wizard', emoji: '🧙', class: 'avatar-wizard' },
    { id: 'ninja', emoji: '🥷', class: 'avatar-ninja' },
    { id: 'alien', emoji: '👽', class: 'avatar-alien' },
    { id: 'pirate', emoji: '🏴‍☠️', class: 'avatar-pirate' },
    { id: 'vampire', emoji: '🧛', class: 'avatar-vampire' },
    { id: 'cyberpunk', emoji: '🦾', class: 'avatar-cyberpunk' }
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
                    
                    console.log(`📡 Mapped player: ${mappedPlayer.name}, status: "${mappedPlayer.status}", controllerId: "${mappedPlayer.controllerId}"`);
                    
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
    setInterval(() => {
        loadPlayersFromServer();
        // ✅ NOUVEAU : Charger aussi les données des contrôleurs
        loadControllerDataFromServer();
    }, 2000);
    
    console.log('📡 Started periodic polling for lobby updates and controller data');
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
        console.log('🎮 Start Game button clicked!');
        console.log('🎮 startGame function exists:', typeof startGame);
        if (typeof startGame === 'function') {
            console.log('🎮 Calling startGame function...');
            startGame();
        } else {
            console.error('❌ startGame function not found!');
            showMessage('Error: startGame function not available', 'error');
        }
    });
    
    // Méthode alternative au cas où l'événement ne fonctionne pas
    const startGameBtn = document.getElementById('startGameBtn');
    if (startGameBtn) {
        startGameBtn.onclick = function() {
            console.log('🎮 Start Game button clicked (onclick)!');
            if (typeof startGame === 'function') {
                startGame();
            } else {
                console.error('❌ startGame function not found (onclick)!');
                showMessage('Error: startGame function not available', 'error');
            }
        };
    }
    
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
    
    row.innerHTML = `
        <td>
            <div class="player-profile">
                <div class="player-avatar ${player.avatar.class}">
                    ${player.avatar.emoji}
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
    
    currentEditingPlayer = player;
    showEditPlayerPopup(player);
}

function showEditPlayerPopup(player) {
    const popup = document.getElementById('editPlayerPopup');
    const nameInput = document.getElementById('editPlayerName');
    const avatarSelection = document.getElementById('avatarSelection');
    
    // Set current name
    nameInput.value = player.name;
    
    // Generate avatar options
    avatarSelection.innerHTML = '';
    avatarOptions.forEach(avatar => {
        const avatarDiv = document.createElement('div');
        avatarDiv.className = `avatar-option ${avatar.class}`;
        avatarDiv.innerHTML = avatar.emoji;
        avatarDiv.dataset.avatarId = avatar.id;
        
        // Mark current avatar as selected
        if (player.avatar.id === avatar.id) {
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
}

function hideEditPlayerPopup() {
    const popup = document.getElementById('editPlayerPopup');
    popup.style.display = 'none';
    currentEditingPlayer = null;
    
    // Restore body scroll
    document.body.style.overflow = 'auto';
}

function savePlayerChanges() {
    if (!currentEditingPlayer) {
        showMessage('No player being edited!', 'error');
        return;
    }
    
    const nameInput = document.getElementById('editPlayerName');
    const selectedAvatar = document.querySelector('.avatar-option.selected');
    
    const newName = nameInput.value.trim();
    
    // Validation
    if (!newName) {
        showMessage('Player name cannot be empty!', 'error');
        nameInput.focus();
        return;
    }
    
    if (newName.length > 20) {
        showMessage('Player name too long! (max 20 characters)', 'error');
        nameInput.focus();
        return;
    }
    
    // Check if name is already taken by another player
    const nameExists = players.some(p => 
        p.controllerId !== currentEditingPlayer.controllerId && 
        p.name.toLowerCase() === newName.toLowerCase()
    );
    
    if (nameExists) {
        showMessage('Player name already taken!', 'error');
        nameInput.focus();
        return;
    }
    
    if (!selectedAvatar) {
        showMessage('Please select an avatar!', 'error');
        return;
    }
    
    // Get selected avatar data
    const selectedAvatarId = selectedAvatar.dataset.avatarId;
    const newAvatar = avatarOptions.find(avatar => avatar.id === selectedAvatarId);
    
    // Update player data
    const playerIndex = players.findIndex(p => p.controllerId === currentEditingPlayer.controllerId);
    if (playerIndex !== -1) {
        players[playerIndex].name = newName;
        players[playerIndex].avatar = newAvatar;
        
        updatePlayersDisplay();
        hideEditPlayerPopup();
        
        showMessage(`Player "${newName}" updated successfully!`, 'success');
        console.log('Player updated:', currentEditingPlayer.controllerId, {
            name: newName,
            avatar: newAvatar
        });
        
        // TODO: Send update to controller
        sendPlayerUpdateToController(currentEditingPlayer.controllerId, {
            name: newName,
            avatar: newAvatar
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
    }
}

function goBackToLogin() {
    if (confirm('Are you sure you want to go back to login? This will disconnect all players.')) {
        window.location.href = 'index.html';
    }
}

function showMessage(message, type = 'info') {
    const messageDiv = document.createElement('div');
    
    let bgColor = 'linear-gradient(135deg, #00ffff, #0099cc)';
    if (type === 'success') bgColor = 'linear-gradient(135deg, #33ff33, #00cc00)';
    if (type === 'error') bgColor = 'linear-gradient(135deg, #ff3333, #cc0000)';
    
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
`;
document.head.appendChild(messageStyle);

function kickPlayer(controllerId, playerName) {
    if (confirm(`Are you sure you want to kick "${playerName}"?\nThis will free up their controller for others to use.`)) {
        
        // Remove player from lobby
        const playerIndex = players.findIndex(player => player.controllerId === controllerId);
        if (playerIndex !== -1) {
            players.splice(playerIndex, 1);
            updatePlayersDisplay();
            
            showMessage(`Player "${playerName}" has been kicked from the lobby`, 'success');
            console.log(`Player kicked: ${playerName} (${controllerId})`);
            
            // TODO: Send disconnect message to the controller
            // This would close their controller window or show a "disconnected" message
            sendDisconnectToController(controllerId);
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
    // TODO: Implement real disconnect logic
    // This would send a message to the controller to disconnect/close
    console.log(`Sending disconnect signal to controller: ${controllerId}`);
    
    // Example: Could send MQTT message, WebSocket message, etc.
    // publishMessage(`controller/${controllerId}/disconnect`, 'kicked_from_lobby');
}

function sendPlayerUpdateToController(controllerId, updates) {
    // TODO: Implement real update logic
    // This would send the updated player data to the controller
    console.log(`Sending player update to controller: ${controllerId}`, updates);
    
    // Example: Could send MQTT message, WebSocket message, etc.
    // publishMessage(`controller/${controllerId}/update`, updates);
}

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
    
    // Utilities
    showMessage: showMessage,
    getAvatarOptions: () => [...avatarOptions],
    validatePlayerName: validatePlayerName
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