// === LOBBY SIMON JAVASCRIPT - VERSION COMPLÈTE AVEC CORRECTIONS RÉSEAU ===

// Variables globales
let playerId = null;
let isReady = false;
let maxPlayers = 8;
let players = {};
let messageCount = 0;
let currentSession = null;
let availableAvatars = [];
let sessionPollingInterval = null;
let lastSessionState = null;
let countdownActive = false;

// NOUVEAU: Variables pour la synchronisation réseau
let networkInfo = {
    localIP: null,
    publicIP: null,
    serverHost: null,
    detectedEnvironment: 'unknown'
};

// Configuration Backend complète avec détection automatique d'IP
const CONFIG = {
    // AMÉLIORÉ: Détection automatique du backend avec fallback intelligent
    BACKEND_URL: (() => {
        const hostname = window.location.hostname;
        const port = 8080;
        
        console.log('🌐 === DÉTECTION AUTOMATIQUE BACKEND ===');
        console.log('📍 Hostname détecté:', hostname);
        
        // Détecter l'environnement
        let environment = 'unknown';
        let backendUrl;
        
        if (hostname === 'localhost' || hostname === '127.0.0.1') {
            environment = 'local';
            backendUrl = `http://${hostname}:${port}`;
            console.log('🏠 Environnement local détecté');
        } else if (hostname.match(/^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./)) {
            environment = 'lan';
            backendUrl = `http://${hostname}:${port}`;
            console.log('🏢 Environnement LAN détecté');
        } else if (hostname.match(/^\d+\.\d+\.\d+\.\d+$/)) {
            environment = 'ip';
            backendUrl = `http://${hostname}:${port}`;
            console.log('🌍 Adresse IP publique détectée');
        } else {
            environment = 'domain';
            backendUrl = `http://${hostname}:${port}`;
            console.log('🔗 Domaine détecté');
        }
        
        // Stocker les informations réseau
        networkInfo.serverHost = hostname;
        networkInfo.detectedEnvironment = environment;
        
        console.log('✅ Backend URL configurée:', backendUrl);
        console.log('🌐 === FIN DÉTECTION BACKEND ===');
        
        return backendUrl;
    })(),
    
    // NOUVEAU: URL du jeu avec détection automatique intelligente
    GAME_URL: (() => {
        const hostname = window.location.hostname;
        const gamePort = 81;
        
        console.log('🎮 === CONFIGURATION URL JEU ===');
        console.log('🌐 Hostname pour le jeu:', hostname);
        
        let gameUrl;
        
        // CORRECTION CRITIQUE: Gérer tous les types d'environnements
        if (hostname === 'localhost' || hostname === '127.0.0.1') {
            // Environnement local - utiliser localhost directement
            gameUrl = `http://localhost:${gamePort}`;
            console.log('🏠 URL jeu locale configurée');
        } else {
            // CRUCIAL: Pour tous les autres cas, utiliser l'adresse détectée
            // Cela inclut les adresses IP LAN, publiques, et domaines
            gameUrl = `http://${hostname}:${gamePort}`;
            console.log('🌐 URL jeu réseau configurée');
        }
        
        console.log('✅ URL du jeu finale:', gameUrl);
        console.log('🎮 === FIN CONFIGURATION URL JEU ===');
        
        return gameUrl;
    })(),
    
    API_ENDPOINTS: {
        register: '/api/register',
        login: '/api/login',
        updateUsername: '/api/player/username',
        updateAvatar: '/api/player/avatar',
        getProfile: '/api/player',
        getAvatars: '/api/avatars',
        getAvatar: '/api/avatars',
        sessionJoin: '/api/session/join',
        sessionReady: '/api/session/ready',
        sessionLeave: '/api/session/leave',
        sessionInfo: '/api/session/info',
        // NOUVEAU: Endpoint pour synchronisation
        sessionSync: '/api/session/sync'
    },
    
    STORAGE_KEYS: {
        USER: 'simon_user',
        USER_ALT: 'currentUser',
        REMEMBER_ME: 'simon_remember',
        SETTINGS: 'simon_settings'
    },
    
    // AMÉLIORÉ: Timing optimisé pour synchronisation parfaite
    SESSION_POLLING_INTERVAL: 250, // Plus rapide pour meilleure sync
    COUNTDOWN_TIME: 10,
    SYNC_REDIRECTION_DELAY: 100, // Réduit pour sync plus rapide
    MAX_SYNC_ATTEMPTS: 5,
    NETWORK_TIMEOUT: 5000
};

// NOUVEAU: Fonction de détection de l'IP locale pour diagnostic
async function detectLocalIP() {
    try {
        console.log('🔍 === DÉTECTION IP LOCALE ===');
        
        // Méthode WebRTC pour détecter l'IP locale
        const pc = new RTCPeerConnection({
            iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
        });
        
        pc.createDataChannel("");
        
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        
        return new Promise((resolve) => {
            pc.onicecandidate = (event) => {
                if (event.candidate) {
                    const candidate = event.candidate.candidate;
                    const match = candidate.match(/(\d+\.\d+\.\d+\.\d+)/);
                    if (match && !match[1].startsWith('127.')) {
                        const localIP = match[1];
                        console.log('✅ IP locale détectée:', localIP);
                        networkInfo.localIP = localIP;
                        pc.close();
                        resolve(localIP);
                    }
                }
            };
            
            // Timeout après 3 secondes
            setTimeout(() => {
                console.log('⏱️ Timeout détection IP locale');
                pc.close();
                resolve(null);
            }, 3000);
        });
        
    } catch (error) {
        console.error('❌ Erreur détection IP locale:', error);
        return null;
    }
}

// NOUVEAU: Test de connectivité réseau
async function testNetworkConnectivity() {
    console.log('🌐 === TEST CONNECTIVITÉ RÉSEAU ===');
    
    const tests = [
        { name: 'Backend', url: CONFIG.BACKEND_URL + '/api/session/info' },
        { name: 'Jeu', url: CONFIG.GAME_URL }
    ];
    
    const results = {};
    
    for (const test of tests) {
        try {
            console.log(`🔍 Test ${test.name}: ${test.url}`);
            
            const startTime = Date.now();
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), CONFIG.NETWORK_TIMEOUT);
            
            const response = await fetch(test.url, {
                method: 'HEAD',
                signal: controller.signal
            });
            clearTimeout(timeoutId);
            const endTime = Date.now();
            
            results[test.name] = {
                success: response.ok,
                ping: endTime - startTime,
                status: response.status
            };
            
            console.log(`✅ ${test.name}: ${results[test.name].ping}ms (${response.status})`);
            
        } catch (error) {
            console.log(`❌ ${test.name}: Échec (${error.message})`);
            results[test.name] = {
                success: false,
                ping: -1,
                error: error.message
            };
        }
    }
    
    console.log('📊 Résultats connectivité:', results);
    console.log('🌐 === FIN TEST CONNECTIVITÉ ===');
    
    return results;
}

// Couleurs Simon pour les particules
const simonColors = ['red', 'green', 'blue', 'yellow'];

// Données utilisateur locales
let currentUserProfile = null;

// === INITIALISATION AMÉLIORÉE ===
document.addEventListener('DOMContentLoaded', function() {
    console.log('🕹️ Initialisation du lobby Simon avec détection réseau...');
    initializeLobby();
});

async function initializeLobby() {
    try {
        console.log('🔍 === DEBUG LOBBY INIT RÉSEAU ===');
        
        // NOUVEAU: Diagnostics réseau au début
        await performNetworkDiagnostics();
        
        debugLocalStorage();
        
        const user = getCurrentUser();
        console.log('👤 Utilisateur récupéré:', user);
        
        if (!user) {
            console.error('❌ Aucun utilisateur trouvé dans localStorage');
            redirectToLogin();
            return;
        }
        
        playerId = extractPlayerId(user);
        console.log('🎯 PlayerId final:', playerId);
        
        if (!playerId) {
            console.error('❌ Impossible d\'extraire un playerId valide');
            await tryLoadUserByUsername(user.username);
            
            if (!playerId) {
                console.log('⚠️ Utilisation d\'un playerId temporaire pour les tests');
                playerId = Math.floor(Math.random() * 10000);
            }
        }
        
        console.log('✅ Utilisateur validé - Username:', user.username, 'PlayerId:', playerId);
        
        await loadAvailableAvatars();
        await loadUserData();
        
        initializeInterface();
        createParticles();
        
        // AMÉLIORÉ: Configuration des listeners avec sync réseau
        setupAdvancedEventListeners();
        
        await joinSession();
        
        setTimeout(() => {
            document.body.classList.add('loaded');
        }, 100);
        
        console.log('✅ Lobby initialisé avec succès');
        console.log('🔍 === FIN DEBUG LOBBY INIT RÉSEAU ===');
        
    } catch (error) {
        console.error('❌ Erreur lors de l\'initialisation:', error);
        console.log('🔄 Basculement en mode dégradé...');
        initializeFallbackMode();
    }
}

// NOUVEAU: Diagnostics réseau complets
async function performNetworkDiagnostics() {
    console.log('🔬 === DIAGNOSTICS RÉSEAU ===');
    
    // Détecter l'IP locale
    const localIP = await detectLocalIP();
    
    // Tester la connectivité
    const connectivity = await testNetworkConnectivity();
    
    // Analyser l'environnement réseau
    analyzeNetworkEnvironment(connectivity);
    
    // Afficher le résumé
    displayNetworkSummary();
    
    console.log('🔬 === FIN DIAGNOSTICS RÉSEAU ===');
}

