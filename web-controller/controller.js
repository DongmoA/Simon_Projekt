/**
 * controller.js - Version finale standalone (sans imports)
 */

// Variables globales
let controllerId = null;
let mqttClient = null;
let gameController = null;

// État du jeu
const gameState = {
    isRegistered: false,
    isReady: false,
    isEliminated: false,
    currentSequence: [],
    currentRound: 0,
    completedSequences: 0,    // ✅ NOUVEAU : Nombre de séquences complétées (round)
    calculatedScore: 0,       // ✅ NOUVEAU : Score calculé (séquences + vitesse)
    currentRoundInputs: [],   // ✅ Inputs du round actuel seulement
    inputStartTime: 0,
    gameActive: false,
    // ✅ NOUVEAU : Gestion du chronomètre individuel
    playerStartTime: 0,       // Temps de début du jeu pour ce joueur
    currentRoundStartTime: 0, // Temps de début du round actuel
    totalPlayerTime: 0,       // Temps total cumulé de ce joueur
    timerInterval: null,      // Intervalle pour l'affichage du timer
    
    // ✅ NOUVEAU : Gestion du compte à rebours du timeout
    timeoutDuration: 0,       // Durée totale du timeout (ms)
    timeoutStartTime: 0,      // Timestamp de début du timeout
    countdownInterval: null   // Intervalle pour le compte à rebours
};

// Configuration MQTT intégrée
const mqttConfig = {
    BASE_PREFIX: "group-53/",
    getControllerRegisterTopic: (controllerId) => `group-53/controller/${controllerId}/register`,
    getControllerReadyTopic: (controllerId) => `group-53/controller/${controllerId}/ready`,
    getControllerInputTopic: (controllerId) => `group-53/controller/${controllerId}/input`,
    getControllerFeedbackTopic: (controllerId) => `group-53/controller/${controllerId}/feedback`,
    getGameSequenceTopic: () => "group-53/game/sequence",
    getGameStatusTopic: () => "group-53/game/status"
};

document.addEventListener('DOMContentLoaded', function() {
    try {
        initializeController();
        initializeParticles();
        setupEventListeners();
        initializeGameController();
        
        setTimeout(() => {
            document.body.classList.add('loaded');
        }, 100);
        
        console.log('✅ Controller fully initialized');
    } catch (error) {
        console.error('❌ Initialization error:', error);
    }
});

// Gestion propre de la fermeture de page
window.addEventListener('beforeunload', function() {
    if (mqttClient && gameState.isRegistered) {
        sendUnregisterMessage();
    }
});

// Gestion de la perte de focus (optionnel)
window.addEventListener('visibilitychange', function() {
    if (document.hidden) {
        console.log('🔍 Page hidden, keeping connection');
    } else {
        console.log('👁️ Page visible again');
        // Vérifier si on est toujours connecté
        if (mqttClient && mqttClient.connected && !gameState.isRegistered) {
            sendRegisterMessage();
        }
    }
});

function generateRandomId() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let result = 'web-';
    for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function initializeController() {
    // Get controller id from query parameter 'id' or generate new one
    const controllerIdElement = document.getElementById('controllerId');
    const params = new URLSearchParams(window.location.search);
    controllerId = params.get('id');

    // Generate controller id and append to URL if not given
    if (!controllerId) {
        controllerId = 'web-' + Math.random().toString(36).substring(2, 8);
        params.set('id', controllerId);
        window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    }
    
    if (controllerIdElement) {
        controllerIdElement.innerText = controllerId;
    }
    
    console.log('Controller initialized with ID:', controllerId);
    
    // Initialiser MQTT
    initializeMQTTConnection();
}

function initializeMQTTConnection() {
    // Attendre que window.__ENV__ soit disponible
    if (typeof window.__ENV__ === 'undefined') {
        console.warn('⚠️ ENV not loaded yet, retrying...');
        setTimeout(initializeMQTTConnection, 500);
        return;
    }
    
    // Vérifier si mqtt.js est chargé
    if (typeof mqtt === 'undefined') {
        console.warn('⚠️ MQTT library not loaded, working in local mode');
        return;
    }
    
    try {
        const brokerUrl = `ws://${window.__ENV__.MQTT_BROKER_URL}:${window.__ENV__.MQTT_BROKER_PORT}`;
        console.log(`🔌 Attempting MQTT connection to: ${brokerUrl}`);
        
        mqttClient = mqtt.connect(brokerUrl, {
            username: window.__ENV__.MQTT_USERNAME,
            password: window.__ENV__.MQTT_PASSWORD,
            clientId: controllerId + '-' + Math.random().toString(36).substring(2, 8),
            clean: true,
            reconnectPeriod: 5000,
            connectTimeout: 10000,
            keepalive: 60
        });

        setupMQTTHandlers();
        console.log('🎮 MQTT connection initiated');
    } catch (error) {
        console.error('❌ MQTT connection failed:', error);
        // Essayer de se reconnecter après un délai
        setTimeout(initializeMQTTConnection, 5000);
    }
}

