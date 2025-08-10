// ========================================
// SIMON ARCADE LOBBY - JAVASCRIPT AVEC SIMULATION
// ========================================

// Variables globales
let gameState = {
    activePlayers: 0,
    readyPlayers: 0,
    currentRound: 0,
    status: 'WARTEN',
    sessionActive: false,
    players: []
};

// Configuration
const MAX_PLAYERS = 6;
const USE_SIMULATION = false; // Toggle to enable/disable local simulation after creating a session

// Variables de simulation
let simulationIntervals = [];
let playerJoinSimulation = null;
let gameSimulation = null;

// ========================================
// SERVICE MQTT POUR NOTIFICATIONS TEMPS RÉEL
// ========================================

class LobbyMqttService {
    constructor() {
        this.client = null;
        this.isConnected = false;
        this.messageCallback = null;
        this.connectionStatusCallback = null;
    }

    connect() {
        if (this.client && this.isConnected) {
            console.log('MQTT already connected');
            return Promise.resolve(true);
        }

        return new Promise((resolve, reject) => {
            try {
                // Create MQTT client over WebSocket
                this.client = mqtt.connect(`ws://${window.ENV.MQTT_BROKER_URL}:${window.ENV.MQTT_BROKER_PORT}`, {
                    username: window.ENV.MQTT_USERNAME,
                    password: window.ENV.MQTT_PASSWORD,
                    clientId: `simon-lobby-${Date.now()}`,
                    clean: true,
                    reconnectPeriod: 5000,
                    connectTimeout: 30000
                });

                // Connection events
                this.client.on('connect', () => {
                    console.log('✅ Lobby connected to THM MQTT broker');
                    this.isConnected = true;
                    
                    if (this.connectionStatusCallback) {
                        this.connectionStatusCallback(true);
                    }
                    
                    // Subscribe to lobby topics
                    this.subscribeToLobbyTopics();
                    
                    resolve(true);
                });

                this.client.on('error', (error) => {
                    console.error('❌ Lobby MQTT error:', error);
                    this.isConnected = false;
                    
                    if (this.connectionStatusCallback) {
                        this.connectionStatusCallback(false);
                    }
                    
                    reject(error);
                });

                this.client.on('close', () => {
                    console.log('🔌 Lobby disconnected from MQTT broker');
                    this.isConnected = false;
                    
                    if (this.connectionStatusCallback) {
                        this.connectionStatusCallback(false);
                    }
                });

                this.client.on('message', (topic, message) => {
                    console.log(`📨 Lobby MQTT message received on ${topic}:`, message.toString());
                    
                    if (this.messageCallback) {
                        this.messageCallback(topic, message.toString());
                    }
                });

                this.client.on('reconnect', () => {
                    console.log('🔄 Lobby reconnecting to MQTT...');
                });

            } catch (error) {
                console.error('❌ Failed to create MQTT client:', error);
                reject(error);
            }
        });
    }

    subscribeToLobbyTopics() {
        if (!this.client || !this.isConnected) return;

        const topics = [
            `${window.ENV.MQTT_MESSAGE_PREFIX}lobby/session/update`,
            `${window.ENV.MQTT_MESSAGE_PREFIX}lobby/session/player_left`,
            `${window.ENV.MQTT_MESSAGE_PREFIX}lobby/session/player_joined`,
            `${window.ENV.MQTT_MESSAGE_PREFIX}lobby/session/player_ready`,
            // Nouveaux topics pour les demandes des contrôleurs
            'LOBBY_SESSION_JOIN',
            'LOBBY_SESSION_LEAVE',
            'LOBBY_SESSION_READY'
        ];

        topics.forEach(topic => {
            this.client.subscribe(topic, (err) => {
                if (err) {
                    console.error(`❌ Failed to subscribe to ${topic}:`, err);
                } else {
                    console.log(`📥 Subscribed to: ${topic}`);
                }
            });
        });
    }

    disconnect() {
        if (this.client) {
            this.client.end();
            this.client = null;
            this.isConnected = false;
        }
    }

    onMessage(callback) {
        this.messageCallback = callback;
    }

    onConnectionStatusChange(callback) {
        this.connectionStatusCallback = callback;
    }

    getConnectionStatus() {
        return this.isConnected;
    }
}

// Instance globale du service MQTT
window.lobbyMqttService = new LobbyMqttService();

// ========================================
// INITIALISATION
// ========================================

document.addEventListener('DOMContentLoaded', function() {
    initializeLobby();
    setupEventListeners();
    addSystemMessage('Simon Arcade gestartet');
    addSystemMessage('Bereit für eine neue Session...');
    
    // Animation de chargement
    setTimeout(() => {
        document.body.classList.add('loaded');
    }, 500);

    // If a retained session snapshot was received before handlers bound, apply it now
    if (window.__lastSessionUpdate) {
        try { window.handleLobbySessionUpdate(window.__lastSessionUpdate); } catch (e) {}
    }
});
// Handle realtime lobby session update from MQTT
window.handleLobbySessionUpdate = function(session) {
    try {
        // session shape from backend: { sessionId, state, playerCount, players: [{playerId, username, status, score}], ... }
        
        // Sauvegarder l'état précédent pour détecter les changements
        const previousPlayers = [...(gameState.players || [])];
        const previousActiveCount = gameState.activePlayers || 0;
        const previousReadyCount = gameState.readyPlayers || 0;
        
        // Update gameState accordingly
        gameState.sessionActive = session && session.sessionId && session.sessionId !== -1;
        gameState.status = (session && session.state) ? session.state : 'WARTEN';

        // Map players list
        const players = Array.isArray(session?.players) ? session.players : [];
        gameState.players = new Array(MAX_PLAYERS).fill(null);
        let active = 0; let ready = 0;
        players.forEach((p, idx) => {
            if (!p) return;
            // Les joueurs commencent avec l'état "waiting" (false) au lieu de "ready" (true)
            const readyFlag = String(p.status || '').toUpperCase().includes('READY') || String(p.status || '').toUpperCase().includes('ACTIVE');
            const avatar = typeof p.avatarId === 'number' ? avatarFromId(p.avatarId) : '🎮';
            gameState.players[idx] = {
                id: p.playerId,
                name: p.username,
                avatar: avatar,
                avatarId: p.avatarId, // Stocker l'ID de l'avatar pour l'affichage
                ready: readyFlag, // Seulement true si explicitement "READY" ou "ACTIVE"
                moves: p.moves || 0,
                score: p.score || 0,
                connected: true,
                controllerId: p.controllerId || null
            };
            active++;
            if (readyFlag) ready++;
        });
        gameState.activePlayers = active;
        gameState.readyPlayers = ready;
        gameState.currentRound = session?.currentRound || 0;

        updateDisplay();
        generatePlayersGrid();

        // Créer des messages informatifs basés sur les changements détectés
        createInformativeUpdateMessage(session, previousPlayers, previousActiveCount, previousReadyCount);
        
    } catch (e) {
        console.error('[LOBBY] handleLobbySessionUpdate error', e);
    }
};