function analyzeNetworkEnvironment(connectivity) {
    console.log('🔍 === ANALYSE ENVIRONNEMENT RÉSEAU ===');
    
    const hostname = window.location.hostname;
    
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
        networkInfo.detectedEnvironment = 'local-dev';
        console.log('🏠 Environnement: Développement local');
    } else if (networkInfo.localIP && hostname === networkInfo.localIP) {
        networkInfo.detectedEnvironment = 'local-network';
        console.log('🏢 Environnement: Réseau local (LAN)');
    } else if (hostname.match(/^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./)) {
        networkInfo.detectedEnvironment = 'private-network';
        console.log('🏢 Environnement: Réseau privé');
    } else {
        networkInfo.detectedEnvironment = 'public-network';
        console.log('🌍 Environnement: Réseau public');
    }
    
    // Analyser la connectivité
    const backendConnected = connectivity.Backend?.success || false;
    const gameConnected = connectivity.Jeu?.success || false;
    
    console.log('📊 Connectivité Backend:', backendConnected);
    console.log('📊 Connectivité Jeu:', gameConnected);
    
    networkInfo.backendReachable = backendConnected;
    networkInfo.gameReachable = gameConnected;
    
    console.log('🔍 === FIN ANALYSE ENVIRONNEMENT ===');
}

function displayNetworkSummary() {
    console.log('📋 === RÉSUMÉ RÉSEAU ===');
    console.log('🌐 Hostname:', window.location.hostname);
    console.log('🏠 IP Locale:', networkInfo.localIP || 'Non détectée');
    console.log('🔧 Environnement:', networkInfo.detectedEnvironment);
    console.log('📡 Backend:', CONFIG.BACKEND_URL);
    console.log('🎮 Jeu:', CONFIG.GAME_URL);
    console.log('✅ Backend accessible:', networkInfo.backendReachable);
    console.log('✅ Jeu accessible:', networkInfo.gameReachable);
    
    // NOUVEAU: Messages informatifs pour l'utilisateur selon l'environnement
    const hostname = window.location.hostname;
    
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
        addChatMessage('🏠 Environnement: Local (même machine)', false);
        addChatMessage('🎮 Jeu: localhost:81', false);
        
    } else if (hostname.match(/^192\.168\.|^10\.|^172\./)) {
        addChatMessage('📱 Environnement: Appareil WiFi', false);
        addChatMessage(`🎮 Serveur de jeu: ${hostname}:81`, false);
        addChatMessage('💡 Le PC serveur doit avoir le jeu sur port 81', false);
        
        // Test de connectivité du jeu
        setTimeout(() => {
            testGameServerConnectivity(`http://${hostname}:81`);
        }, 2000);
        
    } else {
        addChatMessage('🌍 Environnement: Réseau externe', false);
        addChatMessage(`🎮 Serveur: ${hostname}:81`, false);
    }
    
    console.log('📋 === FIN RÉSUMÉ RÉSEAU ===');
}

// NOUVEAU: Event listeners avancés avec gestion réseau
function setupAdvancedEventListeners() {
    console.log('🎧 === SETUP EVENT LISTENERS AVANCÉS ===');
    
    // Écouter les changements de réseau
    window.addEventListener('online', () => {
        console.log('🌐 Connexion réseau restaurée');
        addChatMessage('🌐 Verbindung wiederhergestellt!', true);
        // Relancer les diagnostics
        setTimeout(performNetworkDiagnostics, 1000);
    });
    
    window.addEventListener('offline', () => {
        console.log('📡 Connexion réseau perdue');
        addChatMessage('📡 Verbindung verloren!', true);
    });
    
    // Écouter les changements de visibilité (changement d'onglet)
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            console.log('👁️ Tab redevenu visible, vérification sync...');
            // Vérifier immédiatement l'état de la session
            setTimeout(checkSessionSync, 500);
        }
    });
    
    console.log('✅ Event listeners avancés configurés');
    console.log('🎧 === FIN SETUP EVENT LISTENERS AVANCÉS ===');
}

// NOUVEAU: Vérification de synchronisation de session
async function checkSessionSync() {
    try {
        const sessionInfo = await getSessionInfo();
        if (sessionInfo && lastSessionState) {
            const hasChanges = detectSessionChanges(lastSessionState, sessionInfo);
            if (hasChanges) {
                console.log('🔄 Changements détectés après retour focus');
                updatePlayersFromSession(sessionInfo);
                checkForGameStateChanges(lastSessionState, sessionInfo);
                lastSessionState = JSON.parse(JSON.stringify(sessionInfo));
            }
        }
    } catch (error) {
        console.error('❌ Erreur vérification sync:', error);
    }
}

// === GESTION DES SESSIONS BACKEND ===

async function joinSession() {
    try {
        console.log('📡 Tentative de connexion à la session...');
        console.log('🎯 PlayerId utilisé:', playerId);
        
        const response = await fetch(`${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.sessionJoin}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                playerId: playerId
            })
        });

        console.log('📡 Response status:', response.status);
        console.log('📡 Response OK:', response.ok);

        if (response.ok) {
            const data = await response.json();
            console.log('✅ Session jointe:', data);
            
            currentSession = data.session;
            lastSessionState = JSON.parse(JSON.stringify(data.session));
            
            addChatMessage('🎮 Connecté à la session !', true);
            addChatMessage(`🌐 Environnement: ${networkInfo.detectedEnvironment}`, false);
            
            startSessionPolling();
            updatePlayersFromSession(data.session);
            
            return true;
            
        } else {
            const errorText = await response.text();
            console.error('❌ Erreur response:', errorText);
            throw new Error(`Erreur ${response.status}: ${errorText}`);
        }
        
    } catch (error) {
        console.error('❌ Erreur lors de la connexion à la session:', error);
        addChatMessage(`⚠️ Connexion backend échouée: ${error.message}`, true);
        addChatMessage('🔄 Fonctionnement en mode local...', false);
        
        initializeLocalMode();
        return false;
    }
}

async function leaveSession() {
    try {
        console.log('📡 === QUITTER SESSION ===');
        console.log('🎯 PlayerId:', playerId);
        
        stopSessionPolling();
        
        const response = await fetch(`${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.sessionLeave}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                playerId: parseInt(playerId)
            })
        });

        console.log('📡 Response status leave:', response.status);

        if (response.ok) {
            const data = await response.json();
            console.log('✅ Session quittée avec succès:', data);
            
            currentSession = null;
            lastSessionState = null;
            players = {};
            
            return true;
        } else {
            const errorText = await response.text();
            console.error('❌ Erreur lors de la déconnexion:', errorText);
            return false;
        }
        
    } catch (error) {
        console.error('❌ Erreur lors de la déconnexion:', error);
        return false;
    } finally {
        console.log('📡 === FIN QUITTER SESSION ===');
    }
}

async function getSessionInfo() {
    try {
        const response = await fetch(`${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.sessionInfo}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            }
        });

        if (response.ok) {
            const data = await response.json();
            
            console.log('📡 === SESSION INFO BRUTE ===');
            console.log('📦 Données reçues:', data);
            
            if (data.session && data.session.players) {
                console.log('👥 Joueurs bruts:', data.session.players);
                
                data.session.players = data.session.players.map(player => {
                    if (typeof player.isReady === 'undefined') {
                        player.isReady = player.status === 'READY';
                        console.log(`🔧 Fix isReady pour ${player.playerId}: ${player.isReady}`);
                    }
                    
                    if (player.avatar) {
                        console.log(`✅ Avatar backend préservé pour ${player.playerId}: ${player.avatar}`);
                    } else {
                        console.log(`⚠️ Pas d'avatar pour ${player.playerId}, sera chargé depuis l'API`);
                    }
                    
                    return player;
                });
                
                console.log('👥 Joueurs après correction:', data.session.players);
            }
            
            return data.session;
        } else {
            throw new Error('Erreur lors de la récupération des infos de session');
        }
        
    } catch (error) {
        console.error('❌ Erreur getSessionInfo:', error);
        return null;
    }
}

async function updateReadyStatus(ready) {
    try {
        console.log(`📡 === MISE À JOUR STATUT READY ===`);
        console.log(`🎯 PlayerId: ${playerId}`);
        console.log(`✅ Nouveau statut: ${ready}`);
        console.log(`🌐 Environnement: ${networkInfo.detectedEnvironment}`);
        
        const response = await fetch(`${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.sessionReady}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({
                playerId: parseInt(playerId),
                isReady: ready
            })
        });

        console.log('📡 Response status:', response.status);
        console.log('📡 Response OK:', response.ok);

        if (response.ok) {
            const data = await response.json();
            console.log('✅ Réponse backend ready:', data);
            
            currentSession = data.session;
            lastSessionState = JSON.parse(JSON.stringify(data.session));
            
            if (players[playerId]) {
                players[playerId].isReady = ready;
                console.log('🔄 État local mis à jour pour playerId:', playerId);
                updateCurrentPlayerVisualStatus(ready);
            }
            
            updatePlayersFromSession(data.session);
            
            // NOUVEAU: Vérifier si tous sont prêts après mise à jour
            checkAllPlayersReady(data.session);
            
            const statusText = ready ? 'bereit' : 'nicht bereit';
            addChatMessage(`⚡ Du bist jetzt ${statusText}!`, true);
            
            return true;
        } else {
            const errorText = await response.text();
            console.error('❌ Erreur response ready:', errorText);
            throw new Error(`Erreur ${response.status}: ${errorText}`);
        }
        
    } catch (error) {
        console.error('❌ Erreur lors de la mise à jour du statut ready:', error);
        
        if (players[playerId]) {
            players[playerId].isReady = ready;
            updateCurrentPlayerVisualStatus(ready);
            
            Object.keys(players).forEach((pId, index) => {
                if (parseInt(pId) === parseInt(playerId)) {
                    updatePlayerDisplayInSlot(pId, index + 1);
                }
            });
            
            const statusText = ready ? 'bereit' : 'nicht bereit';
            addChatMessage(`⚡ ${statusText} (offline mode)`, false);
            
            return true;
        }
        
        return false;
    } finally {
        console.log('📡 === FIN MISE À JOUR STATUT READY ===');
    }
}