function setupMQTTHandlers() {
    if (!mqttClient) return;

    mqttClient.on('connect', () => {
        console.log('✅ Connected to MQTT broker');
        
        // Auto-register
        sendRegisterMessage();
        
        // Subscribe to topics
        subscribeMQTTTopics();
        
        // Démarrer le heartbeat
        startHeartbeat();
    });

    mqttClient.on('message', (topic, message) => {
        const msg = message.toString();
        console.log(`📥 Message received [${topic}]:`, msg);
        handleMQTTMessage(topic, msg);
    });

    mqttClient.on('error', (error) => {
        console.error('❌ MQTT Error:', error);
    });

    mqttClient.on('close', () => {
        console.log('⚠️ MQTT connection closed');
        gameState.isRegistered = false;
        stopHeartbeat();
    });

    mqttClient.on('disconnect', () => {
        console.log('🔌 MQTT disconnected');
        gameState.isRegistered = false;
    });

    mqttClient.on('reconnect', () => {
        console.log('🔄 MQTT reconnecting...');
        stopHeartbeat();
    });
    
    // Nouveau: Gestion de la fermeture de la fenêtre
    window.addEventListener('beforeunload', () => {
        console.log('🔄 Window closing, sending disconnect message');
        sendDisconnectMessage();
        
        // Attendre un peu pour s'assurer que le message est envoyé
        setTimeout(() => {
            if (mqttClient && mqttClient.connected) {
                mqttClient.end();
            }
        }, 100);
    });
    
    // Nouveau: Gestion de la perte de focus (optionnel)
    window.addEventListener('blur', () => {
        console.log('📱 Window lost focus');
    });
    
    window.addEventListener('focus', () => {
        console.log('📱 Window gained focus');
        // Renvoyer un heartbeat quand la fenêtre reprend le focus
        if (mqttClient && mqttClient.connected) {
            sendHeartbeat();
            // Envoyer aussi un register pour s'assurer qu'on est bien enregistré
            sendRegisterMessage();
        }
    });
    
    // Nouveau: Gestion de la fermeture de l'onglet/navigateur
    window.addEventListener('pagehide', () => {
        console.log('🔄 Page hiding, sending disconnect message');
        sendDisconnectMessage();
    });
    
    // Nouveau: Gestion de la fermeture de l'onglet/navigateur (alternative)
    window.addEventListener('unload', () => {
        console.log('🔄 Page unloading, sending disconnect message');
        sendDisconnectMessage();
    });
    
    // Nouveau: Gestion de la fermeture via Ctrl+W ou Cmd+W
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'w') {
            console.log('🔄 Ctrl+W detected, sending disconnect message');
            sendDisconnectMessage();
        }
    });
    
    // Nouveau: Gestion de la fermeture via Alt+F4 (Windows)
    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.key === 'F4') {
            console.log('🔄 Alt+F4 detected, sending disconnect message');
            sendDisconnectMessage();
        }
    });
}

function sendRegisterMessage() {
    if (!mqttClient || !controllerId || gameState.isRegistered) return;

    const topic = mqttConfig.getControllerRegisterTopic(controllerId);
    const message = JSON.stringify({
        register: true,
        controllerId: controllerId
    });

    mqttClient.publish(topic, message, (error) => {
        if (error) {
            console.error('❌ Failed to send register:', error);
        } else {
            console.log(`🎮 Register sent: ${controllerId}`);
            gameState.isRegistered = true;
        }
    });
}

function sendUnregisterMessage() {
    if (!mqttClient || !controllerId || !gameState.isRegistered) return;

    const topic = mqttConfig.getControllerRegisterTopic(controllerId);
    const message = JSON.stringify({
        register: false,
        controllerId: controllerId
    });

    mqttClient.publish(topic, message, (error) => {
        if (error) {
            console.error('❌ Failed to send unregister:', error);
        } else {
            console.log(`🎮 Unregister sent: ${controllerId}`);
            gameState.isRegistered = false;
        }
    });
}

