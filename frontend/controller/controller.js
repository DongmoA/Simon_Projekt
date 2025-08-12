/**
 * controller.js - Version corrigée avec modules ES6
 */
import Mqtt from './Mqtt.js';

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
    playerInputs: [],
    inputStartTime: 0,
    gameActive: false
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
    
    // Initialiser MQTT directement (modules ES6)
    try {
        mqttClient = new Mqtt();
        mqttClient.init(controllerId);
        console.log('🎮 MQTT initialized successfully');
    } catch (error) {
        console.error('❌ MQTT initialization failed:', error);
        mqttClient = null;
    }
}

function initializeGameController() {
    gameController = {
        handleRegistrationConfirmed: handleRegistrationConfirmed,
        handleSequenceReceived: handleSequenceReceived,
        handleInputFeedback: handleInputFeedback,
        handleElimination: handleElimination,
        handleGameStatusChanged: handleGameStatusChanged
    };
    
    // Exposer globalement pour MQTT
    window.gameController = gameController;
    console.log('🎮 Game controller initialized');
}

function initializeParticles() {
    const container = document.getElementById('particlesContainer');
    if (!container) {
        console.warn('⚠️ Particles container not found');
        return;
    }
    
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
        });
        console.log('✅ Ready button listener added');
    } else {
        console.warn('⚠️ Ready button not found');
    }
    
    // Support clavier (comme dans l'ancien code)
    const keyMap = {
        q: "green",
        w: "red",
        a: "yellow",
        s: "blue"
    };

    document.addEventListener("keydown", (event) => {
        const color = keyMap[event.key.toLowerCase()];
        if (color) {
            if (gameState.gameActive && !gameState.isEliminated) {
                handleColorClick(color);
            } else {
                // Mode normal, juste effet visuel/sonore
                triggerColorFlash(color);
                playColorTone(color);
            }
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
        const position = gameState.playerInputs.length;
        
        console.log(`🎯 Game input: ${color} at position ${position} (${executionTime}ms)`);
        
        // Enregistrer l'input localement
        gameState.playerInputs.push({
            color: color,
            position: position,
            executionTime: executionTime,
            timestamp: clickTime
        });
        
        // Envoyer au backend si MQTT disponible
        if (mqttClient && mqttClient.isConnectedToMqtt()) {
            try {
                mqttClient.sendInput(color, position, executionTime);
                console.log('📤 Input sent via MQTT');
            } catch (error) {
                console.error('❌ Failed to send input:', error);
            }
        }
        
        updateScore(gameState.playerInputs.length);
        updateTime(executionTime);
    } else {
        // Mode normal - juste log comme dans l'ancien code
        console.log(`${controllerId} ${color} pressed!`);
    }
}

function toggleReadyState() {
    if (gameState.isEliminated) {
        showMessage('❌ You are eliminated, cannot change ready state');
        return;
    }
    
    const button = document.getElementById('readyButton');
    if (!button) {
        console.warn('⚠️ Ready button not found');
        return;
    }
    
    if (gameState.isReady) {
        // Passer à not ready
        gameState.isReady = false;
        button.classList.remove('ready-state');
        button.textContent = 'Ready';
        showMessage('Not ready');
        
        if (mqttClient && mqttClient.isConnectedToMqtt()) {
            try {
                mqttClient.sendReady(false);
                console.log('📤 Ready=false sent via MQTT');
            } catch (error) {
                console.error('❌ Failed to send ready status:', error);
            }
        }
    } else {
        // Passer à ready
        gameState.isReady = true;
        button.classList.add('ready-state');
        button.textContent = 'Waiting...';
        showMessage('Ready! Waiting for game to start...');
        
        if (mqttClient && mqttClient.isConnectedToMqtt()) {
            try {
                mqttClient.sendReady(true);
                console.log('📤 Ready=true sent via MQTT');
            } catch (error) {
                console.error('❌ Failed to send ready status:', error);
            }
        }
    }
    
    console.log(`🎮 Ready state changed to: ${gameState.isReady}`);
}

// ========== CALLBACKS MQTT ==========

function handleRegistrationConfirmed(registered) {
    gameState.isRegistered = registered;
    
    if (registered) {
        showMessage('✅ Successfully registered!');
        console.log('🎮 Registration confirmed');
    } else {
        showMessage('❌ Registration failed');
        console.log('❌ Registration failed');
    }
}

function handleSequenceReceived(sequence, round, timeout) {
    console.log(`🎯 Sequence received for round ${round}:`, sequence, `timeout: ${timeout}ms`);
    
    if (gameState.isEliminated) {
        console.log('⚠️ Eliminated player ignoring sequence');
        return;
    }
    
    gameState.currentSequence = sequence;
    gameState.currentRound = round;
    gameState.playerInputs = [];
    gameState.gameActive = false;
    
    showMessage(`Round ${round} - Watch the sequence!`);
    showGameInfo();
    updateScore(0);
    
    // Jouer la séquence puis permettre les inputs
    playSequenceAndStartInput(sequence, timeout);
}

async function playSequenceAndStartInput(sequence, timeout) {
    try {
        console.log('🎵 Playing sequence:', sequence);
        
        // Désactiver les inputs pendant la séquence
        setInputsEnabled(false);
        
        // Jouer la séquence
        await playColorSequence(sequence);
        console.log('✅ Sequence playback complete');
        
        // Attendre un peu puis autoriser les inputs
        setTimeout(() => {
            gameState.gameActive = true;
            gameState.inputStartTime = Date.now();
            setInputsEnabled(true);
            
            showMessage(`Your turn! You have ${Math.round(timeout/1000)}s`);
            startCountdown(timeout);
            
            console.log(`🎮 Input phase started, timeout: ${timeout}ms`);
        }, 1000);
        
    } catch (error) {
        console.error('❌ Error during sequence playback:', error);
    }
}

function handleInputFeedback(result) {
    console.log(`📢 Input feedback: ${result}`);
    
    switch(result) {
        case 'CORRECT':
            showMessage('✅ Correct!');
            break;
            
        case 'SEQUENCE_COMPLETED':
            showMessage('🎯 Sequence completed! Well done!');
            gameState.gameActive = false;
            setInputsEnabled(false);
            break;
            
        case 'ELIMINATED':
        case 'WRONG_COLOR':
            handleElimination('Wrong color', null);
            break;
            
        case 'CONTROLLER_ELIMINATED':
            console.log('ℹ️ Already eliminated, ignoring');
            break;
            
        case 'GAME_NOT_PLAYING':
            showMessage('⚠️ Game not active');
            gameState.gameActive = false;
            setInputsEnabled(false);
            break;
            
        default:
            console.warn('⚠️ Unknown feedback result:', result);
    }
}

function handleElimination(reason, finalScore) {
    console.log(`❌ Eliminated: ${reason}, Score: ${finalScore}`);
    
    gameState.isEliminated = true;
    gameState.gameActive = false;
    gameState.isReady = false;
    
    setInputsEnabled(false);
    
    const button = document.getElementById('readyButton');
    if (button) {
        button.classList.remove('ready-state');
        button.textContent = 'Eliminated';
        button.disabled = true;
    }
    
    const scoreText = finalScore !== null && finalScore !== undefined ? 
        ` (Final Score: ${finalScore.toFixed(2)})` : '';
    showMessage(`💀 Eliminated: ${reason}${scoreText}`, 'error');
    
    hideGameInfo();
}

function handleGameStatusChanged(status, controllers, round) {
    console.log(`🎮 Game status: ${status}, Round: ${round}, Controllers: ${controllers?.length || 0}`);
    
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
            
        default:
            console.warn('⚠️ Unknown game status:', status);
    }
}