// Fonction pour créer des messages informatifs basés sur les changements
function createInformativeUpdateMessage(session, previousPlayers, previousActiveCount, previousReadyCount) {
    if (!session?.lastEvent) return;
    
    const currentPlayers = gameState.players.filter(p => p);
    const currentActiveCount = gameState.activePlayers;
    const currentReadyCount = gameState.readyPlayers;
    
    let message = '';
    
    switch (session.lastEvent) {
        case 'session_created':
            message = '🎮 Neue Session wurde erstellt!';
            break;
            
        case 'player_joined':
            // Trouver le nouveau joueur
            const newPlayer = currentPlayers.find(p => 
                !previousPlayers.some(prevP => prevP && prevP.id === p.id)
            );
            if (newPlayer) {
                message = `👋 ${newPlayer.name} ist der Session beigetreten!`;
            } else {
                message = '👋 Ein neuer Spieler ist der Session beigetreten!';
            }
            break;
            
        case 'player_left':
            // Trouver le joueur qui a quitté
            const leftPlayer = previousPlayers.find(p => 
                p && !currentPlayers.some(currP => currP && currP.id === p.id)
            );
            if (leftPlayer) {
                message = `👋 ${leftPlayer.name} hat die Session verlassen!`;
            } else {
                message = '👋 Ein Spieler hat die Session verlassen!';
            }
            break;
            
        case 'player_ready':
            // Trouver le joueur qui est devenu prêt
            const readyPlayer = currentPlayers.find(p => 
                p && p.ready && !previousPlayers.some(prevP => prevP && prevP.id === p.id && prevP.ready)
            );
            if (readyPlayer) {
                message = `✅ ${readyPlayer.name} ist bereit!`;
            } else {
                message = '✅ Ein Spieler ist bereit!';
            }
            break;
            
        case 'game_started':
            message = '🚀 Das Spiel beginnt!';
            break;
            
        case 'game_ended':
            message = '🏁 Das Spiel ist beendet!';
            break;
            
        default:
            // Message générique avec plus de contexte si possible
            if (session.lastEvent.includes('player')) {
                message = `📊 Session Update: ${session.lastEvent}`;
            } else {
                message = `📊 ${session.lastEvent}`;
            }
    }
    
    if (message) {
        addSystemMessage(message);
    }
}

function avatarFromId(id) {
    const map = ['🎮','🕹️','👾','🤖','👤','🧠','⚡','🔥','⭐'];
    const idx = (id - 1) % map.length;
    return map[idx] || '🎮';
}

// ========================================
// FONCTIONS D'INITIALISATION
// ========================================

function initializeLobby() {
    updateDisplay();
    generatePlayersGrid();
    
    // Initialiser le service MQTT pour les notifications temps réel
    initializeMqttService();
    
    // Message de bienvenue
    console.log('🕹️ Simon Arcade Lobby initialisiert');
}

function initializeMqttService() {
    // Configurer les callbacks MQTT
    window.lobbyMqttService.onConnectionStatusChange((connected) => {
        console.log('Lobby MQTT Status changed:', connected);
        if (connected) {
            addSystemMessage('MQTT Verbunden - Empfange Echtzeit-Updates');
        } else {
            addSystemMessage('MQTT Getrennt - Keine Echtzeit-Updates');
        }
    });

    window.lobbyMqttService.onMessage((topic, message) => {
        console.log('Lobby MQTT message received:', topic, message);
        
        try {
            const data = JSON.parse(message);
            
            // Traitement des messages de session
            if (topic.includes('lobby/session/update')) {
                handleLobbySessionUpdate(data);
            } else if (topic.includes('lobby/session/player_left')) {
                handlePlayerLeftNotification(data);
            } else if (topic.includes('lobby/session/player_joined')) {
                handlePlayerJoinedNotification(data);
            } else if (topic.includes('lobby/session/player_ready')) {
                handlePlayerReadyNotification(data);
            }
            // Nouveaux handlers pour les demandes des contrôleurs
            else if (topic === 'LOBBY_SESSION_JOIN') {
                handleControllerJoinRequest(data);
            } else if (topic === 'LOBBY_SESSION_LEAVE') {
                handleControllerLeaveRequest(data);
            } else if (topic === 'LOBBY_SESSION_READY') {
                handleControllerReadyRequest(data);
            }
        } catch (error) {
            console.error('Error parsing MQTT message:', error);
        }
    });

    // Tenter la connexion MQTT
    window.lobbyMqttService.connect()
        .then(() => {
            console.log('Lobby MQTT connected successfully');
            addSystemMessage('MQTT Verbunden - Empfange Echtzeit-Updates');
        })
        .catch((error) => {
            console.error('Lobby MQTT connection error:', error);
            addSystemMessage('MQTT Fehler - Keine Echtzeit-Updates');
        });
}

function setupEventListeners() {
    // Boutons principaux
    const createSessionBtn = document.getElementById('createSessionBtn');
    const highscoreBtn = document.getElementById('highscoreBtn');
    
    if (createSessionBtn) {
        createSessionBtn.addEventListener('click', handleCreateSession);
    }
    
    if (highscoreBtn) {
        highscoreBtn.addEventListener('click', handleHighscore);
    }
    
    // Gestion des slots de joueurs (pour future implémentation)
    document.addEventListener('click', function(e) {
        if (e.target.closest('.player-slot.empty')) {
            handlePlayerSlotClick(e.target.closest('.player-slot'));
        }
    });
}

// ========================================
// GESTION DES JOUEURS
// ========================================

function generatePlayersGrid() {
    const playersGrid = document.getElementById('playersGrid');
    if (!playersGrid) return;
    
    // Nettoyer la grille
    playersGrid.innerHTML = '';
    
    // Créer les slots pour les joueurs
    for (let i = 0; i < MAX_PLAYERS; i++) {
        const slot = createPlayerSlot(i);
        playersGrid.appendChild(slot);
    }
}

function createPlayerSlot(index) {
    const slot = document.createElement('div');
    slot.className = 'player-slot empty';
    slot.dataset.slotIndex = index;
    
    // Vérifier s'il y a un joueur dans ce slot
    const player = gameState.players[index];
    
    if (player) {
        slot.innerHTML = createOccupiedSlotHTML(player);
        slot.classList.remove('empty');
        slot.classList.add('occupied');
        
        if (player.ready) {
            slot.classList.add('ready');
        }
    } else {
        slot.innerHTML = createEmptySlotHTML();
    }
    
    return slot;
}

function createEmptySlotHTML() {
    return `
        <div class="empty-slot">
            <div class="join-icon">+</div>
            <span>Warten auf Spieler...</span>
        </div>
    `;
}

function createOccupiedSlotHTML(player) {
    const statusClass = player.ready ? 'status-ready' : 'status-waiting';
    const statusText = player.ready ? 'Bereit' : 'Warten';
    const eliminatedClass = player.connected === false ? 'eliminated' : '';
    
    // Déterminer l'affichage de l'avatar
    let avatarHTML = '';
    if (player.avatarId && typeof player.avatarId === 'number' && player.avatarId >= 1 && player.avatarId <= 9) {
        // Afficher l'image de l'avatar depuis le backend
        const hostname = window.location.hostname;
        const backendUrl = `http://${hostname}:8080`;
        avatarHTML = `<img src="${backendUrl}/api/avatars/${player.avatarId}" alt="Avatar ${player.avatarId}" class="player-avatar-image">`;
    } else {
        // Fallback vers l'emoji si pas d'avatar ID
        avatarHTML = `<div class="player-avatar-emoji">${player.avatar}</div>`;
    }
    
    return `
        <div class="player-avatar-slot ${eliminatedClass}">${avatarHTML}</div>
        <div class="player-name-slot ${eliminatedClass}">${player.name}</div>
        <div class="player-stats ${eliminatedClass}">
            <div class="stat-group">
                <span>⚡ MOVE</span>
                <span>${player.moves || 0}</span>
            </div>
            <div class="stat-group">
                <span>🏆 SCORE</span>
                <span>${player.score || 0}</span>
            </div>
        </div>
        <div class="player-status-slot ${statusClass} ${eliminatedClass}">
            ${player.connected === false ? 'ELIMINIERT' : statusText}
        </div>
    `;
}