// Nouveau: Envoyer un message de déconnexion
function sendDisconnectMessage() {
    if (!controllerId) {
        console.log('❌ No controller ID available for disconnect');
        return;
    }

    console.log(`🔌 Attempting to send disconnect for: ${controllerId}`);

    // Essayer d'envoyer via MQTT si disponible
    if (mqttClient && mqttClient.connected) {
        const topic = mqttConfig.getControllerRegisterTopic(controllerId);
        const message = JSON.stringify({
            register: false,
            controllerId: controllerId,
            disconnect: true,
            timestamp: Date.now()
        });

        // Essayer d'envoyer le message plusieurs fois pour s'assurer qu'il passe
        const sendDisconnect = () => {
            mqttClient.publish(topic, message, (error) => {
                if (error) {
                    console.error('❌ Failed to send disconnect via MQTT:', error);
                    // Réessayer une fois
                    setTimeout(sendDisconnect, 50);
                } else {
                    console.log(`🔌 Disconnect sent via MQTT: ${controllerId}`);
                }
            });
        };
        
        sendDisconnect();
    } else {
        console.log('⚠️ MQTT not available, trying HTTP disconnect');
        // Fallback: essayer d'envoyer via HTTP
        sendDisconnectViaHttp();
    }
}

// Nouveau: Fallback HTTP pour la déconnexion
function sendDisconnectViaHttp() {
    if (!controllerId) return;

    const disconnectData = {
        controllerId: controllerId,
        register: false,
        disconnect: true,
        timestamp: Date.now()
    };

    // Essayer d'envoyer via HTTP POST
    fetch('/api/controller/disconnect', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(disconnectData)
    })
    .then(response => {
        if (response.ok) {
            console.log(`🔌 Disconnect sent via HTTP: ${controllerId}`);
        } else {
            console.error(`❌ HTTP disconnect failed: ${response.status}`);
        }
    })
    .catch(error => {
        console.error('❌ HTTP disconnect error:', error);
    });
}

// Nouveau: Système de heartbeat
let heartbeatInterval = null;

function startHeartbeat() {
    if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
    }
    
    // Envoyer un heartbeat toutes les 2 secondes au lieu de 3
    heartbeatInterval = setInterval(() => {
        sendHeartbeat();
    }, 2000);
    
    console.log('💓 Heartbeat started (every 2 seconds)');
}

function stopHeartbeat() {
    if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
        heartbeatInterval = null;
        console.log('💓 Heartbeat stopped');
    }
}

function sendHeartbeat() {
    if (!mqttClient || !controllerId || !mqttClient.connected) return;

    const topic = mqttConfig.getControllerRegisterTopic(controllerId);
    const message = JSON.stringify({
        heartbeat: true,
        controllerId: controllerId,
        timestamp: Date.now()
    });

    mqttClient.publish(topic, message, (error) => {
        if (error) {
            console.error('❌ Failed to send heartbeat:', error);
        } else {
            console.log(`💓 Heartbeat sent: ${controllerId}`);
        }
    });
}

function subscribeMQTTTopics() {
    if (!mqttClient || !controllerId) return;

    // Subscribe to personal feedback
    const feedbackTopic = mqttConfig.getControllerFeedbackTopic(controllerId);
    mqttClient.subscribe(feedbackTopic);
    
    // Subscribe to game sequence
    mqttClient.subscribe(mqttConfig.getGameSequenceTopic());
    
    // Subscribe to game status
    mqttClient.subscribe(mqttConfig.getGameStatusTopic());
    
    console.log('📡 Subscribed to MQTT topics');
}

function handleMQTTMessage(topic, message) {
    try {
        const msg = JSON.parse(message);
        
        if (topic.includes('/feedback')) {
            handleFeedback(msg);
        } else if (topic === mqttConfig.getGameSequenceTopic()) {
            handleGameSequence(msg);
        } else if (topic === mqttConfig.getGameStatusTopic()) {
            handleGameStatus(msg);
        }
    } catch (error) {
        console.error('❌ Error parsing MQTT message:', error);
    }
}

function sendReadyMessage(isReady) {
    if (!mqttClient || !controllerId) {
        console.log(`🎮 Ready status (local): ${isReady}`);
        return;
    }

    const topic = mqttConfig.getControllerReadyTopic(controllerId);
    const message = JSON.stringify({
        ready: isReady,
        controllerId: controllerId
    });

    mqttClient.publish(topic, message);
    console.log(`📤 Ready status sent: ${isReady}`);
}

function sendInputMessage(color, position, executionTime) {
    if (!mqttClient || !controllerId) {
        console.log(`🎮 Input (local): ${color} at ${position} (${executionTime}ms)`);
        return;
    }

    const topic = mqttConfig.getControllerInputTopic(controllerId);
    const message = JSON.stringify({
        color: color.toUpperCase(),
        position: position,
        executionTime: executionTime,
        timestamp: Date.now()
    });

    mqttClient.publish(topic, message);
    console.log(`📤 Input sent: ${color} at position ${position}`);
}