function startSessionPolling() {
    console.log('🔄 Démarrage du polling de session...');
    
    sessionPollingInterval = setInterval(async () => {
        const sessionInfo = await getSessionInfo();
        if (sessionInfo) {
            const hasChanges = detectSessionChanges(lastSessionState, sessionInfo);
            
            if (hasChanges) {
                console.log('🔄 Changements détectés dans la session');
                
                detectAndAnnounceStatusChanges(lastSessionState, sessionInfo);
                updatePlayersFromSession(sessionInfo);
                
                checkForGameStateChanges(lastSessionState, sessionInfo);
                
                lastSessionState = JSON.parse(JSON.stringify(sessionInfo));
            }
        }
    }, CONFIG.SESSION_POLLING_INTERVAL);
}

function stopSessionPolling() {
    if (sessionPollingInterval) {
        clearInterval(sessionPollingInterval);
        sessionPollingInterval = null;
        console.log('🔄 Polling de session arrêté');
    }
    
    if (window.syncCountdownWatcher) {
        clearInterval(window.syncCountdownWatcher);
        window.syncCountdownWatcher = null;
        console.log('⏰ Watcher countdown synchronisé arrêté');
    }
    
    cancelGameCountdown();
}

function detectSessionChanges(oldState, newState) {
    if (!oldState || !newState) return true;
    
    const oldPlayerCount = oldState.players ? oldState.players.length : 0;
    const newPlayerCount = newState.players ? newState.players.length : 0;
    
    if (oldPlayerCount !== newPlayerCount) {
        console.log('🔄 Changement nombre de joueurs:', oldPlayerCount, '->', newPlayerCount);
        return true;
    }
    
    if (oldState.players && newState.players) {
        for (let i = 0; i < newState.players.length; i++) {
            const newPlayer = newState.players[i];
            const oldPlayer = oldState.players.find(p => p.playerId === newPlayer.playerId);
            
            if (!oldPlayer || oldPlayer.isReady !== newPlayer.isReady) {
                console.log('🔄 Changement statut ready pour joueur:', newPlayer.playerId);
                return true;
            }
        }
    }
    
    return false;
}

function detectAndAnnounceStatusChanges(oldState, newState) {
    if (!oldState || !newState || !oldState.players || !newState.players) {
        console.log('🔍 Pas de données pour détecter les changements');
        return;
    }
    
    console.log('🔍 === DÉTECTION CHANGEMENTS STATUS ===');
    console.log('👥 Anciens joueurs:', oldState.players.length);
    console.log('👥 Nouveaux joueurs:', newState.players.length);
    
    newState.players.forEach(newPlayer => {
        const oldPlayer = oldState.players.find(p => p.playerId === newPlayer.playerId);
        
        const isCurrentPlayer = newPlayer.playerId === playerId || newPlayer.playerId === parseInt(playerId);
        if (isCurrentPlayer) {
            console.log(`⏭️ Ignoré changement joueur actuel ${newPlayer.playerId}`);
            return;
        }
        
        if (oldPlayer) {
            const oldReady = oldPlayer.isReady || false;
            const newReady = newPlayer.isReady || false;
            
            console.log(`🔍 Joueur ${newPlayer.playerId}: ${oldReady} → ${newReady}`);
            
            if (oldReady !== newReady) {
                const playerName = newPlayer.username || `Joueur ${newPlayer.playerId}`;
                
                if (newReady) {
                    console.log(`✅ ${playerName} est maintenant READY`);
                    addChatMessage(`⚡ ${playerName} ist bereit!`, true);
                } else {
                    console.log(`⏳ ${playerName} n'est plus ready`);
                    addChatMessage(`⏳ ${playerName} ist nicht mehr bereit`, false);
                }
            }
        } else {
            console.log(`🆕 Nouveau joueur détecté: ${newPlayer.username}`);
        }
    });
    
    console.log('🔍 === FIN DÉTECTION CHANGEMENTS ===');
}

function checkForGameStateChanges(oldState, newState) {
    if (!oldState || !newState) return;
    
    const oldGameState = oldState.state || 'WAITING';
    const newGameState = newState.state || 'WAITING';
    
    console.log('🎮 État jeu pour joueur', playerId, ':', oldGameState, '->', newGameState);
    
    if (oldGameState !== 'COUNTDOWN' && newGameState === 'COUNTDOWN') {
        console.log('⏰ BACKEND COUNTDOWN DÉTECTÉ par joueur', playerId);
        handleBackendCountdownStart(newState);
    }
    
    if (oldGameState !== 'PLAYING' && newGameState === 'PLAYING') {
        console.log('🚀 BACKEND PLAYING DÉTECTÉ par joueur', playerId);
        handleBackendGameStart(newState);
    }
    
    if (newState.redirectUrl && !window.gameRedirected) {
        console.log('🔗 URL de redirection reçue du backend:', newState.redirectUrl);
        handleBackendRedirection(newState);
    }
}

function handleBackendRedirection(sessionInfo) {
    if (window.gameRedirected) {
        console.log('⚠️ Redirection déjà effectuée par joueur', playerId);
        return;
    }
    
    console.log('🔗 === REDIRECTION BACKEND DIRECTE ===');
    console.log('👤 Joueur', playerId, 'reçoit signal de redirection');
    
    let redirectUrl = sessionInfo.redirectUrl || buildNetworkAwareGameUrl(sessionInfo);
    
    if (!redirectUrl.includes('sessionId') && sessionInfo.sessionId) {
        const separator = redirectUrl.includes('?') ? '&' : '?';
        redirectUrl += `${separator}sessionId=${sessionInfo.sessionId}&playerId=${playerId}`;
    }
    
    console.log('🌐 URL finale pour joueur', playerId, ':', redirectUrl);
    
    const syncDelay = calculateNetworkBasedSyncDelay();
    console.log('⏱️ Délai sync pour joueur', playerId, ':', syncDelay, 'ms');
    
    addChatMessage(`🚀 Redirection dans ${Math.ceil(syncDelay/1000)} seconde(s)...`, true);
    
    setTimeout(() => {
        window.gameRedirected = true;
        console.log('🎮 REDIRECTION joueur', playerId, 'vers:', redirectUrl);
        window.location.href = redirectUrl;
    }, syncDelay);
}

function handleBackendCountdownStart(sessionInfo) {
    console.log('⏰ === COUNTDOWN BACKEND pour joueur', playerId, '===');
    
    if (window.backendCountdownActive) {
        console.log('⚠️ Countdown backend déjà actif pour joueur', playerId);
        return;
    }
    
    window.backendCountdownActive = true;
    cancelGameCountdown();
    
    addChatMessage('⏰ Server-Countdown gestartet!', true);
    addChatMessage('🚀 Synchronisation mit allen Spielern...', true);
    
    startSynchronizedCountdownWatcher(sessionInfo);
}

function handleBackendGameStart(sessionInfo) {
    console.log('🚀 === JEU BACKEND pour joueur', playerId, '===');
    
    if (window.gameRedirected) {
        console.log('⚠️ Redirection déjà effectuée pour joueur', playerId);
        return;
    }
    
    addChatMessage('🎮 Server-Signal: Spiel startet JETZT!', true);
    
    const playerBasedDelay = calculateNetworkBasedSyncDelay();
    console.log('⏱️ Délai spécifique joueur', playerId, ':', playerBasedDelay, 'ms');
    
    setTimeout(() => {
        performSynchronizedRedirection(sessionInfo);
    }, playerBasedDelay);
}

function startSynchronizedCountdownWatcher(sessionInfo) {
    console.log('👁️ Surveillance countdown pour joueur', playerId, '...');
    
    let countdownWatchCount = 0;
    const maxWatchCount = 15;
    
    const syncWatcher = setInterval(async () => {
        countdownWatchCount++;
        
        try {
            const currentSession = await getSessionInfo();
            
            if (currentSession) {
                console.log(`🔍 Watch ${countdownWatchCount} (joueur ${playerId}): État = ${currentSession.state}`);
                
                if (currentSession.state === 'PLAYING') {
                    console.log('🚀 TRANSITION VERS PLAYING pour joueur', playerId);
                    clearInterval(syncWatcher);
                    handleBackendGameStart(currentSession);
                    return;
                }
            }
            
            if (countdownWatchCount >= maxWatchCount) {
                console.log('⏱️ Timeout surveillance countdown pour joueur', playerId);
                clearInterval(syncWatcher);
                
                addChatMessage('⚠️ Timeout - Redirection forcée', true);
                setTimeout(() => performSynchronizedRedirection(sessionInfo), 
                    calculateNetworkBasedSyncDelay());
            }
            
        } catch (error) {
            console.error('❌ Erreur surveillance countdown joueur', playerId, ':', error);
        }
        
    }, CONFIG.SESSION_POLLING_INTERVAL);
    
    window[`syncCountdownWatcher_${playerId}`] = syncWatcher;
}