// ========================================
// GESTION DES SESSIONS
// ========================================

async function handleCreateSession() {
    if (gameState.sessionActive) {
        addSystemMessage('Session bereits aktiv!');
        return;
    }

    const createBtn = document.getElementById('createSessionBtn');
    if (createBtn) {
        createBtn.disabled = true;
        createBtn.textContent = '⏳ Erstelle Session...';
        createBtn.style.opacity = '0.7';
    }

    try {
        const resp = await fetch('/api/session/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await resp.json().catch(() => ({ success: false, error: 'Ungültige Serverantwort' }));

        if (!resp.ok || data.success === false) {
            const errMsg = data && (data.error || data.message) ? (data.error || data.message) : `Fehler beim Erstellen der Session (HTTP ${resp.status})`;
            addSystemMessage(`❌ ${errMsg}`);
            return;
        }

        // Backend session created successfully
        gameState.sessionActive = true;
        gameState.status = 'WARTEN';
        gameState.activePlayers = 0;
        gameState.readyPlayers = 0;
        gameState.currentRound = 0;
        gameState.players = [];

        updateDisplay();
        generatePlayersGrid();

        addSystemMessage('✅ Session erstellt (Backend)!');
        addSystemMessage('Warten auf Spieler über VPN Controller...');

        if (createBtn) {
            createBtn.textContent = '🔄 Session Aktiv';
            createBtn.style.borderColor = 'var(--simon-green)';
            createBtn.style.color = 'var(--simon-green)';
        }

        console.log('✅ Backend-Session erfolgreich erstellt');

        // Allow live lobby updates in this tab from now on
        window.__allowLobbyUpdates = true;

        // Optional: start local simulation only if enabled
        if (USE_SIMULATION) {
            startPlayerJoinSimulation();
        }
    } catch (e) {
        console.error('Fehler beim Erstellen der Session:', e);
        addSystemMessage('❌ Netzwerkfehler beim Erstellen der Session');
    } finally {
        if (createBtn) {
            createBtn.disabled = false;
            createBtn.style.opacity = '1';
        }
    }
}

function handleHighscore() {
    addSystemMessage('High Score Tabelle wird geladen...');
    
    // Ici vous pourrez implémenter la logique pour afficher les scores
    // Par exemple, ouvrir une modal ou rediriger vers une page de scores
    
    setTimeout(() => {
        addSystemMessage('High Score Feature bald verfügbar!');
    }, 1000);
    
    console.log('📊 High Score demandé');
}

// ========================================
// 🎮 SIMULATION DES JOUEURS QUI REJOIGNENT
// ========================================

function startPlayerJoinSimulation() {
    if (playerJoinSimulation) {
        clearTimeout(playerJoinSimulation);
    }
    
    const simulatedPlayers = [
        { name: 'web-A1B2C3', avatar: '🕷️' },
        { name: 'web-D4E5F6', avatar: '👤' },
        { name: 'web-G7H8I9', avatar: '🤖' },
        { name: 'web-J1K2L3', avatar: '👾' }
    ];
    
    addSystemMessage('Simulation: VPN Controller erkennt...');
    
    // Simuler l'arrivée des joueurs un par un
    simulatedPlayers.forEach((playerData, index) => {
        playerJoinSimulation = setTimeout(() => {
            if (gameState.sessionActive && gameState.activePlayers < MAX_PLAYERS) {
                // Simuler la connexion d'un controller
                simulateControllerConnection(playerData, index);
            }
        }, (index + 1) * 3000); // Un joueur toutes les 3 secondes
    });
    
    // Après que tous les joueurs aient rejoint, simuler qu'ils deviennent prêts
    setTimeout(() => {
        if (gameState.sessionActive) {
            simulatePlayersGettingReady();
        }
    }, (simulatedPlayers.length + 1) * 3000);
}

function simulateControllerConnection(playerData, index) {
    addSystemMessage(`Controller #${index + 1} verbunden (${playerData.name})`);
    
    // Ajouter le joueur avec un ID de controller simulé
    const controllerId = `sim-controller-${Date.now()}-${index}`;
    const player = {
        id: Date.now() + index,
        name: playerData.name,
        avatar: playerData.avatar,
        ready: false,
        moves: 0,
        score: 0,
        connected: true,
        controllerId: controllerId
    };
    
    // Trouver le premier slot libre
    const emptySlotIndex = gameState.players.findIndex(p => !p);
    const slotIndex = emptySlotIndex === -1 ? gameState.players.length : emptySlotIndex;
    
    if (slotIndex < MAX_PLAYERS) {
        gameState.players[slotIndex] = player;
        gameState.activePlayers++;
        
        updateDisplay();
        generatePlayersGrid();
        
        addSystemMessage(`${player.name} ist der Session beigetreten`);
        console.log(`✅ Joueur simulé ajouté:`, player);
    }
}

function simulatePlayersGettingReady() {
    addSystemMessage('Simulation: Spieler werden bereit...');
    
    const activePlayers = gameState.players.filter(p => p);
    
    activePlayers.forEach((player, index) => {
        setTimeout(() => {
            if (player && gameState.sessionActive) {
                setPlayerReady(player.id, true);
            }
        }, index * 1000); // Un joueur devient prêt toutes les 1 seconde
    });
    
    // Vérifier si on peut démarrer le jeu
    setTimeout(() => {
        if (gameState.sessionActive && gameState.readyPlayers === gameState.activePlayers && gameState.activePlayers > 0) {
            addSystemMessage('Alle Spieler bereit! Spiel startet in 2 Sekunden...', true);
            setTimeout(() => {
                if (gameState.sessionActive) {
                    startGame();
                    startGameSimulation();
                }
            }, 2000);
        }
    }, activePlayers.length * 1000 + 500);
}

// ========================================
// 🎯 SIMULATION DU JEU EN COURS
// ========================================

function startGameSimulation() {
    addSystemMessage('🎮 Simulation du jeu démarrée!', true);
    gameState.currentRound = 1;
    updateDisplay();
    
    // Simuler les rounds de jeu
    simulateGameRounds();
    
    // Mettre à jour les stats des joueurs en temps réel
    startPlayerStatsSimulation();
}

function simulateGameRounds() {
    let currentRound = 1;
    const maxRounds = 8;
    
    const roundInterval = setInterval(() => {
        if (!gameState.sessionActive || gameState.status !== 'SPIEL LÄUFT') {
            clearInterval(roundInterval);
            return;
        }
        
        // Vérifier s'il reste des joueurs connectés
        const remainingPlayers = gameState.players.filter(p => p && p.connected);
        if (remainingPlayers.length <= 1) {
            clearInterval(roundInterval);
            endGameSimulation();
            return;
        }
        
        if (currentRound <= maxRounds) {
            gameState.currentRound = currentRound;
            updateDisplay();
            addSystemMessage(`🎯 Round ${currentRound} - Sequenz wird abgespielt...`);
            
            // Simuler que certains joueurs font des erreurs
            setTimeout(() => {
                simulatePlayerErrors(currentRound);
            }, 2000);
            
            currentRound++;
        } else {
            // Fin du jeu par rounds maximum
            clearInterval(roundInterval);
            endGameSimulation();
        }
    }, 4000); // Un nouveau round toutes les 4 secondes
    
    simulationIntervals.push(roundInterval);
}

function startPlayerStatsSimulation() {
    // Mettre à jour les moves et scores des joueurs
    const statsInterval = setInterval(() => {
        if (!gameState.sessionActive || gameState.status !== 'SPIEL LÄUFT') {
            clearInterval(statsInterval);
            return;
        }
        
        const activePlayers = gameState.players.filter(p => p && p.connected);
        
        activePlayers.forEach(player => {
            // Simuler l'augmentation des moves et scores
            if (Math.random() > 0.2) { // 80% de chance de progresser
                player.moves++;
                // Score basé sur le round actuel et un bonus
                const roundBonus = gameState.currentRound * 15;
                const randomBonus = Math.floor(Math.random() * 30);
                player.score += roundBonus + randomBonus;
            }
        });
        
        generatePlayersGrid();
        
    }, 1200); // Mise à jour toutes les 1.2 secondes
    
    simulationIntervals.push(statsInterval);
}

// Fonction pour créer et afficher le popup de classement
function showFinalRankingPopup() {
    // Calculer le classement final
    const finalResults = gameState.players
        .filter(p => p)
        .sort((a, b) => {
            // D'abord par statut (connecté en premier), puis par score
            if (a.connected !== b.connected) {
                return b.connected ? 1 : -1;
            }
            return b.score - a.score;
        });
    
    // Créer le popup
    const popup = document.createElement('div');
    popup.className = 'ranking-popup';
    popup.innerHTML = `
        <div class="ranking-content">
            <h2 class="ranking-title">🏆 ENDERGEBNIS</h2>
            <div class="ranking-subtitle">Simon Memory Champion</div>
            
            <div class="ranking-list">
                ${finalResults.map((player, index) => {
                    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '🏅';
                    const statusClass = player.connected ? 'winner' : 'eliminated';
                    const statusText = player.connected ? 'SIEGER' : 'ELIMINIERT';
                    
                    return `
                        <div class="ranking-item ${statusClass}" data-rank="${index + 1}">
                            <div class="ranking-medal">${medal}</div>
                            <div class="ranking-info">
                                <div class="ranking-player">
                                    <span class="player-avatar">${player.avatar}</span>
                                    <span class="player-name">${player.name}</span>
                                </div>
                                <div class="ranking-stats">
                                    <span class="score">${player.score} Punkte</span>
                                    <span class="moves">${player.moves} Moves</span>
                                    <span class="status ${statusClass}">${statusText}</span>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
            
            <div class="ranking-actions">
                <button class="ranking-btn primary" onclick="closeRankingPopup()">
                    🎮 Neue Session
                </button>
                <button class="ranking-btn secondary" onclick="closeRankingPopup(false)">
                    ❌ Schließen
                </button>
            </div>
        </div>
    `;
    
    // Ajouter les styles CSS pour le popup
    if (!document.getElementById('ranking-popup-styles')) {
        const styles = document.createElement('style');
        styles.id = 'ranking-popup-styles';
        styles.textContent = `
            .ranking-popup {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.9);
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 1000;
                animation: popupFadeIn 0.5s ease-out;
            }
            
            @keyframes popupFadeIn {
                0% { opacity: 0; transform: scale(0.8); }
                100% { opacity: 1; transform: scale(1); }
            }
            
            .ranking-content {
                background: var(--panel-bg);
                border: 3px solid var(--border-light);
                border-radius: 15px;
                padding: 30px;
                max-width: 500px;
                width: 90%;
                max-height: 80vh;
                overflow-y: auto;
                box-shadow: 0 20px 50px rgba(0, 0, 0, 0.8);
            }
            
            .ranking-title {
                font-family: var(--font-pixel);
                font-size: 24px;
                text-align: center;
                color: var(--accent-cyan);
                text-shadow: 0 0 15px var(--accent-cyan);
                margin-bottom: 10px;
            }
            
            .ranking-subtitle {
                font-family: var(--font-tech);
                font-size: 12px;
                text-align: center;
                color: var(--text-secondary);
                margin-bottom: 25px;
                letter-spacing: 2px;
            }
            
            .ranking-list {
                display: flex;
                flex-direction: column;
                gap: 12px;
                margin-bottom: 25px;
            }
            
            .ranking-item {
                display: flex;
                align-items: center;
                gap: 15px;
                background: var(--bg-gray);
                border: 2px solid var(--border-light);
                border-radius: 10px;
                padding: 15px;
                transition: all 0.3s ease;
                animation: rankingSlideIn 0.5s ease-out;
                animation-delay: calc(var(--rank, 1) * 0.1s);
                animation-fill-mode: both;
            }
            
            @keyframes rankingSlideIn {
                0% { opacity: 0; transform: translateX(-20px); }
                100% { opacity: 1; transform: translateX(0); }
            }
            
            .ranking-item.winner {
                border-color: var(--simon-green);
                box-shadow: 0 0 15px rgba(51, 255, 51, 0.2);
            }
            
            .ranking-item.eliminated {
                border-color: var(--simon-red);
                opacity: 0.7;
            }
            
            .ranking-medal {
                font-size: 24px;
                min-width: 40px;
                text-align: center;
            }
            
            .ranking-info {
                flex: 1;
                display: flex;
                justify-content: space-between;
                align-items: center;
            }
            
            .ranking-player {
                display: flex;
                align-items: center;
                gap: 10px;
            }
            
            .player-avatar {
                font-size: 18px;
            }
            
            .player-name {
                font-family: var(--font-tech);
                font-size: 12px;
                font-weight: 700;
                color: var(--text-primary);
            }
            
            .ranking-stats {
                display: flex;
                flex-direction: column;
                align-items: flex-end;
                gap: 2px;
                font-family: var(--font-tech);
                font-size: 10px;
            }
            
            .score {
                color: var(--accent-cyan);
                font-weight: 700;
            }
            
            .moves {
                color: var(--text-secondary);
            }
            
            .status {
                font-size: 8px;
                padding: 2px 6px;
                border-radius: 4px;
                text-transform: uppercase;
                font-weight: 700;
            }
            
            .status.winner {
                background: rgba(51, 255, 51, 0.2);
                color: var(--simon-green);
            }
            
            .status.eliminated {
                background: rgba(255, 51, 51, 0.2);
                color: var(--simon-red);
            }
            
            .ranking-actions {
                display: flex;
                gap: 15px;
                justify-content: center;
            }
            
            .ranking-btn {
                background: linear-gradient(135deg, #444, #666);
                border: 2px solid var(--border-light);
                color: var(--text-primary);
                font-family: var(--font-tech);
                font-size: 11px;
                padding: 12px 20px;
                border-radius: 8px;
                cursor: pointer;
                transition: all 0.3s ease;
                font-weight: 700;
                min-width: 120px;
            }
            
            .ranking-btn.primary {
                border-color: var(--simon-green);
                color: var(--simon-green);
            }
            
            .ranking-btn.primary:hover {
                background: linear-gradient(135deg, #555, #777);
                box-shadow: 0 0 20px rgba(51, 255, 51, 0.3);
            }
            
            .ranking-btn.secondary {
                border-color: var(--simon-red);
                color: var(--simon-red);
            }
            
            .ranking-btn.secondary:hover {
                background: linear-gradient(135deg, #555, #777);
                box-shadow: 0 0 20px rgba(255, 51, 51, 0.3);
            }
            
            @media (max-width: 480px) {
                .ranking-content {
                    padding: 20px;
                    margin: 20px;
                }
                
                .ranking-info {
                    flex-direction: column;
                    align-items: flex-start;
                    gap: 8px;
                }
                
                .ranking-stats {
                    align-items: flex-start;
                }
                
                .ranking-actions {
                    flex-direction: column;
                }
                
                .ranking-btn {
                    width: 100%;
                }
            }
        `;
        document.head.appendChild(styles);
    }
    
    // Ajouter le popup au DOM
    document.body.appendChild(popup);
    
    // Fonction globale pour fermer le popup
    window.closeRankingPopup = function(newSession = true) {
        const popup = document.querySelector('.ranking-popup');
        if (popup) {
            popup.style.animation = 'popupFadeOut 0.3s ease-out forwards';
            setTimeout(() => {
                popup.remove();
                if (newSession) {
                    resetSession();
                }
            }, 300);
        }
    };
    
    // Ajouter l'animation de sortie
    const exitAnimation = `
        @keyframes popupFadeOut {
            0% { opacity: 1; transform: scale(1); }
            100% { opacity: 0; transform: scale(0.8); }
        }
    `;
    
    if (!document.getElementById('popup-exit-animation')) {
        const exitStyles = document.createElement('style');
        exitStyles.id = 'popup-exit-animation';
        exitStyles.textContent = exitAnimation;
        document.head.appendChild(exitStyles);
    }
}

function simulatePlayerErrors(round) {
    const activePlayers = gameState.players.filter(p => p && p.connected);
    
    if (activePlayers.length <= 1) return;
    
    // Plus le round est élevé, plus il y a de chances d'erreur
    const baseErrorChance = 0.2 + (round * 0.05); // Commence à 20% et augmente
    
    activePlayers.forEach(player => {
        if (Math.random() < baseErrorChance && activePlayers.filter(p => p.connected).length > 1) {
            // Joueur fait une erreur et est éliminé
            player.connected = false;
            addSystemMessage(`❌ ${player.name} hat einen Fehler gemacht - eliminiert!`);
            
            // Mettre à jour l'affichage - le joueur reste visible mais grisé
            generatePlayersGrid();
        }
    });
}

function endGameSimulation() {
    addSystemMessage('🎮 Spiel beendet!', true);
    
    // Arrêter toutes les simulations
    simulationIntervals.forEach(interval => clearInterval(interval));
    simulationIntervals = [];
    
    // Déterminer le gagnant
    const remainingPlayers = gameState.players.filter(p => p && p.connected);
    const allPlayers = gameState.players.filter(p => p);
    
    if (remainingPlayers.length === 1) {
        addSystemMessage(`🏆 ${remainingPlayers[0].name} ist der Sieger!`, true);
    } else if (remainingPlayers.length === 0) {
        addSystemMessage('🎮 Alle Spieler eliminiert!');
    } else {
        // Plusieurs gagnants (rare)
        addSystemMessage(`🏆 Mehrere Sieger: ${remainingPlayers.map(p => p.name).join(', ')}!`, true);
    }
    
    // Afficher un bref résumé dans les messages
    addSystemMessage('📊 Erstelle Endergebnis...');
    
    // Attendre un peu puis afficher le popup de classement
    setTimeout(() => {
        showFinalRankingPopup();
    }, 2000);
}

// ========================================
// GESTION DES ÉVÉNEMENTS JOUEURS
// ========================================

function handlePlayerSlotClick(slot) {
    const slotIndex = parseInt(slot.dataset.slotIndex);
    
    if (!gameState.sessionActive) {
        addSystemMessage('Erstelle zuerst eine Session!');
        return;
    }
    
    // Pour l'instant, juste un message
    addSystemMessage(`Slot ${slotIndex + 1} bereit für Controller-Verbindung`);
    
    console.log(`🎮 Slot ${slotIndex} geklickt`);
}

// Fonction pour ajouter un joueur (sera appelée par la logique de controller)
function addPlayer(playerData) {
    if (!gameState.sessionActive) {
        console.warn('Aucune session active');
        return false;
    }
    
    if (gameState.activePlayers >= MAX_PLAYERS) {
        addSystemMessage('Session ist voll!');
        return false;
    }
    
    // Trouver le premier slot libre
    const emptySlotIndex = gameState.players.findIndex(p => !p);
    const slotIndex = emptySlotIndex === -1 ? gameState.players.length : emptySlotIndex;
    
    if (slotIndex >= MAX_PLAYERS) {
        addSystemMessage('Keine freien Plätze verfügbar!');
        return false;
    }
    
    // Créer le joueur avec l'état "waiting" par défaut (pas "ready")
    const player = {
        id: Date.now(),
        name: playerData.name || `Spieler-${slotIndex + 1}`,
        avatar: playerData.avatar || '🎮',
        ready: false, // Commencer avec "waiting" (false) au lieu de "ready" (true)
        moves: 0,
        score: 0,
        connected: true,
        controllerId: playerData.controllerId || null // Ajouter l'ID du contrôleur
    };
    
    // Ajouter le joueur
    gameState.players[slotIndex] = player;
    gameState.activePlayers++;
    
    // Mettre à jour l'affichage
    updateDisplay();
    generatePlayersGrid();
    
    // Message - indiquer que le joueur est en attente
    addSystemMessage(`${player.name} ist der Session beigetreten (wartet auf Bereitschaft)`);
    
    console.log(`✅ Joueur ajouté avec état "waiting":`, player);
    return true;
}

// Fonction pour marquer un joueur comme prêt
function setPlayerReady(playerId, ready = true) {
    const player = gameState.players.find(p => p && p.id === playerId);
    
    if (!player) {
        console.warn('Joueur non trouvé:', playerId);
        return false;
    }
    
    const wasReady = player.ready;
    player.ready = ready;
    
    // Mettre à jour le compteur de joueurs prêts
    if (ready && !wasReady) {
        gameState.readyPlayers++;
    } else if (!ready && wasReady) {
        gameState.readyPlayers--;
    }
    
    // Mettre à jour l'affichage
    updateDisplay();
    generatePlayersGrid();
    
    // Message
    const statusMsg = ready ? 'ist bereit' : 'ist nicht mehr bereit';
    addSystemMessage(`${player.name} ${statusMsg}`);
    
    console.log(`🎯 ${player.name} prêt: ${ready}`);
    return true;
}

// ========================================
// MISE À JOUR DE L'AFFICHAGE
// ========================================

function updateDisplay() {
    // Mettre à jour les statistiques
    updateStatValue('activePlayers', gameState.activePlayers);
    updateStatValue('readyCount', gameState.readyPlayers);
    updateStatValue('currentRound', gameState.currentRound);
    updateStatValue('gameStatus', gameState.status);
}

function updateStatValue(elementId, value) {
    const element = document.getElementById(elementId);
    if (element) {
        element.textContent = value;
        
        // Animation de mise à jour
        element.style.transform = 'scale(1.1)';
        setTimeout(() => {
            element.style.transform = 'scale(1)';
        }, 200);
    }
}

// ========================================
// SYSTÈME DE MESSAGES
// ========================================

function addSystemMessage(text, highlight = false) {
    const messageArea = document.getElementById('messageArea');
    if (!messageArea) return;
    
    const now = new Date();
    const timeStr = `[${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}]`;
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `system-message ${highlight ? 'highlight' : ''}`;
    messageDiv.innerHTML = `
        <span class="message-time">${timeStr}</span>
        <span class="message-text">${text}</span>
    `;
    
    messageArea.appendChild(messageDiv);
    messageArea.scrollTop = messageArea.scrollHeight;
    
    // Limiter le nombre de messages
    while (messageArea.children.length > 20) {
        messageArea.removeChild(messageArea.firstChild);
    }
    
    console.log(`📢 Message: ${text}`);
}

// ========================================
// FONCTIONS UTILITAIRES
// ========================================

function resetSession() {
    // Arrêter toutes les simulations
    if (playerJoinSimulation) {
        clearTimeout(playerJoinSimulation);
        playerJoinSimulation = null;
    }
    
    if (gameSimulation) {
        clearTimeout(gameSimulation);
        gameSimulation = null;
    }
    
    simulationIntervals.forEach(interval => clearInterval(interval));
    simulationIntervals = [];
    
    gameState.sessionActive = false;
    gameState.activePlayers = 0;
    gameState.readyPlayers = 0;
    gameState.currentRound = 0;
    gameState.status = 'WARTEN';
    gameState.players = [];
    
    updateDisplay();
    generatePlayersGrid();
    
    // Restaurer le bouton
    const createBtn = document.getElementById('createSessionBtn');
    if (createBtn) {
        createBtn.textContent = '🎯 Session Erstellen';
        createBtn.style.borderColor = 'var(--accent-cyan)';
        createBtn.style.color = 'var(--accent-cyan)';
    }
    
    addSystemMessage('Session zurückgesetzt');
    console.log('🔄 Session reset');

    // Stop receiving MQTT retained/live updates until a new session is created
    window.__allowLobbyUpdates = false;
}

// Fonction pour démarrer le jeu (quand tous les joueurs sont prêts)
function startGame() {
    if (gameState.activePlayers === 0) {
        addSystemMessage('Keine Spieler in der Session!');
        return false;
    }
    
    if (gameState.readyPlayers !== gameState.activePlayers) {
        addSystemMessage('Nicht alle Spieler sind bereit!');
        return false;
    }
    
    gameState.status = 'SPIEL LÄUFT';
    gameState.currentRound = 1;
    
    updateDisplay();
    addSystemMessage('🎮 Spiel startet!', true);
    
    console.log('🚀 Jeu démarré');
    return true;
}

// ========================================
// API POUR INTÉGRATION EXTERNE
// ========================================

// Exposer les fonctions principales pour utilisation externe
window.SimonLobby = {
    // Gestion des joueurs
    addPlayer: addPlayer,
    removePlayer: (playerId) => {
        const playerIndex = gameState.players.findIndex(p => p && p.id === playerId);
        if (playerIndex !== -1) {
            const player = gameState.players[playerIndex];
            gameState.players[playerIndex] = null;
            gameState.activePlayers--;
            if (player.ready) gameState.readyPlayers--;
            updateDisplay();
            generatePlayersGrid();
            addSystemMessage(`${player.name} hat die Session verlassen`);
            return true;
        }
        return false;
    },
    
    // Gestion des statuts
    setPlayerReady: setPlayerReady,
    
    // Gestion de la session
    createSession: handleCreateSession,
    resetSession: resetSession,
    startGame: startGame,
    
    // Informations
    getGameState: () => ({ ...gameState }),
    isSessionActive: () => gameState.sessionActive,
    areAllPlayersReady: () => gameState.activePlayers > 0 && gameState.readyPlayers === gameState.activePlayers,
    
    // Messages
    addMessage: addSystemMessage,
    
    // Simulation (pour tests)
    startPlayerJoinSimulation: startPlayerJoinSimulation,
    startGameSimulation: startGameSimulation
};

// ========================================
// ÉVÉNEMENTS GLOBAUX
// ========================================

// Gérer la fermeture de la page
window.addEventListener('beforeunload', function(e) {
    if (gameState.sessionActive && gameState.activePlayers > 0) {
        e.preventDefault();
        e.returnValue = 'Eine aktive Session läuft. Wirklich verlassen?';
        return e.returnValue;
    }
});

// Gérer les erreurs JavaScript
window.addEventListener('error', function(e) {
    console.error('❌ Erreur JavaScript:', e.error);
    addSystemMessage('Ein Fehler ist aufgetreten. Bitte Seite neu laden.');
});

// ========================================
// FONCTIONS DE DÉVELOPPEMENT
// ========================================

// Fonctions utiles pour les tests (à supprimer en production)
function debugAddTestPlayers() {
    if (!gameState.sessionActive) {
        handleCreateSession();
    }
    
    const testPlayers = [
        { name: 'TestSpieler1', avatar: '🕷️' },
        { name: 'TestSpieler2', avatar: '👤' },
        { name: 'TestSpieler3', avatar: '🤖' }
    ];
    
    testPlayers.forEach((playerData, index) => {
        setTimeout(() => {
            addPlayer(playerData);
            if (index === 0) {
                // Le premier joueur est automatiquement prêt après 2 secondes
                setTimeout(() => {
                    const player = gameState.players.find(p => p && p.name === playerData.name);
                    if (player) setPlayerReady(player.id, true);
                }, 2000);
            }
        }, index * 1000);
    });
}

// Exposer les fonctions de debug en mode développement
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    window.debugLobby = {
        addTestPlayers: debugAddTestPlayers,
        resetSession: resetSession,
        getState: () => gameState,
        startGameSim: startGameSimulation,
        startPlayerSim: startPlayerJoinSimulation
    };
    
    console.log('🛠️ Mode développement activé. Utilisez window.debugLobby pour les tests.');
}

// ========================================
// GESTION DES NOTIFICATIONS MQTT
// ========================================

function handlePlayerLeftNotification(data) {
    const playerId = data.playerId;
    const username = data.username;
    const controllerId = data.controllerId;
    
    console.log(`📤 Joueur a quitté la session: ${username} (ID: ${playerId}, Controller: ${controllerId})`);
    
    // Supprimer le joueur de la liste locale
    const playerIndex = gameState.players.findIndex(p => p && p.id === playerId);
    if (playerIndex !== -1) {
        const player = gameState.players[playerIndex];
        gameState.players[playerIndex] = null;
        gameState.activePlayers--;
        
        // Mettre à jour le compteur de joueurs prêts si nécessaire
        if (player.ready) {
            gameState.readyPlayers--;
        }
        
        // Mettre à jour l'affichage
        updateDisplay();
        generatePlayersGrid();
        
        // Ajouter un message système
        addSystemMessage(`${username} hat die Session verlassen`);
        
        console.log(`❌ Joueur supprimé du lobby: ${username}`);
        
        // Vérifier s'il reste des joueurs dans la session
        if (gameState.activePlayers === 0) {
            addSystemMessage('🏁 Alle Spieler haben die Session verlassen. Session beendet.');
            // Optionnel : réinitialiser la session
            // resetSession();
        } else if (gameState.activePlayers === 1) {
            addSystemMessage('👤 Nur noch ein Spieler in der Session. Warten auf weitere Spieler...');
        }
    } else {
        console.warn(`⚠️ Joueur non trouvé pour la notification de déconnexion: ID ${playerId}`);
    }
}

function handlePlayerJoinedNotification(data) {
    const playerId = data.playerId;
    const username = data.username;
    const avatarId = data.avatarId;
    const controllerId = data.controllerId;
    
    console.log(`📥 Nouveau joueur dans la session: ${username} (ID: ${playerId}, Controller: ${controllerId})`);
    
    // Ajouter le joueur à la liste locale
    const playerData = {
        id: playerId,
        name: username,
        avatar: avatarFromId(avatarId),
        avatarId: avatarId, // Stocker l'ID de l'avatar pour l'affichage
        ready: false, // Les nouveaux joueurs commencent toujours non prêts
        moves: 0,
        score: 0,
        connected: true,
        controllerId: controllerId // Stocker l'ID du contrôleur
    };
    
    // Trouver un slot vide
    const emptySlotIndex = gameState.players.findIndex(p => !p);
    if (emptySlotIndex !== -1) {
        gameState.players[emptySlotIndex] = playerData;
        gameState.activePlayers++;
        
        // Mettre à jour l'affichage
        updateDisplay();
        generatePlayersGrid();
        
        // Ajouter un message système
        addSystemMessage(`${username} ist der Session beigetreten`);
        
        console.log(`✅ Joueur ajouté au lobby: ${username} dans le slot ${emptySlotIndex}`);
        
        // Vérifier si c'est le premier joueur et afficher un message spécial
        if (gameState.activePlayers === 1) {
            addSystemMessage('🎮 Erste Spieler in der Session! Warten auf weitere Spieler...');
        }
    } else {
        console.warn(`⚠️ Aucun slot vide disponible pour le joueur ${username}`);
        addSystemMessage(`⚠️ Kein freier Slot für ${username} verfügbar`);
    }
}

function handlePlayerReadyNotification(data) {
    const playerId = data.playerId;
    const isReady = data.isReady;
    const controllerId = data.controllerId;
    
    console.log(`🎯 Joueur change de statut: ID ${playerId}, Ready: ${isReady}, Controller: ${controllerId}`);
    
    // Mettre à jour le statut du joueur
    const player = gameState.players.find(p => p && p.id === playerId);
    if (player) {
        const wasReady = player.ready;
        player.ready = isReady;
        
        // Mettre à jour le compteur de joueurs prêts
        if (isReady && !wasReady) {
            gameState.readyPlayers++;
        } else if (!isReady && wasReady) {
            gameState.readyPlayers--;
        }
        
        // Mettre à jour l'affichage
        updateDisplay();
        generatePlayersGrid();
        
        const statusText = isReady ? 'bereit' : 'nicht bereit';
        addSystemMessage(`${player.name} ist ${statusText}`);
        
        console.log(`✅ Statut du joueur mis à jour: ${player.name} - Ready: ${isReady}`);
        
        // Vérifier si tous les joueurs sont prêts pour démarrer le jeu
        if (gameState.activePlayers > 0 && gameState.readyPlayers === gameState.activePlayers) {
            addSystemMessage('🎮 Alle Spieler sind bereit! Das Spiel kann starten!');
        }
    } else {
        console.warn(`⚠️ Joueur non trouvé pour la notification ready: ID ${playerId}`);
    }
}

// ========================================
// GESTION DES CONTRÔLEURS
// ========================================

// Ces fonctions seront connectées à votre système de contrôleurs VPN
function handleControllerConnection(controllerData) {
    // Fonction appelée quand un contrôleur se connecte
    addSystemMessage(`🎮 Contrôleur connecté: ${controllerData.controllerId || 'Inconnu'}`);
    console.log('[LOBBY] Contrôleur connecté:', controllerData);
}

function handleControllerDisconnection(controllerData) {
    // Fonction appelée quand un contrôleur se déconnecte
    addSystemMessage(`🔌 Contrôleur déconnecté: ${controllerData.controllerId || 'Inconnu'}`);
    console.log('[LOBBY] Contrôleur déconnecté:', controllerData);
}

// ========================================
// GESTION DES DEMANDES DES CONTRÔLEURS
// ========================================

/**
 * Gère la demande d'un contrôleur de rejoindre une session
 */
function handleControllerJoinRequest(data) {
    console.log('[LOBBY] Controller join request received:', data);
    
    try {
        const { requestId, controllerId, playerId, username, avatarId } = data;
        
        // Vérifier si une session est active
        if (!gameState.sessionActive) {
            // Créer une nouvelle session si aucune n'existe
            gameState.sessionActive = true;
            gameState.status = 'WARTEN';
            addSystemMessage(`🎮 Nouvelle session créée automatiquement pour ${username}`);
        }
        
        // Trouver un slot libre
        let slotIndex = -1;
        for (let i = 0; i < gameState.players.length; i++) {
            if (!gameState.players[i]) {
                slotIndex = i;
                break;
            }
        }
        
        if (slotIndex === -1) {
            // Aucun slot libre
            sendJoinResponse(requestId, false, 'Session ist voll');
            return;
        }
        
        // Ajouter le joueur
        const playerData = {
            id: playerId || `player_${Date.now()}`,
            name: username,
            avatar: avatarId ? avatarFromId(avatarId) : '🎮',
            avatarId: avatarId,
            ready: false,
            moves: 0,
            score: 0,
            connected: true,
            controllerId: controllerId
        };
        
        gameState.players[slotIndex] = playerData;
        gameState.activePlayers++;
        
        // Mettre à jour l'affichage
        updateDisplay();
        
        // Envoyer la réponse de succès
        sendJoinResponse(requestId, true, {
            sessionId: 'session_' + Date.now(),
            playerId: playerData.id,
            slotIndex: slotIndex
        });
        
        addSystemMessage(`🎮 ${username} ist der Session beigetreten`);
        console.log(`[LOBBY] Player ${username} joined session at slot ${slotIndex}`);
        
    } catch (error) {
        console.error('[LOBBY] Error handling controller join request:', error);
        sendJoinResponse(data.requestId, false, 'Fehler beim Beitreten der Session');
    }
}

/**
 * Gère la demande d'un contrôleur de quitter une session
 */
function handleControllerLeaveRequest(data) {
    console.log('[LOBBY] Controller leave request received:', data);
    
    try {
        const { requestId, controllerId, playerId, username } = data;
        
        // Trouver le joueur dans la session
        let slotIndex = -1;
        for (let i = 0; i < gameState.players.length; i++) {
            if (gameState.players[i] && 
                (gameState.players[i].controllerId === controllerId || 
                 gameState.players[i].id === playerId)) {
                slotIndex = i;
                break;
            }
        }
        
        if (slotIndex === -1) {
            // Joueur non trouvé
            sendLeaveResponse(requestId, false, 'Spieler nicht in der Session gefunden');
            return;
        }
        
        // Retirer le joueur
        const player = gameState.players[slotIndex];
        gameState.players[slotIndex] = null;
        gameState.activePlayers--;
        
        // Si le joueur était prêt, décrémenter le compteur
        if (player.ready) {
            gameState.readyPlayers--;
        }
        
        // Vérifier si la session doit être fermée
        if (gameState.activePlayers === 0) {
            gameState.sessionActive = false;
            gameState.status = 'WARTEN';
            addSystemMessage('🔌 Session beendet - keine Spieler mehr');
        }
        
        // Mettre à jour l'affichage
        updateDisplay();
        
        // Envoyer la réponse de succès
        sendLeaveResponse(requestId, true);
        
        addSystemMessage(`🔌 ${player.name} hat die Session verlassen`);
        console.log(`[LOBBY] Player ${player.name} left session from slot ${slotIndex}`);
        
    } catch (error) {
        console.error('[LOBBY] Error handling controller leave request:', error);
        sendLeaveResponse(data.requestId, false, 'Fehler beim Verlassen der Session');
    }
}

/**
 * Gère la demande d'un contrôleur de changer son état ready
 */
function handleControllerReadyRequest(data) {
    console.log('[LOBBY] Controller ready request received:', data);
    
    try {
        const { requestId, controllerId, playerId, ready } = data;
        
        // Trouver le joueur dans la session
        let slotIndex = -1;
        for (let i = 0; i < gameState.players.length; i++) {
            if (gameState.players[i] && 
                (gameState.players[i].controllerId === controllerId || 
                 gameState.players[i].id === playerId)) {
                slotIndex = i;
                break;
            }
        }
        
        if (slotIndex === -1) {
            // Joueur non trouvé
            sendReadyResponse(requestId, false, 'Spieler nicht in der Session gefunden');
            return;
        }
        
        // Mettre à jour l'état ready
        const player = gameState.players[slotIndex];
        const wasReady = player.ready;
        player.ready = ready;
        
        // Mettre à jour le compteur de joueurs prêts
        if (wasReady && !ready) {
            gameState.readyPlayers--;
        } else if (!wasReady && ready) {
            gameState.readyPlayers++;
        }
        
        // Mettre à jour l'affichage
        updateDisplay();
        
        // Envoyer la réponse de succès
        sendReadyResponse(requestId, true, {
            sessionId: 'session_' + Date.now(),
            playerId: player.id,
            ready: ready
        });
        
        const statusText = ready ? 'bereit' : 'nicht bereit';
        addSystemMessage(`🎮 ${player.name} ist ${statusText}`);
        console.log(`[LOBBY] Player ${player.name} ready status changed to ${ready}`);
        
    } catch (error) {
        console.error('[LOBBY] Error handling controller ready request:', error);
        sendReadyResponse(data.requestId, false, 'Fehler beim Ändern des Ready-Status');
    }
}

// ========================================
// FONCTIONS D'ENVOI DE RÉPONSES MQTT
// ========================================

/**
 * Envoie une réponse de succès/échec pour une demande de rejoindre une session
 */
function sendJoinResponse(requestId, success, data) {
    const response = {
        requestId: requestId,
        success: success,
        timestamp: new Date().toISOString()
    };
    
    if (success && data) {
        response.session = data;
    } else if (!success) {
        response.error = data;
    }
    
    window.lobbyMqttService.client.publish('lobby/session/join/response', JSON.stringify(response));
    console.log('[LOBBY] Sent join response:', response);
}

/**
 * Envoie une réponse de succès/échec pour une demande de quitter une session
 */
function sendLeaveResponse(requestId, success, error = null) {
    const response = {
        requestId: requestId,
        success: success,
        timestamp: new Date().toISOString()
    };
    
    if (!success && error) {
        response.error = error;
    }
    
    window.lobbyMqttService.client.publish('lobby/session/leave/response', JSON.stringify(response));
    console.log('[LOBBY] Sent leave response:', response);
}

/**
 * Envoie une réponse de succès/échec pour une demande de changement d'état ready
 */
function sendReadyResponse(requestId, success, data = null) {
    const response = {
        requestId: requestId,
        success: success,
        timestamp: new Date().toISOString()
    };
    
    if (success && data) {
        response.session = data;
    } else if (!success) {
        response.error = data;
    }
    
    window.lobbyMqttService.client.publish('lobby/session/ready/response', JSON.stringify(response));
    console.log('[LOBBY] Sent ready response:', response);
}

// ========================================
// FONCTIONS UTILITAIRES
// ========================================

/**
 * Formate un timestamp en format lisible
 */
function formatTimestamp(timestamp) {
    if (!timestamp) return 'N/A';
    
    try {
        const date = new Date(timestamp);
        return date.toLocaleTimeString('de-DE', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    } catch (error) {
        console.warn('Erreur de formatage de timestamp:', error);
        return 'N/A';
    }
}

/**
 * Vérifie si une session peut démarrer
 */
function canStartGame() {
    return gameState.activePlayers >= 2 && gameState.readyPlayers >= 2;
}

/**
 * Nettoie les intervalles de simulation
 */
function cleanupSimulationIntervals() {
    simulationIntervals.forEach(interval => {
        if (interval) clearInterval(interval);
    });
    simulationIntervals = [];
}

/**
 * Initialise les variables globales
 */
function initializeGlobalVariables() {
    gameState = {
        activePlayers: 0,
        readyPlayers: 0,
        currentRound: 0,
        status: 'WARTEN',
        sessionActive: false,
        players: []
    };
    
    simulationIntervals = [];
    playerJoinSimulation = null;
    gameSimulation = null;
}

// ========================================
// EXPOSITION DES FONCTIONS DE DEBUG
// ========================================

// Exposer les fonctions de debug en mode développement
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    window.debugLobby = {
        addTestPlayers: debugAddTestPlayers,
        resetSession: resetSession,
        startSimulation: startPlayerJoinSimulation,
        gameState: () => gameState,
        cleanup: cleanupSimulationIntervals
    };
    
    console.log('🛠️ Mode développement activé. Utilisez window.debugLobby pour les tests.');
}

// ========================================
// GESTIONNAIRE D'ERREURS GLOBAL
// ========================================

window.addEventListener('error', function(e) {
    console.error('❌ Erreur JavaScript:', e.error);
    addSystemMessage('❌ Erreur JavaScript détectée', true);
});

window.addEventListener('unhandledrejection', function(e) {
    console.error('❌ Promesse rejetée non gérée:', e.reason);
    addSystemMessage('❌ Erreur de promesse détectée', true);
});

// ========================================
// EXPORTATION POUR TESTS
// ========================================

// Exporter les fonctions principales pour les tests
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        gameState,
        addPlayer,
        removePlayer,
        setPlayerReady,
        updateDisplay,
        resetSession,
        startGame
    };
}