function initializeGameController() {
    gameController = {
        handleRegistrationConfirmed: handleRegistrationConfirmed,
        handleSequenceReceived: handleSequenceReceived,
        handleInputFeedback: handleInputFeedback,
        handleElimination: handleElimination,
        handleGameStatusChanged: handleGameStatusChanged
    };
    
    window.gameController = gameController;
    console.log('🎮 Game controller initialized');
}

function initializeParticles() {
    const container = document.getElementById('particlesContainer');
    if (!container) return;
    
    const colors = ['red', 'green', 'blue', 'yellow'];
    
    for (let i = 0; i < 12; i++) {
        const particle = document.createElement('div');
        particle.className = `particle ${colors[Math.floor(Math.random() * colors.length)]}`;
        particle.style.left = Math.random() * 100 + '%';
        particle.style.animationDelay = Math.random() * 8 + 's';
        particle.style.animationDuration = (6 + Math.random() * 4) + 's';
        container.appendChild(particle);
    }
}

function setupEventListeners() {
    // Event listeners pour les boutons de couleur
    const quarters = document.querySelectorAll('.controller-quarter');
    console.log(`Found ${quarters.length} quarter buttons`);
    
    quarters.forEach(quarter => {
        quarter.addEventListener('mousedown', function() {
            this.classList.add('active');
            // Envoyer un heartbeat quand l'utilisateur interagit
            sendActivityHeartbeat();
        });
        
        quarter.addEventListener('mouseup', function() {
            this.classList.remove('active');
        });
        
        quarter.addEventListener('mouseleave', function() {
            this.classList.remove('active');
        });
        
        quarter.addEventListener('touchstart', function(e) {
            e.preventDefault();
            this.classList.add('active');
            // Envoyer un heartbeat quand l'utilisateur interagit
            sendActivityHeartbeat();
        });
        
        quarter.addEventListener('touchend', function(e) {
            e.preventDefault();
            this.classList.remove('active');
        });
        
        quarter.addEventListener('click', function() {
            const color = this.dataset.color;
            if (color) {
                handleColorClick(color);
            }
        });
    });
    
    // Event listener pour le bouton Ready
    const readyButton = document.getElementById('readyButton');
    if (readyButton) {
        readyButton.addEventListener('click', function() {
            toggleReadyState();
            // Envoyer un heartbeat quand l'utilisateur interagit
            sendActivityHeartbeat();
        });
        console.log('✅ Ready button listener added');
    }
    
    // Nouveau: Event listeners pour l'activité utilisateur
    document.addEventListener('mousemove', sendActivityHeartbeat);
    document.addEventListener('keydown', sendActivityHeartbeat);
    document.addEventListener('touchstart', sendActivityHeartbeat);
    
    // Support clavier
    const keyMap = {
        q: "green",
        w: "red",
        a: "yellow",
        s: "blue"
    };

    document.addEventListener("keydown", (event) => {
        const color = keyMap[event.key.toLowerCase()];
        if (color) {
            handleColorClick(color);
        }
    });
    
    console.log('✅ All event listeners setup complete');
}

// ========== GESTION DU JEU ==========

function handleColorClick(color) {
    console.log('🎮 Color clicked:', color);
    
    // Feedback visuel et sonore immédiat
    triggerColorFlash(color);
    playColorTone(color);
    
    // Si en mode jeu, traiter l'input
    if (gameState.gameActive && !gameState.isEliminated) {
        const clickTime = Date.now();
        const executionTime = clickTime - gameState.inputStartTime;
        const position = gameState.currentRoundInputs.length; // Position dans la séquence actuelle
        
        console.log(`🎯 Game input: ${color} at position ${position} (${executionTime}ms)`);
        
        // Enregistrer l'input localement pour ce round
        gameState.currentRoundInputs.push({
            color: color,
            position: position,
            executionTime: executionTime,
            timestamp: clickTime
        });
        
        // Envoyer au backend
        sendInputMessage(color, position, executionTime);
        
        // ✅ CORRIGÉ : Le score ne change pas pendant l'input - seulement à la fin de la séquence
        // updateScore reste inchangé
        updateTime(executionTime);
    } else {
        // Mode normal
        console.log(`${controllerId} ${color} pressed!`);
    }
}

function toggleReadyState() {
    if (gameState.isEliminated) {
        showMessage('❌ You are eliminated, cannot change ready state');
        return;
    }
    
    const button = document.getElementById('readyButton');
    if (!button) return;
    
    if (gameState.isReady) {
        gameState.isReady = false;
        button.classList.remove('ready-state');
        button.textContent = 'Ready';
        showMessage('Not ready');
        sendReadyMessage(false);
    } else {
        gameState.isReady = true;
        button.classList.add('ready-state');
        button.textContent = 'Waiting...';
        showMessage('Ready! Waiting for game to start...');
        sendReadyMessage(true);
    }
    
    console.log(`🎮 Ready state: ${gameState.isReady}`);
}