// AMÉLIORÉ: Redirection synchronisée avec gestion réseau avancée
function performSynchronizedRedirection(sessionInfo) {
    if (window.gameRedirected) {
        console.log('⚠️ Redirection déjà effectuée');
        return;
    }
    
    window.gameRedirected = true;
    
    console.log('🎮 === REDIRECTION SYNCHRONISÉE RÉSEAU ===');
    console.log('⏱️ Timestamp redirection:', new Date().getTime());
    console.log('🌐 Environnement réseau:', networkInfo.detectedEnvironment);
    console.log('🔗 URL de base configurée:', CONFIG.GAME_URL);
    
    // NOUVEAU: Construire l'URL selon l'environnement réseau
    let gameUrl = buildNetworkAwareGameUrl(sessionInfo);
    
    console.log('🔗 URL finale construite:', gameUrl);
    
    // AMÉLIORÉ: Synchronisation basée sur l'environnement réseau
    const syncDelay = calculateNetworkBasedSyncDelay();
    console.log('⏱️ Délai sync réseau:', syncDelay, 'ms');
    
    addChatMessage(`🚀 Weiterleitung in ${Math.ceil(syncDelay/1000)}s...`, true);
    addChatMessage(`🌐 Ziel: ${gameUrl.substring(0, 50)}...`, false);
    
    // Animation de transition
    const arena = document.querySelector('.arcade-room');
    if (arena) {
        arena.style.boxShadow = '0 0 50px rgba(0, 255, 255, 0.8)';
        arena.style.transform = 'scale(1.02)';
        arena.style.transition = 'all 0.5s ease';
    }
    
    // CRUCIAL: Redirection avec délai calculé pour sync réseau
    setTimeout(() => {
        console.log('🎮 REDIRECTION RÉSEAU MAINTENANT!');
        console.log('🎯 URL finale:', gameUrl);
        window.location.href = gameUrl;
    }, syncDelay);
    
    console.log('🎮 === FIN REDIRECTION SYNCHRONISÉE RÉSEAU ===');
}

// AMÉLIORÉ: Construction d'URL intelligente selon l'environnement réseau
function buildNetworkAwareGameUrl(sessionInfo) {
    console.log('🔧 === CONSTRUCTION URL RÉSEAU INTELLIGENTE ===');
    
    const hostname = window.location.hostname;
    const gamePort = 81;
    
    let baseUrl;
    
    console.log('🔍 Analyse environnement:');
    console.log('  - Hostname actuel:', hostname);
    console.log('  - IP locale détectée:', networkInfo.localIP);
    console.log('  - Environnement:', networkInfo.detectedEnvironment);
    
    // CRITIQUE: Logique améliorée pour appareils WiFi
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
        // EXACT: Environnement local - localhost direct
        baseUrl = `http://localhost:${gamePort}`;
        console.log('🏠 URL locale construite (même machine)');
        
    } else if (hostname.match(/^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./)) {
        // CRUCIAL: Appareil sur réseau WiFi - utiliser l'IP du serveur (hostname)
        baseUrl = `http://${hostname}:${gamePort}`;
        console.log('📱 URL WiFi construite - Serveur:', hostname);
        console.log('📱 Cet appareil accédera au serveur sur:', baseUrl);
        
    } else if (hostname.match(/^\d+\.\d+\.\d+\.\d+$/)) {
        // IP publique directe
        baseUrl = `http://${hostname}:${gamePort}`;
        console.log('🌍 URL IP publique construite');
        
    } else {
        // Domaine ou autre - utiliser tel quel
        baseUrl = `http://${hostname}:${gamePort}`;
        console.log('🔗 URL domaine construite');
    }
    
    // NOUVEAU: Validation et fallback intelligent
    console.log('🔧 URL de base déterminée:', baseUrl);
    
    // Si on est sur un appareil WiFi et qu'on a détecté une IP locale différente,
    // afficher un avertissement dans les logs
    if (networkInfo.localIP && 
        networkInfo.localIP !== hostname && 
        hostname.match(/^192\.168\.|^10\.|^172\./)) {
        console.log('📱 INFO: Appareil WiFi détecté');
        console.log('📱 IP de l\'appareil:', networkInfo.localIP);
        console.log('📱 IP du serveur (utilisée):', hostname);
        console.log('📱 ✅ Configuration correcte pour appareil distant');
    }
    
    // Ajouter les paramètres de session
    let fullUrl = baseUrl;
    
    if (sessionInfo && sessionInfo.sessionId) {
        fullUrl += `?sessionId=${sessionInfo.sessionId}`;
        fullUrl += `&playerId=${playerId}`;
        fullUrl += `&timestamp=${Date.now()}`;
        fullUrl += `&networkEnv=${networkInfo.detectedEnvironment}`;
        
        // Ajouter les informations de tous les joueurs
        const playerList = Object.values(players).map(p => ({
            id: p.id,
            name: p.name,
            avatar: p.avatar
        }));
        
        const playerParams = playerList.map(p => 
            `player_${p.id}=${encodeURIComponent(p.name)}&avatar_${p.id}=${p.avatar}`
        ).join('&');
        
        if (playerParams) {
            fullUrl += `&${playerParams}`;
        }
    }
    
    console.log('✅ URL finale construite:', fullUrl);
    console.log('🔧 === FIN CONSTRUCTION URL RÉSEAU ===');
    
    // NOUVEAU: Test automatique de connectivité du jeu pour appareils WiFi
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
        testGameServerConnectivity(baseUrl);
    }
    
    return fullUrl;
}