// ========== UTILITAIRES ==========

function resetGameState() {
    console.log('🔄 Resetting game state');
    
    gameState.gameActive = false;
    gameState.isEliminated = false;
    gameState.currentSequence = [];
    gameState.currentRound = 0;
    gameState.playerInputs = [];
    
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
    
    console.log(`🎮 Inputs ${enabled ? 'enabled' : 'disabled'}`);
}

function startCountdown(timeoutMs) {
    const startTime = Date.now();
    
    const countdownInterval = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const remaining = Math.max(0, timeoutMs - elapsed);
        
        if (remaining <= 0 || !gameState.gameActive) {
            clearInterval(countdownInterval);
            if (gameState.gameActive) {
                showMessage('⏰ Time up!');
                gameState.gameActive = false;
                setInputsEnabled(false);
            }
        }
    }, 100);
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
            } catch (e) {
                // Ignore cleanup errors
            }
        }, duration);
        
    } catch (error) {
        console.error('Audio error:', error);
    }
}

// Reprise du contexte audio au premier clic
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
    if (!Array.isArray(colors)) {
        console.error('❌ Invalid sequence:', colors);
        return;
    }
    
    for (const color of colors) {
        const quarter = document.querySelector(`[data-color="${color}"]`);
        if (quarter) {
            quarter.classList.add("active");
            playColorTone(color);
            await new Promise(resolve => setTimeout(resolve, 600));
            quarter.classList.remove("active");
            await new Promise(resolve => setTimeout(resolve, 200));
        } else {
            console.warn(`⚠️ Color element not found: ${color}`);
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

function setPlayerName(playerName) {
    const element = document.getElementById('welcomePlayer');
    if (element) {
        element.textContent = playerName;
        console.log('Player name set to:', playerName);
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
    if (element) {
        element.textContent = score;
    }
}

function updateTime(timeMs) {
    const element = document.getElementById('gameTime');
    if (element) {
        element.textContent = timeMs + 'ms';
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

// Styles CSS pour les animations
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

// Fonctions de test (pour debug)
window.testGame = {
    playSequence: (colors) => playColorSequence(colors || ['green', 'red', 'yellow', 'blue']),
    showGameInfo: showGameInfo,
    hideGameInfo: hideGameInfo,
    updateScore: (score) => updateScore(score || 42),
    updateTime: (time) => updateTime(time || 1250),
    setPlayerName: (name) => setPlayerName(name || 'Test Player'),
    resetGame: resetGameState,
    toggleReady: toggleReadyState,
    gameState: gameState
};

console.log('🎮 Controller.js with ES6 modules loaded successfully.');