// ========== CALLBACKS MQTT ==========

function handleRegistrationConfirmed(registered) {
    gameState.isRegistered = registered;
    if (registered) {
        showMessage('✅ Successfully registered!');
        console.log(`✅ ${controllerId} registered successfully`);
    } else {
        showMessage('❌ Registration failed');
        console.log(`❌ ${controllerId} registration failed`);
    }
}

// ✅ FONCTION MANQUANTE AJOUTÉE !
function handleSequenceReceived(sequence, round, timeout, cumulativeTime = 0) {
    console.log(`🎯 Sequence received for round ${round}:`, sequence);
    
    if (gameState.isEliminated) return;
    
    gameState.currentSequence = sequence;
    gameState.currentRound = round;
    gameState.currentRoundInputs = []; // Reset inputs du round actuel
    gameState.gameActive = false;
    
    // ✅ NOUVEAU : Initialiser le chronomètre individuel
    if (round === 1) {
        gameState.playerStartTime = Date.now();
        gameState.totalPlayerTime = 0;
        console.log(`⏱️ Player timer started for ${controllerId}`);
    }
    
    showMessage(`Round ${round} - Watch the sequence!`);
    showGameInfo();
    updateGameDisplay(); // ✅ NOUVEAU : Afficher Score (calculé) + Round (séquences) + Time
    
    console.log("message send to method playSequenceAndstartInput");
    // ✅ JOUER LA SÉQUENCE (audio + visuel)
    playSequenceAndStartInput(sequence, timeout);
}

function handleGameSequence(msg) {
    if (msg.sequence && msg.round && msg.timeout) {
        // ✅ CORRIGÉ : Plus de temps cumulatif global - chaque joueur gère son timer
        handleSequenceReceived(msg.sequence, msg.round, msg.timeout);
    }
}

function handleFeedback(msg) {
    if (msg.result) {
        handleInputFeedback(msg.result);
    } else if (msg.eliminated) {
        handleElimination(msg.reason, msg.finalScore);
    } else if (msg.registered !== undefined) {
        handleRegistrationConfirmed(msg.registered);
    }
}

function handleGameStatus(msg) {
    handleGameStatusChanged(msg.status, msg.controllers, msg.round);
}

async function playSequenceAndStartInput(sequence, timeout) {
    console.log("method playSequenceAndStarInput is called ") ;
    setInputsEnabled(false);
    await playColorSequence(sequence);
    
    setTimeout(() => {
        gameState.gameActive = true;
        gameState.inputStartTime = Date.now();
        
        // ✅ NOUVEAU : Démarrer le chronomètre du round
        gameState.currentRoundStartTime = Date.now();
        startPlayerTimer();
        
        // ✅ NOUVEAU : Démarrer le compte à rebours du timeout
        startTimeoutCountdown(timeout);
        
        setInputsEnabled(true);
        showMessage(`Your turn! Repeat the sequence.`);
    }, 1000);
}

function handleInputFeedback(result) {
    console.log(`📢 Feedback: ${result}`);
    
    switch(result) {
        case 'CORRECT':
            showMessage('✅ Correct!');
            break;
        case 'SEQUENCE_COMPLETED':
            showMessage('🎯 Sequence completed!');
            gameState.gameActive = false;
            setInputsEnabled(false);
            
            // ✅ NOUVEAU : Arrêter le compte à rebours du timeout
            stopTimeoutCountdown();
            
            // ✅ NOUVEAU : Incrémenter le score (séquence complétée)
            gameState.completedSequences++;
            
            // Arrêter le chronomètre du round et cumuler le temps
            stopPlayerTimer();
            
            // Mettre à jour l'affichage complet
            updateGameDisplay();
            
            console.log(`🎯 Sequence ${gameState.completedSequences} completed! Total time: ${gameState.totalPlayerTime}ms`);
            break;
        case 'ELIMINATED':
        case 'WRONG_COLOR':
            handleElimination('Wrong color', null);
            break;
        case 'GAME_NOT_PLAYING':
            showMessage('⚠️ Game not active');
            gameState.gameActive = false;
            setInputsEnabled(false);
            break;
    }
}

function handleElimination(reason, finalScore) {
    gameState.isEliminated = true;
    gameState.gameActive = false;
    gameState.isReady = false;
    
    // ✅ NOUVEAU : Arrêter le compte à rebours du timeout
    stopTimeoutCountdown();
    
    // ✅ NOUVEAU : Arrêter définitivement le chronomètre
    stopPlayerTimer();
    
    setInputsEnabled(false);
    
    const button = document.getElementById('readyButton');
    if (button) {
        button.classList.remove('ready-state');
        button.textContent = 'Eliminated';
        button.disabled = true;
    }
    
    const scoreText = finalScore ? ` (Score: ${finalScore.toFixed(2)})` : '';
    const playerScoreText = ` (Sequences: ${gameState.completedSequences}, Time: ${(gameState.totalPlayerTime / 1000).toFixed(1)}s)`;
    showMessage(`💀 Eliminated: ${reason}${scoreText}${playerScoreText}`, 'error');
    hideGameInfo();
}