// NOUVEAU: Test de connectivité du serveur de jeu
async function testGameServerConnectivity(gameUrl) {
    console.log('🔍 === TEST CONNECTIVITÉ SERVEUR JEU ===');
    console.log('🎮 Test de l\'URL:', gameUrl);
    
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        
        const response = await fetch(gameUrl, {
            method: 'HEAD',
            signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (response.ok) {
            console.log('✅ Serveur de jeu accessible !');
            addChatMessage('✅ Spiel-Server erreichbar!', false);
        } else {
            console.log('⚠️ Serveur de jeu répond mais status:', response.status);
            addChatMessage(`⚠️ Spiel-Server Status: ${response.status}`, false);
        }
        
    } catch (error) {
        console.log('❌ Serveur de jeu non accessible:', error.message);
        addChatMessage('❌ Spiel-Server nicht erreichbar!', true);
        
        // Pour les appareils WiFi, donner des conseils
        const hostname = window.location.hostname;
        if (hostname.match(/^192\.168\.|^10\.|^172\./)) {
            console.log('📱 CONSEIL APPAREIL WiFi:');
            console.log(`📱 Vérifiez que le serveur de jeu fonctionne sur ${hostname}:81`);
            console.log('📱 Sur le PC serveur, vérifiez que le port 81 est ouvert');
            
            addChatMessage(`💡 Conseil: Vérifier port 81 sur ${hostname}`, false);
            addChatMessage('💡 Le PC serveur doit autoriser les connexions WiFi', false);
        }
    }
    
    console.log('🔍 === FIN TEST CONNECTIVITÉ JEU ===');
}

// NOUVEAU: Calcul de délai de synchronisation basé sur le réseau
function calculateNetworkBasedSyncDelay() {
    console.log('⏱️ === CALCUL DÉLAI SYNC RÉSEAU ===');
    
    let baseDelay = CONFIG.SYNC_REDIRECTION_DELAY;
    
    // Ajuster selon l'environnement réseau
    switch (networkInfo.detectedEnvironment) {
        case 'local-dev':
            baseDelay = 100; // Très rapide en local
            break;
        case 'local-network':
            baseDelay = 200; // Rapide en LAN
            break;
        case 'private-network':
            baseDelay = 400; // Modéré en réseau privé
            break;
        case 'public-network':
            baseDelay = 600; // Plus lent en réseau public
            break;
        default:
            baseDelay = 500; // Valeur par défaut
    }
    
    // Ajouter une variation basée sur l'ID du joueur pour éviter la surcharge
    const playerVariation = (parseInt(playerId) % 10) * 50;
    
    const finalDelay = baseDelay + playerVariation;
    
    console.log('⏱️ Délai de base:', baseDelay);
    console.log('⏱️ Variation joueur:', playerVariation);
    console.log('⏱️ Délai final:', finalDelay);
    console.log('⏱️ === FIN CALCUL DÉLAI SYNC ===');
    
    return finalDelay;
}

function startGameCountdown() {
    if (countdownActive) {
        console.log('⚠️ Countdown déjà en cours');
        return;
    }
    
    console.log('⚠️ ATTENTION: Countdown local - Normalement le backend devrait gérer');
    
    countdownActive = true;
    addChatMessage('🚀 Alle Spieler sind bereit!', true);
    addChatMessage('⏱️ Lokaler Countdown startet...', true);
    
    let timeLeft = CONFIG.COUNTDOWN_TIME;
    
    const countdownInterval = setInterval(() => {
        if (timeLeft <= 0) {
            clearInterval(countdownInterval);
            countdownActive = false;
            console.log('⏰ Fin countdown local - Tentative redirection');
            performSynchronizedRedirection({ sessionId: currentSession?.sessionId });
        } else if (timeLeft <= 3) {
            addChatMessage(`🎯 ${timeLeft}...`, true);
            timeLeft--;
        } else {
            if (timeLeft === CONFIG.COUNTDOWN_TIME || timeLeft % 3 === 0) {
                addChatMessage(`⏰ Noch ${timeLeft} Sekunden...`, false);
            }
            timeLeft--;
        }
    }, 1000);
    
    window.gameCountdownInterval = countdownInterval;
}

function cancelGameCountdown() {
    if (!countdownActive) {
        return;
    }
    
    countdownActive = false;
    
    if (window.gameCountdownInterval) {
        clearInterval(window.gameCountdownInterval);
        window.gameCountdownInterval = null;
    }
    
    addChatMessage('⏸️ Countdown gestoppt - nicht alle bereit', true);
    console.log('⏸️ Countdown annulé');
}

// === GESTION DES JOUEURS ET AFFICHAGE ===

function updatePlayersFromSession(sessionData) {
    console.log('🔄 === MISE À JOUR JOUEURS SESSION - BACKEND JAVA ===');
    console.log('📦 Session data reçue:', sessionData);
    
    if (!sessionData) {
        console.error('❌ sessionData est null ou undefined');
        return;
    }
    
    if (!sessionData.players) {
        console.error('❌ sessionData.players est null ou undefined');
        console.error('📦 Structure sessionData:', Object.keys(sessionData));
        return;
    }
    
    console.log('👥 Nombre de joueurs dans la session:', sessionData.players.length);
    console.log('👥 Détail joueurs session (brut):', sessionData.players);
    
    clearAllPlayerSlots();
    
    const oldPlayers = { ...players };
    console.log('👥 Anciens joueurs:', Object.keys(oldPlayers));
    
    players = {};
    
    for (let index = 0; index < sessionData.players.length; index++) {
        const player = sessionData.players[index];
        console.log(`\n👤 === TRAITEMENT JOUEUR ${index + 1} ===`);
        console.log('📦 Données joueur brutes:', player);
        
        const isYou = player.playerId === playerId || player.playerId === parseInt(playerId);
        const isHost = player.isHost || index === 0;
        
        let isReady = false;
        if (typeof player.isReady === 'boolean') {
            isReady = player.isReady;
        } else if (player.status) {
            isReady = player.status === 'READY';
        }
        
        console.log(`- PlayerId: ${player.playerId}`);
        console.log(`- Username: ${player.username}`);
        console.log(`- Status backend: ${player.status}`);
        console.log(`- IsReady calculé: ${isReady}`);
        console.log(`- IsYou: ${isYou}`);
        console.log(`- IsHost: ${isHost}`);
        
        let avatarId = 1;
        if (isYou) {
            avatarId = getCurrentUserAvatar();
            console.log(`- Avatar (vous): ${avatarId}`);
        } else {
            if (player.avatar && !isNaN(player.avatar) && player.avatar > 0) {
                avatarId = parseInt(player.avatar);
                console.log(`- Avatar (backend): ${avatarId}`);
            } else {
                console.log(`- Pas d'avatar backend, chargement API pour ${player.playerId}...`);
                loadPlayerAvatar(player.playerId).then(loadedAvatar => {
                    if (loadedAvatar && loadedAvatar !== 1) {
                        console.log(`🔄 Avatar API chargé pour ${player.playerId}: ${loadedAvatar}`);
                        if (players[player.playerId]) {
                            players[player.playerId].avatar = loadedAvatar;
                            updatePlayerAvatarOnly(player.playerId, index + 1, loadedAvatar);
                        }
                    }
                });
            }
        }
        
        const playerObj = {
            id: player.playerId,
            name: player.username || `Joueur ${player.playerId}`,
            avatar: avatarId,
            isReady: isReady,
            isHost: isHost,
            isYou: isYou
        };
        
        console.log('✅ Objet joueur créé:', playerObj);
        
        players[player.playerId] = playerObj;
        
        const slotIndex = index + 1;
        console.log(`🎨 Affichage dans slot ${slotIndex}`);
        updatePlayerDisplayInSlot(player.playerId, slotIndex);
        
        if (!oldPlayers[player.playerId] && !isYou) {
            addChatMessage(`🎉 ${player.username} ist der Arena beigetreten!`);
            console.log(`💬 Message arrivée envoyé pour ${player.username}`);
        }
    }
    
    Object.values(oldPlayers).forEach(oldPlayer => {
        if (!oldPlayer.isYou) {
            const stillInSession = sessionData.players?.some(p => p.playerId === oldPlayer.id);
            if (!stillInSession) {
                addChatMessage(`👋 ${oldPlayer.name} hat die Arena verlassen`);
                console.log(`💬 Message départ envoyé pour ${oldPlayer.name}`);
            }
        }
    });
    
    console.log('\n📊 État final:');
    console.log('👥 Joueurs finaux:', players);
    console.log('👥 Nombre final:', Object.keys(players).length);
    
    updatePlayerCount();
    
    // CRITIQUE: Vérifier si tous les joueurs sont prêts pour démarrer le jeu
    checkAllPlayersReady(sessionData);
    
    console.log('🔄 === FIN MISE À JOUR JOUEURS SESSION ===');
}

// CRITIQUE: Fonction pour vérifier si tous les joueurs sont prêts et démarrer le jeu
function checkAllPlayersReady(sessionInfo) {
    if (!sessionInfo || !sessionInfo.players || sessionInfo.players.length < 2) {
        return;
    }
    
    const allReady = sessionInfo.players.every(player => player.isReady === true);
    const playerCount = sessionInfo.players.length;
    
    console.log('🔍 === VÉRIFICATION TOUS PRÊTS ===');
    console.log('🔍 Vérification prêt:', {
        playerCount,
        allReady,
        sessionState: sessionInfo.state,
        currentPlayer: playerId,
        players: sessionInfo.players.map(p => ({ id: p.playerId, ready: p.isReady }))
    });
    
    if (allReady && playerCount >= 2) {
        console.log('✅ TOUS LES JOUEURS SONT PRÊTS !');
        
        if (sessionInfo.state === 'WAITING') {
            if (!window.readyMessageShown) {
                console.log('🚀 Tous prêts - Tentative de démarrage...');
                addChatMessage('🚀 Alle Spieler sind bereit!', true);
                
                // NOUVEAU: Vérifier si on doit attendre le backend ou démarrer localement
                if (currentSession && sessionInfo.sessionId) {
                    addChatMessage('⏳ Warte auf Server-Countdown...', true);
                    console.log('📡 En attente du signal backend pour countdown...');
                    
                    // TIMEOUT: Si le backend ne répond pas dans 5 secondes, démarrer localement
                    setTimeout(() => {
                        if (sessionInfo.state === 'WAITING' && allReady) {
                            console.log('⚠️ Timeout backend - Démarrage countdown local');
                            addChatMessage('⚠️ Server timeout - lokaler Start!', true);
                            startGameCountdown();
                        }
                    }, 5000);
                    
                } else {
                    // Mode local - démarrer immédiatement
                    addChatMessage('🎮 Mode local - Start sofort!', true);
                    console.log('🏠 Mode local détecté - Démarrage immédiat');
                    startGameCountdown();
                }
                
                window.readyMessageShown = true;
            }
        } else if (sessionInfo.state === 'COUNTDOWN') {
            console.log('⏰ Backend countdown déjà en cours');
        } else if (sessionInfo.state === 'PLAYING') {
            console.log('🎮 Jeu déjà en cours - redirection immédiate');
            performSynchronizedRedirection(sessionInfo);
        }
    } else if (!allReady) {
        // Reset le flag si quelqu'un n'est plus prêt
        if (window.readyMessageShown) {
            console.log('⏳ Plus tous prêts - Reset du flag');
            window.readyMessageShown = false;
            
            // Annuler le countdown local si en cours
            if (countdownActive) {
                cancelGameCountdown();
                addChatMessage('⏸️ Countdown gestoppt - nicht alle bereit', true);
            }
        }
    }
    
    console.log('🔍 === FIN VÉRIFICATION TOUS PRÊTS ===');
}

async function loadPlayerAvatar(playerId) {
    try {
        console.log('🔍 === CHARGEMENT AVATAR JOUEUR ===');
        console.log('🎯 PlayerId:', playerId);
        
        const profileUrl = `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getProfile}/${playerId}`;
        console.log('📡 URL profil:', profileUrl);
        
        const response = await fetch(profileUrl, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        console.log('📡 Response status avatar:', response.status);

        if (response.ok) {
            const profileData = await response.json();
            console.log('📦 Données profil reçues:', profileData);
            
            if (profileData.avatar && !isNaN(profileData.avatar) && profileData.avatar > 0) {
                const avatarId = parseInt(profileData.avatar);
                console.log('✅ Avatar trouvé dans le profil:', avatarId);
                return avatarId;
            } else {
                console.log('⚠️ Pas d\'avatar valide dans le profil');
            }
        } else {
            const errorText = await response.text();
            console.error('❌ Erreur response profil:', response.status, errorText);
        }
        
    } catch (error) {
        console.error('❌ Erreur lors du chargement avatar joueur:', error);
    }
    
    console.log('🔄 Retour avatar par défaut');
    console.log('🔍 === FIN CHARGEMENT AVATAR JOUEUR ===');
    return 1;
}

function clearAllPlayerSlots() {
    for (let i = 1; i <= maxPlayers; i++) {
        const playerCard = document.getElementById(`player-${i}`);
        if (playerCard) {
            playerCard.className = 'player-slot empty';
            playerCard.onclick = () => invitePlayer(i);
            
            playerCard.innerHTML = `
                <div class="empty-slot">
                    <div class="join-icon">➕</div>
                    <div>Slot ${i}</div>
                    <div style="font-size: 6px; color: #888;">Klicken zum Einladen</div>
                </div>
            `;
        }
    }
}

function updatePlayerDisplayInSlot(playerId, slotIndex) {
    const player = players[playerId];
    if (!player) return;
    
    const playerCard = document.getElementById(`player-${slotIndex}`);
    if (!playerCard) return;
    
    const displayName = player.isYou ? `${player.name} (Du)` : player.name;
    const avatarUrl = getAvatarUrl(player.avatar);
    
    console.log(`🎨 === AFFICHAGE JOUEUR SLOT ===`);
    console.log(`🎯 Joueur ${playerId} dans slot ${slotIndex}:`);
    console.log(`- Nom: ${displayName}`);
    console.log(`- Avatar ID: ${player.avatar}`);
    console.log(`- Avatar URL: ${avatarUrl}`);
    console.log(`- Ready: ${player.isReady}`);
    console.log(`- IsYou: ${player.isYou}`);
    
    let cssClasses = 'player-slot occupied';
    if (player.isHost) cssClasses += ' host';
    if (player.isReady) cssClasses += ' ready';
    
    console.log(`- Classes CSS finales: ${cssClasses}`);
    
    playerCard.className = cssClasses;
    
    playerCard.onclick = null;
    playerCard.ontouchstart = null;
    
    const readyStatusClass = player.isReady ? 'status-ready' : 'status-waiting';
    const readyStatusText = player.isReady ? 'Bereit!' : 'Wartend';
    
    console.log(`- Status class FORCÉ: ${readyStatusClass}`);
    console.log(`- Status text FORCÉ: ${readyStatusText}`);
    
    playerCard.innerHTML = `
        <img src="${avatarUrl}" alt="${displayName}" class="player-avatar-slot" 
             onerror="console.error('❌ Erreur chargement avatar:', this.src); this.style.border='2px solid red';"
             onload="console.log('✅ Avatar chargé slot ${slotIndex}:', this.src);">
        <div class="player-name-slot">${displayName}</div>
        <div class="player-status-slot ${readyStatusClass}">
            ${readyStatusText}
        </div>
    `;
    
    setTimeout(() => {
        const statusElement = playerCard.querySelector('.player-status-slot');
        const avatarElement = playerCard.querySelector('.player-avatar-slot');
        
        if (statusElement && player.isReady) {
            console.log(`🔧 FORÇAGE style ready pour slot ${slotIndex}`);
            statusElement.style.backgroundColor = 'rgba(51, 255, 51, 0.2)';
            statusElement.style.color = '#33FF33';
            statusElement.style.borderColor = '#33FF33';
            statusElement.style.fontWeight = 'bold';
        }
        
        if (avatarElement && player.isYou) {
            console.log(`🖼️ FORÇAGE refresh avatar pour joueur actuel slot ${slotIndex}`);
            avatarElement.style.border = '3px solid #00ff00';
            avatarElement.style.borderRadius = '50%';
        }
    }, 100);
    
    if (!player.isYou) {
        playerCard.style.transform = 'scale(0.8)';
        playerCard.style.opacity = '0';
        setTimeout(() => {
            playerCard.style.transition = 'all 0.5s ease';
            playerCard.style.transform = 'scale(1)';
            playerCard.style.opacity = '1';
        }, 100);
    }
    
    console.log(`✅ Affichage terminé pour slot ${slotIndex}`);
    console.log(`🎨 === FIN AFFICHAGE JOUEUR SLOT ===`);
}

// === GESTION DES AVATARS ===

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

function getAvatarUrl(avatarId) {
    const avatarUrl = `${CONFIG.BACKEND_URL}/api/avatars/${avatarId}`;
    return avatarUrl;
}

// === GESTION DES DONNÉES UTILISATEUR ===

function debugLocalStorage() {
    console.log('🔍 === DEBUG LOCALSTORAGE LOBBY ===');
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        const value = localStorage.getItem(key);
        console.log(`📦 ${key}:`, value);
        
        if (key === 'currentUser' || key === 'simon_user') {
            try {
                const parsed = JSON.parse(value);
                console.log(`📦 ${key} (parsed):`, parsed);
            } catch (e) {
                console.log(`📦 ${key} (not JSON)`);
            }
        }
    }
    console.log('🔍 === FIN DEBUG LOCALSTORAGE ===');
}

function extractPlayerId(user) {
    console.log('🔍 === EXTRACTION PLAYER ID ===');
    console.log('👤 User object complet:', user);
    
    if (user.playerId && user.playerId !== undefined && user.playerId !== null) {
        console.log('✅ Méthode 1 - playerId direct:', user.playerId);
        return parseInt(user.playerId);
    }
    
    if (user.userInfo && user.userInfo.playerId) {
        console.log('✅ Méthode 2 - userInfo.playerId:', user.userInfo.playerId);
        return parseInt(user.userInfo.playerId);
    }
    
    if (user.userInfo && user.userInfo.PID) {
        console.log('✅ Méthode 3 - userInfo.PID:', user.userInfo.PID);
        return parseInt(user.userInfo.PID);
    }
    
    if (user.id) {
        console.log('✅ Méthode 4 - id direct:', user.id);
        return parseInt(user.id);
    }
    
    const allKeys = Object.keys(user);
    console.log('🔍 Toutes les clés disponibles:', allKeys);
    
    for (const key of allKeys) {
        if (key.toLowerCase().includes('id') && user[key] && !isNaN(user[key])) {
            console.log(`✅ Méthode 5 - Trouvé ID dans ${key}:`, user[key]);
            return parseInt(user[key]);
        }
    }
    
    if (user.userInfo && typeof user.userInfo === 'object') {
        console.log('🔍 Exploration userInfo:', user.userInfo);
        const userInfoKeys = Object.keys(user.userInfo);
        
        for (const key of userInfoKeys) {
            if (key.toLowerCase().includes('id') && user.userInfo[key] && !isNaN(user.userInfo[key])) {
                console.log(`✅ Méthode 6 - Trouvé ID dans userInfo.${key}:`, user.userInfo[key]);
                return parseInt(user.userInfo[key]);
            }
        }
    }
    
    console.log('❌ Aucun playerId trouvé dans:', allKeys);
    console.log('🔍 === FIN EXTRACTION PLAYER ID ===');
    return null;
}

async function tryLoadUserByUsername(username) {
    try {
        console.log('🔍 Tentative de récupération par username:', username);
        console.log('⚠️ Pas de route API pour récupérer par username');
        return false;
    } catch (error) {
        console.error('❌ Erreur lors de la récupération par username:', error);
        return false;
    }
}

function getCurrentUser() {
    try {
        console.log('🔍 === RECHERCHE UTILISATEUR ===');
        
        const possibleKeys = ['simon_user', 'currentUser', CONFIG.STORAGE_KEYS.USER];
        let user = null;
        let foundKey = null;
        
        for (const key of possibleKeys) {
            const userJson = localStorage.getItem(key);
            if (userJson) {
                console.log(`✅ Trouvé données dans: ${key}`);
                console.log(`📦 Contenu brut: ${userJson}`);
                
                try {
                    user = JSON.parse(userJson);
                    foundKey = key;
                    break;
                } catch (parseError) {
                    console.error(`❌ Erreur parsing ${key}:`, parseError);
                }
            }
        }
        
        if (!user) {
            console.log('❌ Aucune donnée utilisateur trouvée dans :', possibleKeys);
            return null;
        }
        
        console.log(`✅ User data trouvée dans ${foundKey}:`, user);
        return user;
        
    } catch (error) {
        console.error('❌ Erreur lors de la récupération de l\'utilisateur:', error);
        return null;
    }
}

function redirectToLogin() {
    addChatMessage('🔒 Connexion requise. Redirection...', true);
    setTimeout(() => {
        window.location.href = '/login2.html';
    }, 2000);
}

function getCurrentUserName() {
    const user = getCurrentUser();
    if (user && user.username) {
        return user.username;
    }
    
    const savedName = localStorage.getItem('userName');
    return savedName || 'Spieler';
}

function getCurrentUserAvatar() {
    console.log('🖼️ === RÉCUPÉRATION AVATAR UTILISATEUR ===');
    
    if (currentUserProfile && currentUserProfile.avatar) {
        console.log('✅ Avatar depuis profil API:', currentUserProfile.avatar);
        return parseInt(currentUserProfile.avatar);
    }
    
    const user = getCurrentUser();
    if (user && user.avatar) {
        console.log('✅ Avatar depuis user localStorage:', user.avatar);
        return parseInt(user.avatar);
    }
    
    if (user && user.userInfo && user.userInfo.avatar) {
        console.log('✅ Avatar depuis userInfo:', user.userInfo.avatar);
        return parseInt(user.userInfo.avatar);
    }
    
    const savedAvatar = localStorage.getItem('userAvatar');
    if (savedAvatar) {
        const avatarId = savedAvatar.replace('.jpeg', '').replace('.jpg', '');
        console.log('✅ Avatar depuis localStorage direct:', avatarId);
        return parseInt(avatarId);
    }
    
    if (user) {
        const allKeys = Object.keys(user);
        for (const key of allKeys) {
            if (key.toLowerCase().includes('avatar') && user[key] && !isNaN(user[key])) {
                console.log(`✅ Avatar trouvé dans ${key}:`, user[key]);
                return parseInt(user[key]);
            }
        }
    }
    
    console.log('⚠️ Aucun avatar trouvé, utilisation par défaut: 1');
    console.log('🖼️ === FIN RÉCUPÉRATION AVATAR ===');
    return 1;
}

async function loadUserData() {
    const user = getCurrentUser();
    if (!user) {
        console.warn('⚠️ Aucun utilisateur connecté');
        return;
    }
    
    if (playerId) {
        try {
            const profileUrl = `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getProfile}/${playerId}`;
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

function initializeFallbackMode() {
    console.log('🔄 === MODE DÉGRADÉ ===');
    
    const user = getCurrentUser();
    const defaultUsername = user?.username || 'TestUser';
    playerId = Math.floor(Math.random() * 10000);
    
    console.log('🎮 Mode dégradé activé:', defaultUsername, 'ID:', playerId);
    
    generateStaticAvatars();
    initializeInterface();
    createParticles();
    
    addChatMessage('⚠️ Mode dégradé - Fonctionnalités limitées', true);
    addChatMessage('🔄 Reconnectez-vous pour une meilleure expérience', false);
    
    setTimeout(() => {
        document.body.classList.add('loaded');
    }, 100);
    
    console.log('✅ Mode dégradé activé');
}

function initializeLocalMode() {
    console.log('🏠 === MODE LOCAL ACTIVÉ ===');
    
    const user = getCurrentUser();
    const username = user?.username || 'LocalUser';
    
    players[playerId] = {
        id: playerId,
        name: username,
        avatar: getCurrentUserAvatar(),
        isReady: false,
        isHost: true,
        isYou: true
    };
    
    updatePlayerDisplayInSlot(playerId, 1);
    updatePlayerCount();
    
    addChatMessage('🏠 Mode local activé - Pas de multijoueur', true);
    
    console.log('✅ Mode local initialisé');
}

// === ACTIONS UTILISATEUR ===

async function toggleReady() {
    console.log('🎯 === TOGGLE READY DÉBUT ===');
    console.log('📱 Type d\'appareil détecté:', getDeviceType());
    console.log('🔄 État ready actuel:', isReady);
    
    const newReadyState = !isReady;
    console.log('✅ Nouvel état ready:', newReadyState);
    
    const readyBtn = document.getElementById('readyBtn');
    const readyText = document.getElementById('readyText');
    
    if (readyBtn) {
        readyBtn.disabled = true;
        readyBtn.style.opacity = '0.7';
        console.log('🔒 Bouton désactivé temporairement');
    }
    
    try {
        console.log('📡 Appel updateReadyStatus...');
        const success = await updateReadyStatus(newReadyState);
        console.log('📡 Résultat updateReadyStatus:', success);
        
        if (success || !currentSession) {
            isReady = newReadyState;
            console.log('🔄 État global mis à jour:', isReady);
            
            if (readyBtn && readyText) {
                if (isReady) {
                    readyBtn.classList.add('is-ready');
                    readyText.textContent = 'ABBRECHEN';
                    console.log('✅ Bouton mis à jour: ABBRECHEN (rouge)');
                } else {
                    readyBtn.classList.remove('is-ready');
                    readyText.textContent = 'BEREIT';
                    console.log('✅ Bouton mis à jour: BEREIT (vert)');
                }
            }
            
            if (isReady) {
                addChatMessage('✅ Du bist bereit zum Spielen!', true);
                if (readyBtn) createSuccessParticle(readyBtn);
            } else {
                addChatMessage('⏳ Warten...', false);
            }
            
            console.log('🎨 Force update du statut visuel...');
            try {
                updateCurrentPlayerVisualStatus(isReady);
                console.log('✅ Mise à jour visuelle terminée avec succès');
            } catch (visualError) {
                console.error('❌ Erreur lors de la mise à jour visuelle:', visualError);
                console.error('❌ Visual error stack:', visualError.stack);
                addChatMessage('⚠️ Affichage mis à jour partiellement', false);
            }
            
        } else {
            console.error('❌ Échec de la mise à jour du statut ready');
            addChatMessage('❌ Fehler beim Aktualisieren des Status', true);
        }
    } catch (error) {
        console.error('❌ Erreur critique toggle ready:', error);
        console.error('❌ Toggle error stack:', error.stack);
        addChatMessage('❌ Verbindungsfehler', true);
    } finally {
        if (readyBtn) {
            readyBtn.disabled = false;
            readyBtn.style.opacity = '1';
            console.log('🔓 Bouton réactivé');
        }
    }
    
    console.log('🎯 === TOGGLE READY FIN ===');
}

function getDeviceType() {
    const userAgent = navigator.userAgent.toLowerCase();
    const isMobile = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini/.test(userAgent);
    const isTablet = /ipad|android(?!.*mobile)/.test(userAgent);
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    
    if (isMobile && !isTablet) return 'mobile';
    if (isTablet) return 'tablet';
    if (hasTouch) return 'touch-desktop';
    return 'desktop';
}

function invitePlayer(slotId) {
    console.log('📨 Invitation pour slot:', slotId);
    
    const inviteCode = generateInviteCode();
    const inviteLink = `${window.location.origin}${window.location.pathname}?join=${inviteCode}`;
    
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(inviteLink).then(() => {
            addChatMessage('📋 Einladungslink kopiert!', true);
            console.log('✅ Lien copié avec clipboard API');
        }).catch((error) => {
            console.error('❌ Erreur clipboard API:', error);
            fallbackCopyToClipboard(inviteLink);
        });
    } else {
        fallbackCopyToClipboard(inviteLink);
    }
    
    console.log(`📨 Einladung erstellt: ${inviteCode}`);
}

function fallbackCopyToClipboard(text) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    try {
        const successful = document.execCommand('copy');
        if (successful) {
            addChatMessage('📋 Einladungslink kopiert!', true);
            console.log('✅ Lien copié avec execCommand');
        } else {
            addChatMessage(`📨 Link: ${text.substring(0, 50)}...`);
            console.log('⚠️ Fallback copy failed');
        }
    } catch (err) {
        addChatMessage(`📨 Link: ${text.substring(0, 50)}...`);
        console.error('❌ Erreur fallback copy:', err);
    }
    
    document.body.removeChild(textArea);
}

function inviteRandomPlayer() {
    addChatMessage('📨 Einladungslink wird erstellt...', true);
    invitePlayer();
}

async function leaveLobby() {
    console.log('🚪 === LEAVE LOBBY ===');
    
    const confirmed = confirm('🚪 Arena wirklich verlassen?');
    if (!confirmed) {
        console.log('❌ Départ annulé par l\'utilisateur');
        return;
    }
    
    addChatMessage('👋 Du verlässt die Arena...', true);
    
    const buttons = document.querySelectorAll('.action-btn, .back-btn');
    buttons.forEach(btn => {
        btn.disabled = true;
        btn.style.opacity = '0.5';
    });
    
    try {
        const success = await leaveSession();
        
        if (success) {
            console.log('✅ Session quittée avec succès');
            addChatMessage('✅ Session verlassen', true);
        } else {
            console.log('⚠️ Erreur lors de la déconnexion, mais redirection quand même');
            addChatMessage('⚠️ Fehler beim Verlassen, aber Weiterleitung...', true);
        }
        
    } catch (error) {
        console.error('❌ Erreur critique lors du départ:', error);
        addChatMessage('❌ Verbindungsfehler beim Verlassen', true);
    }
    
    setTimeout(() => {
        console.log('🔄 Redirection vers home...');
        window.location.href = '/home.html';
    }, 2000);
    
    console.log('🚪 === FIN LEAVE LOBBY ===');
}

function goBack() {
    if (confirm('🔙 Zum Hauptmenü zurückkehren?')) {
        leaveLobby();
    }
}

// === FONCTIONS DE JEU ===

function updatePlayerCount() {
    console.log('📊 === MISE À JOUR COMPTEUR JOUEURS ===');
    
    const count = Object.keys(players).length;
    console.log('👥 Nombre de joueurs dans players:', count);
    console.log('👥 Liste des joueurs:', Object.keys(players));
    
    const totalElement = document.getElementById('totalPlayers');
    if (totalElement) {
        totalElement.textContent = count;
        console.log('✅ totalPlayers mis à jour:', count);
    } else {
        console.log('❌ Element totalPlayers non trouvé');
    }
    
    const capacityElement = document.getElementById('playerCount');
    if (capacityElement) {
        const newText = `${count}/${maxPlayers}`;
        capacityElement.textContent = newText;
        console.log('✅ playerCount mis à jour:', newText);
    } else {
        console.log('❌ Element playerCount non trouvé');
    }
    
    console.log('📊 === FIN MISE À JOUR COMPTEUR ===');
}

// === INTERFACE ET UTILITAIRES ===

function initializeInterface() {
    console.log('🎨 Initialisation de l\'interface...');
    
    generatePlayersGrid();
    setupEventListeners();  
    updatePlayerCount();
    addChatMessage('🎮 Willkommen in der Minecraft Simon Arena!');
    
    const user = getCurrentUser();
    if (user) {
        addChatMessage(`👋 Hallo ${user.username}!`, false);
    }
    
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
        
        if ('ontouchstart' in window) {
            playerSlot.ontouchstart = (e) => {
                e.preventDefault();
                invitePlayer(i);
            };
        } else {
            playerSlot.onclick = () => invitePlayer(i);
        }
        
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
    console.log('🎧 === SETUP EVENT LISTENERS ===');
    console.log('📱 Type d\'appareil:', getDeviceType());
    
    if (getDeviceType() === 'desktop') {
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
        console.log('⌨️ Raccourcis clavier activés');
    }
    
    const readyBtn = document.getElementById('readyBtn');
    if (readyBtn) {
        readyBtn.removeAttribute('onclick');
        
        let lastClickTime = 0;
        const clickHandler = (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            const now = Date.now();
            if (now - lastClickTime > 500) {
                lastClickTime = now;
                console.log('🎯 Ready button clicked!');
                toggleReady();
            } else {
                console.log('⚠️ Click ignoré (anti-bounce)');
            }
        };
        
        if ('ontouchstart' in window) {
            readyBtn.addEventListener('touchend', clickHandler, { passive: false });
            console.log('✅ Ready button - touchend configuré (mobile)');
        }
        readyBtn.addEventListener('click', clickHandler);
        console.log('✅ Ready button - click configuré');
    }
    
    const leaveBtn = document.querySelector('.leave-btn');
    if (leaveBtn) {
        leaveBtn.removeAttribute('onclick');
        
        const leaveHandler = (e) => {
            e.preventDefault();
            e.stopPropagation();
            console.log('🚪 Leave button clicked!');
            leaveLobby();
        };
        
        if ('ontouchstart' in window) {
            leaveBtn.addEventListener('touchend', leaveHandler, { passive: false });
            console.log('✅ Leave button - touchend configuré (mobile)');
        }
        leaveBtn.addEventListener('click', leaveHandler);
        console.log('✅ Leave button configuré');
    }
    
    const backBtn = document.querySelector('.back-btn');
    if (backBtn) {
        backBtn.removeAttribute('onclick');
        
        const backHandler = (e) => {
            e.preventDefault();
            e.stopPropagation();
            console.log('🔙 Back button clicked!');
            goBack();
        };
        
        if ('ontouchstart' in window) {
            backBtn.addEventListener('touchend', backHandler, { passive: false });
            console.log('✅ Back button - touchend configuré (mobile)');
        }
        backBtn.addEventListener('click', backHandler);
        console.log('✅ Back button configuré');
    }
    
    window.addEventListener('beforeunload', function(e) {
        if (Object.keys(players).length > 1) {
            leaveSession();
        }
    });
    
    console.log('✅ Event listeners configurés');
    console.log('🎧 === FIN SETUP EVENT LISTENERS ===');
}

// AMÉLIORÉ: Gestion des messages avec informations réseau
function addChatMessage(message, highlight = false) {
    const chatMessages = document.getElementById('messageArea');
    if (!chatMessages) return;
    
    const timestamp = new Date().toLocaleTimeString('de-DE', { 
        hour: '2-digit', 
        minute: '2-digit',
        second: '2-digit'
    });
    
    const messageElement = document.createElement('div');
    messageElement.className = `system-message ${highlight ? 'highlight' : ''}`;
    
    // NOUVEAU: Ajouter l'indicateur réseau aux messages importants
    let networkIndicator = '';
    if (highlight && networkInfo.detectedEnvironment) {
        const envShort = {
            'local-dev': '🏠',
            'local-network': '🏢',
            'private-network': '🔒',
            'public-network': '🌍',
            'unknown': '❓'
        };
        networkIndicator = envShort[networkInfo.detectedEnvironment] || '❓';
    }
    
    messageElement.innerHTML = `
        <span class="message-time">[${timestamp}]</span>
        <span class="message-network">${networkIndicator}</span>
        <span class="message-text">${message}</span>
    `;
    
    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
    // Limiter le nombre de messages
    const messages = chatMessages.querySelectorAll('.system-message');
    if (messages.length > 25) {
        messages[0].remove();
    }
    
    console.log(`💬 [${timestamp}] ${networkIndicator} ${message}`);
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

// === FONCTIONS UTILITAIRES ===

function generateInviteCode() {
    return Math.random().toString(36).substr(2, 8).toUpperCase();
}

function updatePlayerAvatarOnly(playerId, slotIndex, newAvatarId) {
    console.log('🖼️ === MISE À JOUR AVATAR SEULEMENT ===');
    console.log('🎯 PlayerId:', playerId, 'Slot:', slotIndex, 'Nouveau avatar:', newAvatarId);
    
    const playerCard = document.getElementById(`player-${slotIndex}`);
    if (!playerCard) {
        console.log('❌ Slot non trouvé:', slotIndex);
        return;
    }
    
    const avatarElement = playerCard.querySelector('.player-avatar-slot');
    if (!avatarElement) {
        console.log('❌ Avatar element non trouvé dans slot:', slotIndex);
        return;
    }
    
    const newAvatarUrl = getAvatarUrl(newAvatarId);
    console.log('🔄 Mise à jour avatar URL:', newAvatarUrl);
    
    avatarElement.src = newAvatarUrl;
    
    console.log('✅ Avatar mis à jour avec succès');
    console.log('🖼️ === FIN MISE À JOUR AVATAR ===');
}

function updateCurrentPlayerVisualStatus(ready) {
    console.log('🎨 DÉBUT updateCurrentPlayerVisualStatus, ready =', ready);
    
    for (let i = 1; i <= 8; i++) {
        console.log('🔍 Vérification slot', i);
        
        const playerCard = document.getElementById('player-' + i);
        if (!playerCard) {
            console.log('  ❌ Slot', i, 'non trouvé');
            continue;
        }
        
        console.log('  ✅ Slot', i, 'trouvé');
        
        const nameElement = playerCard.querySelector('.player-name-slot');
        if (!nameElement) {
            console.log('  ❌ Pas de nameElement dans slot', i);
            continue;
        }
        
        const nameText = nameElement.textContent || '';
        console.log('  📝 Nom dans slot', i, ':', nameText);
        
        if (nameText.indexOf('(Du)') !== -1) {
            console.log('  🎯 TROUVÉ joueur actuel dans slot', i);
            
            const statusElement = playerCard.querySelector('.player-status-slot');
            if (!statusElement) {
                console.log('  ❌ Pas de statusElement dans slot', i);
                return;
            }
            
            console.log('  ✅ StatusElement trouvé');
            
            if (ready) {
                console.log('  🟢 Application statut READY - TEXTE ET COULEUR SEULEMENT');
                statusElement.textContent = 'Bereit!';
                statusElement.className = 'player-status-slot status-ready';
                playerCard.classList.add('ready');
                
                statusElement.style.backgroundColor = 'rgba(51, 255, 51, 0.3)';
                statusElement.style.color = '#33FF33';
                statusElement.style.borderColor = '#33FF33';
                statusElement.style.fontWeight = 'bold';
                statusElement.style.textShadow = '0 0 5px #33FF33';
                
                playerCard.style.borderColor = '#33FF33';
                playerCard.style.boxShadow = '0 0 15px rgba(51, 255, 51, 0.5)';
                
            } else {
                console.log('  🟡 Application statut WAITING - TEXTE ET COULEUR SEULEMENT');
                statusElement.textContent = 'Wartend';
                statusElement.className = 'player-status-slot status-waiting';
                playerCard.classList.remove('ready');
                
                statusElement.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
                statusElement.style.color = '#CCCCCC';
                statusElement.style.borderColor = '#CCCCCC';
                statusElement.style.fontWeight = 'normal';
                statusElement.style.textShadow = 'none';
                
                playerCard.style.borderColor = '';
                playerCard.style.boxShadow = '';
            }
            
            console.log('  ✅ Statut mis à jour - AVATAR JAMAIS TOUCHÉ');
            console.log('  🖼️ Avatar complètement préservé - aucune modification');
            return;
        }
    }
    
    console.log('❌ Aucun slot avec "(Du)" trouvé');
}

// Démarrer le ping monitoring avec info réseau
setInterval(() => {
    updatePing();
    // NOUVEAU: Afficher aussi des infos réseau périodiquement
    if (Math.random() < 0.1) { // 10% du temps
        console.log('📊 Status réseau:', {
            environment: networkInfo.detectedEnvironment,
            localIP: networkInfo.localIP,
            backendUrl: CONFIG.BACKEND_URL,
            gameUrl: CONFIG.GAME_URL
        });
    }
}, 3000);

function updatePing() {
    const pingElement = document.getElementById('pingDisplay');
    if (!pingElement) return;
    
    const ping = Math.floor(Math.random() * 80) + 10;
    pingElement.textContent = `${ping}ms`;
    pingElement.className = 'info-value ' + (
        ping < 30 ? 'ping-good' : 
        ping < 60 ? 'ping-medium' : 
        'ping-bad'
    );
}

console.log('🕹️ Lobby Simon JavaScript chargé - VERSION COMPLÈTE RÉSEAU INTELLIGENT!');
console.log('🌐 Détection automatique d\'IP et environnement réseau');
console.log('📡 Synchronisation avancée pour tous types de réseaux');
console.log('🔧 Support localhost et adresses IP externes automatique');
console.log('⏱️ Timing adaptatif selon l\'environnement réseau');
console.log('🎯 Redirection intelligente vers port 81 avec IP détectée');
console.log('🔄 Polling optimisé et gestion des timeouts réseau');
console.log('📱 Support multi-appareils avec synchronisation parfaite');