function handleGameStatusChanged(status, controllers, round) {
    console.log(`🎮 Game status: ${status}`);
    
    switch(status) {
        case 'WAITING':
            resetGameState();
            showMessage('Waiting for players...');
            break;
        case 'PLAYING':
            showMessage('Game started!');
            break;
        case 'FINISHED':
            gameState.gameActive = false;
            setInputsEnabled(false);
            showMessage('🏆 Game finished!');
            break;
    }
}

// ========== UTILITAIRES ==========

function resetGameState() {
    gameState.gameActive = false;
    gameState.isEliminated = false;
    gameState.currentSequence = [];
    gameState.currentRound = 0;
    gameState.completedSequences = 0;
    gameState.calculatedScore = 0;      // ✅ Reset du score
    gameState.currentRoundInputs = [];     // ✅ Reset des inputs du round
    
    // ✅ NOUVEAU : Reset du chronomètre individuel
    gameState.playerStartTime = 0;
    gameState.currentRoundStartTime = 0;
    gameState.totalPlayerTime = 0;
    stopPlayerTimer();
    
    // ✅ NOUVEAU : Arrêter le compte à rebours du timeout
    stopTimeoutCountdown();
    
    updateGameDisplay();
    
    setInputsEnabled(false);
    hideGameInfo();
    
    const button = document.getElementById('readyButton');
    if (button) {
        button.disabled = false;
        button.classList.remove('ready-state');
        button.textContent = 'Ready';
    }
    gameState.isReady = false;
}

function setInputsEnabled(enabled) {
    const quarters = document.querySelectorAll('.controller-quarter');
    quarters.forEach(quarter => {
        if (enabled && !gameState.isEliminated) {
            quarter.style.pointerEvents = 'auto';
            quarter.style.opacity = '1';
        } else {
            quarter.style.pointerEvents = 'none';
            quarter.style.opacity = '0.5';
        }
    });
}

// ========== FONCTIONS AUDIO ET VISUELLES ==========

let audioContext = null;

function getAudioContext() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioContext;
}

function playTone(frequency, duration = 300) {
    try {
        const context = getAudioContext();
        const oscillator = context.createOscillator();
        const gainNode = context.createGain();
        
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        oscillator.connect(gainNode);
        gainNode.connect(context.destination);
        gainNode.gain.value = 0.2;
        
        oscillator.start();
        setTimeout(() => {
            try {
                oscillator.stop();
                oscillator.disconnect();
                gainNode.disconnect();
            } catch (e) {}
        }, duration);
        
    } catch (error) {
        console.error('Audio error:', error);
    }
}

window.addEventListener('click', () => {
    try {
        const ctx = getAudioContext();
        if (ctx.state === 'suspended') {
            ctx.resume();
        }
    } catch (error) {
        console.error('Audio context error:', error);
    }
}, { once: true });

function playColorTone(color) {
    const quarter = document.querySelector(`[data-color="${color}"]`);
    if (quarter) {
        const frequency = parseInt(quarter.getAttribute('data-tone'), 10);
        if (frequency && !isNaN(frequency)) {
            playTone(frequency);
        }
    }
}

async function playColorSequence(colors) {
    console.log("i am called playcolorSequence...") ;
    if (!Array.isArray(colors)) return;
    
    for (const Color of colors) {
        const color = Color.toLowerCase() ;
        console.log(color) ;
        const quarter = document.querySelector(`[data-color="${color}"]`);
        if (quarter) {
            quarter.classList.add("active");
            playColorTone(color);
            await new Promise(resolve => setTimeout(resolve, 600));
            quarter.classList.remove("active");
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }
}

function triggerColorFlash(color) {
    const quarter = document.querySelector(`[data-color="${color}"]`);
    if (quarter) {
        quarter.style.filter = 'brightness(1.8)';
        setTimeout(() => {
            quarter.style.filter = '';
        }, 200);
    }
}

function showGameInfo() {
    const gameInfo = document.getElementById('gameInfo');
    const welcomeMessage = document.getElementById('welcomeMessage');
    
    if (gameInfo) gameInfo.style.display = 'flex';
    if (welcomeMessage) welcomeMessage.style.display = 'none';
}

function hideGameInfo() {
    const gameInfo = document.getElementById('gameInfo');
    const welcomeMessage = document.getElementById('welcomeMessage');
    
    if (gameInfo) gameInfo.style.display = 'none';
    if (welcomeMessage) welcomeMessage.style.display = 'block';
}

function updateScore(score) {
    const element = document.getElementById('gameScore');
    if (element) element.textContent = score;
}

function updateRound(round) {
    const element = document.getElementById('gameRound');
    if (element) element.textContent = round;
}

function updateTime(timeMs) {
    const element = document.getElementById('gameTime');
    if (element) element.textContent = timeMs + 'ms';
}

// ✅ OPTIMAL : Calcul de score équitable - 85% Progression + 15% Efficacité
function calculateFinalScore(completedSequences, totalTimeSeconds) {
    if (completedSequences === 0) return 0;
    
    // Score principal (85%) : Progression avec difficulté croissante
    let progressionScore = 0;
    for (let round = 1; round <= completedSequences; round++) {
        // Chaque round vaut plus que le précédent (difficulté croissante)
        const roundScore = round * round * 50;
        progressionScore += roundScore;
    }
    
    // Bonus efficacité (15%) : Récompense la constance, pas la vitesse pure
    let efficiencyBonus = 0;
    if (completedSequences > 0) {
        // Temps de référence adaptatif : plus de temps pour les rounds difficiles
        let referenceTime = 0;
        for (let round = 1; round <= completedSequences; round++) {
            referenceTime += round * 2.0; // 2s, 4s, 6s, 8s, 10s...
        }
        
        if (totalTimeSeconds < referenceTime) {
            // Bonus maximum = 20% du score de progression
            const efficiencyRatio = Math.min(1.0, (referenceTime - totalTimeSeconds) / referenceTime);
            efficiencyBonus = Math.round(progressionScore * 0.2 * efficiencyRatio);
        }
    }
    
    return progressionScore + efficiencyBonus;
}

// ✅ NOUVEAU : Fonctions de gestion du compte à rebours du timeout

function startTimeoutCountdown(timeoutMs) {
    // Arrêter l'ancien compte à rebours s'il existe
    stopTimeoutCountdown();
    
    gameState.timeoutDuration = timeoutMs;
    gameState.timeoutStartTime = Date.now();
    
    // Afficher le compte à rebours
    const countdownElement = document.getElementById('timeoutCountdown');
    if (countdownElement) {
        countdownElement.style.display = 'block';
        countdownElement.classList.remove('critical');
    }
    
    // Démarrer l'intervalle de mise à jour
    gameState.countdownInterval = setInterval(updateTimeoutCountdown, 100);
    
    console.log(`⏰ Timeout countdown started: ${timeoutMs}ms`);
}

function updateTimeoutCountdown() {
    const now = Date.now();
    const elapsed = now - gameState.timeoutStartTime;
    const remaining = Math.max(0, gameState.timeoutDuration - elapsed);
    const remainingSeconds = Math.ceil(remaining / 1000);
    
    const countdownElement = document.getElementById('timeoutCountdown');
    const countdownValue = document.getElementById('countdownValue');
    
    if (countdownValue) {
        countdownValue.textContent = remainingSeconds;
    }
    
    // État critique (≤ 5 secondes)
    if (remainingSeconds <= 5 && countdownElement) {
        countdownElement.classList.add('critical');
    }
    
    // ✅ CORRIGÉ : Arrêter le compte à rebours seulement quand vraiment terminé
    // Continuer jusqu'à 0 secondes affichées
    if (remaining <= 0) {
        console.log(`⏰ Timeout reached! Player should be eliminated`);
        stopTimeoutCountdown();
        
        // ✅ NOUVEAU : Notifier que le timeout est atteint
        // Le backend gérera l'élimination automatiquement
        showMessage('⏰ Timeout! You are eliminated.', 'error');
    }
}

function stopTimeoutCountdown() {
    if (gameState.countdownInterval) {
        clearInterval(gameState.countdownInterval);
        gameState.countdownInterval = null;
    }
    
    // Cacher le compte à rebours
    const countdownElement = document.getElementById('timeoutCountdown');
    if (countdownElement) {
        countdownElement.style.display = 'none';
        countdownElement.classList.remove('critical');
    }
    
    console.log(`⏰ Timeout countdown stopped`);
}

// ✅ NOUVEAU : Mettre à jour tous les affichages (Score, Round, Time)
function updateGameDisplay() {
    // Calculer le score final en temps réel
    const totalTimeSeconds = gameState.totalPlayerTime / 1000.0;
    gameState.calculatedScore = calculateFinalScore(gameState.completedSequences, totalTimeSeconds);
    
    // Mettre à jour l'affichage
    updateScore(gameState.calculatedScore);        // Score calculé (nouveau)
    updateRound(gameState.completedSequences);     // Nombre de séquences (ancien score)
    updatePlayerTime();                            // Temps individuel du joueur
}

// ✅ NOUVEAU : Fonctions de gestion du chronomètre individuel par joueur

function startPlayerTimer() {
    // Arrêter l'ancien timer s'il existe
    stopPlayerTimer();
    
    // Démarrer un nouveau timer qui s'actualise toutes les 100ms
    gameState.timerInterval = setInterval(() => {
        if (gameState.gameActive && gameState.currentRoundStartTime > 0) {
            updatePlayerTime();
        }
    }, 100);
    
    console.log(`⏱️ Individual timer started for ${controllerId}`);
}

function stopPlayerTimer() {
    if (gameState.timerInterval) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
        
        // Cumuler le temps du round terminé
        if (gameState.currentRoundStartTime > 0) {
            const roundTime = Date.now() - gameState.currentRoundStartTime;
            gameState.totalPlayerTime += roundTime;
            gameState.currentRoundStartTime = 0;
            console.log(`⏱️ Round completed in ${roundTime}ms. Total: ${gameState.totalPlayerTime}ms`);
        }
    }
}

function updatePlayerTime() {
    const element = document.getElementById('gameTime');
    if (element) {
        let currentTotalTime = gameState.totalPlayerTime;
        
        // Ajouter le temps du round actuel s'il est en cours
        if (gameState.currentRoundStartTime > 0) {
            currentTotalTime += (Date.now() - gameState.currentRoundStartTime);
        }
        
        const seconds = (currentTotalTime / 1000).toFixed(1);
        element.textContent = `${seconds}s`;
        
        // ✅ NOUVEAU : Recalculer et afficher le score en temps réel
        const totalTimeSeconds = currentTotalTime / 1000.0;
        const newCalculatedScore = calculateFinalScore(gameState.completedSequences, totalTimeSeconds);
        if (newCalculatedScore !== gameState.calculatedScore) {
            gameState.calculatedScore = newCalculatedScore;
            updateScore(gameState.calculatedScore);
        }
    }
}

function showMessage(message, type = 'success') {
    const messageDiv = document.createElement('div');
    const bgColor = type === 'error' ? 
        'linear-gradient(135deg, #ff3333, #cc0000)' : 
        'linear-gradient(135deg, #33ff33, #00cc00)';
    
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
        box-shadow: 0 0 20px rgba(51, 255, 51, 0.5);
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

// CSS pour animations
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

// Fonctions de test
window.testGame = {
    playSequence: (colors) => playColorSequence(colors || ['green', 'red', 'yellow', 'blue']),
    showGameInfo: showGameInfo,
    hideGameInfo: hideGameInfo,
    updateScore: (score) => updateScore(score || 3),
    updateRound: (round) => updateRound(round || 5),
    updateTime: (time) => updateTime(time || 1250),
    updateGameDisplay: () => updateGameDisplay(),
    resetGame: resetGameState,
    toggleReady: toggleReadyState,
    gameState: gameState,
    mqttStatus: () => mqttClient ? 'Connected' : 'Disconnected',
    // ✅ NOUVEAU : Fonctions de test pour le chronomètre individuel
    startTimer: () => startPlayerTimer(),
    stopTimer: () => stopPlayerTimer(),
    updatePlayerTime: () => updatePlayerTime(),
    
    // ✅ NOUVEAU : Fonctions de test pour le compte à rebours
    startCountdown: (seconds) => startTimeoutCountdown((seconds || 30) * 1000),
    stopCountdown: () => stopTimeoutCountdown(),
    testCountdown: () => {
        console.log('🧪 Testing timeout countdown...');
        startTimeoutCountdown(10000); // 10 secondes
        console.log('Countdown started for 10 seconds - should turn red at 5s');
    },
    testSequence: (round) => {
        handleSequenceReceived(['GREEN', 'RED'], round || 1, 10000);
    },
    completeSequence: () => {
        handleInputFeedback('SEQUENCE_COMPLETED');
    }
};

console.log('🎮 Controller.js standalone loaded successfully. Use window.testGame for testing.');

// Nouveau: Fonction pour envoyer un heartbeat lors d'activité utilisateur
let lastActivityHeartbeat = 0;
const ACTIVITY_HEARTBEAT_THROTTLE = 1000; // 1 seconde entre les heartbeats d'activité

function sendActivityHeartbeat() {
    const now = Date.now();
    if (now - lastActivityHeartbeat > ACTIVITY_HEARTBEAT_THROTTLE) {
        if (mqttClient && mqttClient.connected) {
            // Envoyer un heartbeat immédiat lors d'activité
            sendHeartbeat();
            lastActivityHeartbeat = now;
        }
    }
}