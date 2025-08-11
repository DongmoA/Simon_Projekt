// ========== SIMON GAME - MULTIPLAYER FRONTEND ==========

// Get controller id from query parameter 'id'
const controllerIdElement = document.getElementById('controllerId');
const params = new URLSearchParams(window.location.search);
let controllerId = params.get('id');

// Configuration MQTT (with fallbacks)
let mqttMessagePrefix = window.__ENV__?.MQTT_MESSAGE_PREFIX || 'group-03/'; // Your group prefix
const mqttBrokerUrl = window.__ENV__?.MQTT_BROKER_URL || 'iti-mqtt.mni.thm.de';
const mqttBrokerPort =  9001; // WebSocket port
const mqttUsername = window.__ENV__?.MQTT_USERNAME || 'group-03-username';
const mqttPassword = window.__ENV__?.MQTT_PASSWORD || 'group-03-password';

// Generate controller id and append to URL if not given
if (!controllerId) {
    controllerId = 'player_' + Math.random().toString(36).substring(2, 8);
    params.set('id', controllerId);
    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
}
controllerIdElement.innerText = controllerId;

// ========== GAME STATE ==========
const gameState = {
    currentGameId: null,
    currentRound: 0,
    gameStatus: 'WAITING', // WAITING, PLAYING, FINISHED
    currentSequence: [],
    playerPosition: 0, // Current position in sequence during input
    isInputPhase: false,
    inputStartTime: null,
    playerName: controllerId, // Default name
    score: 0
};

// ========== MQTT CONNECTION ==========
console.log(`🔌 Connecting to MQTT: ws://${mqttBrokerUrl}:${mqttBrokerPort}`);
const client = mqtt.connect(`ws://${mqttBrokerUrl}:${mqttBrokerPort}`, {
    username: mqttUsername,
    password: mqttPassword,
    clientId: `simon-web-${controllerId}-${Date.now()}`,
    keepalive: 30,
    clean: false
});

client.on('connect', () => {
    console.log('✅ Connected to MQTT broker');
    updateLCD('Connected', 'to Simon', 'Multiplayer');
    
    // Subscribe to relevant topics
    subscribeToTopics();
    
    // Publish player connection
    publishPlayerConnection('connected');
});

client.on('error', (error) => {
    console.error('❌ MQTT Connection Error:', error);
    updateLCD('MQTT Error', 'Check VPN', 'Connection');
});

client.on('close', () => {
    console.log('⚠️ MQTT Connection Closed');
    updateLCD('Disconnected', 'Reconnecting...', '');
});

// ========== MQTT SUBSCRIPTIONS ==========
function subscribeToTopics() {
    // Global game topics
    client.subscribe(`${mqttMessagePrefix}game/status`);
    client.subscribe(`${mqttMessagePrefix}game/sequence`);
    client.subscribe(`${mqttMessagePrefix}game/timer`);
    client.subscribe(`${mqttMessagePrefix}game/results/+`);
    client.subscribe(`${mqttMessagePrefix}game/players/list`);
    
    // Personal player topics
    client.subscribe(`${mqttMessagePrefix}player/${controllerId}/feedback`);
    client.subscribe(`${mqttMessagePrefix}player/${controllerId}/status`);
    
    // Connection status
    client.subscribe(`${mqttMessagePrefix}connection/status`);
    
    console.log('📥 Subscribed to all game topics');
}

// ========== MQTT MESSAGE HANDLING ==========
client.on('message', (topic, message) => {
    const msg = message.toString();
    console.log(`📥 Message received [${topic}]:`, msg);
    
    try {
        const data = JSON.parse(msg);
        handleMqttMessage(topic, data);
    } catch (e) {
        console.warn('⚠️ Non-JSON message received:', msg);
    }
});

function handleMqttMessage(topic, data) {
    const topicWithoutPrefix = topic.replace(mqttMessagePrefix, '');
    
    switch (true) {
        case topicWithoutPrefix === 'game/status':
            handleGameStatus(data);
            break;
            
        case topicWithoutPrefix === 'game/sequence':
            handleGameSequence(data);
            break;
            
        case topicWithoutPrefix === 'game/timer':
            handleGameTimer(data);
            break;
            
        case topicWithoutPrefix.startsWith('game/results/'):
            handleGameResults(data);
            break;
            
        case topicWithoutPrefix === 'game/players/list':
            handlePlayersList(data);
            break;
            
        case topicWithoutPrefix === `player/${controllerId}/feedback`:
            handlePlayerFeedback(data);
            break;
            
        case topicWithoutPrefix === `player/${controllerId}/status`:
            handlePlayerStatus(data);
            break;
            
        default:
            console.log('🤷 Unhandled topic:', topicWithoutPrefix);
    }
}

// ========== GAME MESSAGE HANDLERS ==========

function handleGameStatus(data) {
    gameState.currentGameId = data.gameId;
    gameState.gameStatus = data.state;
    gameState.currentRound = data.currentRound;
    
    console.log(`🎮 Game Status: ${data.state} - Round ${data.currentRound}`);
    
    switch (data.state) {
        case 'WAITING':
            updateLCD('Waiting for', 'Players...', `${data.activePlayers}/${data.totalPlayers}`);
            enableStartButton();
            break;
            
        case 'PLAYING':
            updateLCD('Game Started!', `Round ${data.currentRound}`, `${data.activePlayers} players`);
            disableStartButton();
            break;
            
        case 'FINISHED':
            updateLCD('Game Over!', 'Final Results', 'Check below');
            enableStartButton();
            break;
    }
}

function handleGameSequence(data) {
    if (data.gameId !== gameState.currentGameId) return;
    
    // Check if this player is still active in the game
    if (data.activePlayers && !data.activePlayers.includes(controllerId)) {
        console.log(`❌ Player ${controllerId} not in active players list - ignoring sequence`);
        updateLCD('You are eliminated', 'No more sequences', 'Game Over');
        return;
    }
    
    gameState.currentSequence = data.sequence;
    gameState.currentRound = data.round;
    gameState.playerPosition = 0;
    gameState.isInputPhase = false;
    
    console.log(`🔄 New sequence for round ${data.round}:`, data.sequence);
    updateLCD(`Round ${data.round}`, 'Watch sequence', `${data.sequence.length} colors`);
    
    // Play the sequence
    setTimeout(() => {
        playColorSequence(data.sequence, data.displaySpeed || 1000);
    }, 1000);
}

function handleGameTimer(data) {
    const seconds = data.seconds;
    const timerType = data.type;
    
    // Check if this player is still active in the game
    if (gameState.gameStatus === 'FINISHED' || gameState.isInputPhase === false) {
        console.log(`❌ Player ${controllerId} not active - ignoring timer`);
        return;
    }
    
    switch (timerType) {
        case 'memorization':
            updateLCD(`Round ${gameState.currentRound}`, `Memorize: ${seconds}s`, 'Watch carefully!');
            break;
            
        case 'input':
            gameState.isInputPhase = true;
            gameState.inputStartTime = Date.now();
            updateLCD(`Round ${gameState.currentRound}`, `Input: ${seconds}s`, 'Click sequence!');
            break;
            
        case 'countdown':
            updateLCD('Game Starting', `${seconds}s`, 'Get ready!');
            break;
    }
}

function handleGameResults(data) {
    if (data.round) {
        // Round results
        const eliminated = data.eliminated || [];
        const remaining = data.remaining || [];
        const winner = data.roundWinner;
        
        let message = `Round ${data.round} Done`;
        let line2 = `Remaining: ${remaining.length}`;
        let line3 = winner ? `Winner: ${winner}` : 'Next round...';
        
        if (eliminated.includes(controllerId)) {
            line2 = 'You are';
            line3 = 'ELIMINATED!';
            gameState.isInputPhase = false;
            gameState.gameStatus = 'FINISHED'; // Mark game as finished for this player
            console.log(`💀 Player ${controllerId} eliminated - game over`);
        }
        
        updateLCD(message, line2, line3);
    } else {
        // Final results
        updateLCD('GAME OVER!', `Winner: ${data.winner}`, `${data.totalRounds} rounds`);
        gameState.gameStatus = 'FINISHED';
        gameState.isInputPhase = false;
        console.log('🏁 Game completely finished');
    }
}

function handlePlayersList(data) {
    const players = data.players || [];
    console.log(`👥 Players in game: ${players.length}`);
    
    // Update player count display
    updatePlayerCount(players.length);
}

function handlePlayerFeedback(data) {
    const type = data.type;
    const message = data.message;
    
    console.log(`💬 Feedback: ${type} - ${message}`);
    
    switch (type) {
        case 'correct':
            showFeedback('✅ Correct!', 'green');
            gameState.playerPosition++;
            
            // Check if sequence completed
            if (gameState.playerPosition >= gameState.currentSequence.length) {
                updateLCD(`Round ${gameState.currentRound}`, 'Sequence', 'Complete! ✅');
                gameState.isInputPhase = false;
            }
            break;
            
        case 'incorrect':
            showFeedback('❌ Wrong!', 'red');
            gameState.isInputPhase = false;
            break;
            
        case 'eliminated':
            showFeedback('💀 Eliminated!', 'red');
            updateLCD('ELIMINATED!', message, 'Game Over');
            gameState.isInputPhase = false;
            gameState.gameStatus = 'FINISHED'; // Mark game as finished
            console.log(`💀 Player ${controllerId} eliminated via feedback`);
            break;
            
        case 'timeout':
            showFeedback('⏰ Time\'s up!', 'orange');
            gameState.isInputPhase = false;
            break;
            
        case 'sequence_complete':
            showFeedback('🎉 Round Won!', 'gold');
            break;
    }
}

function handlePlayerStatus(data) {
    console.log(`👤 Status update: ${data.status}`);
}

// ========== MQTT PUBLISHING ==========

function publishPlayerInput(color) {
    if (!gameState.isInputPhase) {
        console.log('⚠️ Not in input phase, ignoring click');
        return;
    }
    
    // Check if player is eliminated or game is finished
    if (gameState.gameStatus === 'FINISHED') {
        console.log('❌ Game is finished - cannot send input');
        updateLCD('Game Over', 'No more inputs', '');
        return;
    }
    
    const responseTime = Date.now() - gameState.inputStartTime;
    
    const inputData = {
        playerId: controllerId,
        gameId: gameState.currentGameId,
        round: gameState.currentRound,
        position: gameState.playerPosition,
        color: color,
        responseTime: responseTime,
        timestamp: new Date().toISOString()
    };
    
    client.publish(`${mqttMessagePrefix}player/${controllerId}/input`, JSON.stringify(inputData));
    console.log(`🎯 Published input: ${color} at position ${gameState.playerPosition}`);
}

function publishGameStart() {
    const startData = {
        action: 'start',
        requestedBy: controllerId,
        timestamp: new Date().toISOString()
    };
    
    client.publish(`${mqttMessagePrefix}control/game/start`, JSON.stringify(startData));
    console.log('▶️ Published game start');
}

function publishPlayerConnection(status) {
    const connectionData = {
        playerId: controllerId,
        status: status, // 'connected' or 'disconnected'
        username: gameState.playerName,
        timestamp: new Date().toISOString()
    };
    
    client.publish(`${mqttMessagePrefix}player/${controllerId}/status`, JSON.stringify(connectionData));
    console.log(`🔗 Published connection status: ${status}`);
}

// ========== UI FUNCTIONS ==========

function updateLCD(textLine1, textLine2 = '', textLine3 = '') {
    const lines = document.querySelectorAll('.lcd-line');
    if (lines[0]) lines[0].textContent = textLine1;
    if (lines[1]) lines[1].textContent = textLine2;
    if (lines[2]) lines[2].textContent = textLine3;
}

function showFeedback(message, color) {
    // Create feedback element
    const feedback = document.createElement('div');
    feedback.textContent = message;
    feedback.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 10px 20px;
        background: ${color};
        color: white;
        border-radius: 5px;
        font-weight: bold;
        z-index: 1000;
        animation: slideInOut 2s ease-in-out;
    `;
    
    document.body.appendChild(feedback);
    setTimeout(() => feedback.remove(), 2000);
}

function updatePlayerCount(count) {
    const countElement = document.getElementById('playerCount');
    if (countElement) {
        countElement.textContent = `Players: ${count}`;
    }
}

function enableStartButton() {
    const startBtn = document.getElementById('startGameBtn');
    if (startBtn) {
        startBtn.disabled = false;
        startBtn.textContent = 'Start Game';
    }
}

function disableStartButton() {
    const startBtn = document.getElementById('startGameBtn');
    if (startBtn) {
        startBtn.disabled = true;
        startBtn.textContent = 'Game Running...';
    }
}

// ========== COLOR BUTTON HANDLING ==========

// Add click event listener to color buttons
document.querySelectorAll('.color-button').forEach(button => {
    button.addEventListener('click', () => {
        const color = button.getAttribute('data-color');
        
        // Publish to MQTT
        publishPlayerInput(color);

        // Audio feedback
        const tone = parseInt(button.getAttribute('data-tone'), 10);
        playTone(tone);

        // Visual feedback
        button.classList.add('active');
        button.addEventListener('animationend', () => {
            button.classList.remove('active');
        }, {once: true});
    });
});

// Add keymapping support for simon buttons
const keyMap = {
    q: "green",
    w: "red", 
    a: "yellow",
    s: "blue"
};

document.addEventListener("keydown", (event) => {
    const color = keyMap[event.key.toLowerCase()];
    if (color) {
        document.querySelector(`.color-button[data-color="${color}"]`)?.click();
    }
});

// ========== AUDIO & VISUAL FUNCTIONS ==========

function playTone(frequency, duration = 300) {
    try {
        const context = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = context.createOscillator();
        const gainNode = context.createGain();

        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        oscillator.connect(gainNode);
        gainNode.connect(context.destination);

        oscillator.start();
        setTimeout(() => {
            oscillator.stop();
            context.close();
        }, duration);
    } catch (e) {
        console.warn('Audio not available:', e);
    }
}

async function playColorSequence(colors, speed = 1000) {
    console.log('🎵 Playing sequence:', colors);
    
    for (const color of colors) {
        const button = document.querySelector(`.color-button[data-color="${color}"]`);
        if (button) {
            button.classList.add("active");
            const tone = parseInt(button.getAttribute("data-tone"), 10);
            playTone(tone);
            await new Promise(resolve => setTimeout(resolve, speed * 0.6));
            button.classList.remove("active");
            await new Promise(resolve => setTimeout(resolve, speed * 0.4));
        }
    }
    
    console.log('🎵 Sequence playback finished');
}

// ========== START GAME BUTTON ==========

// Create start game button
const startGameBtn = document.createElement("button");
startGameBtn.textContent = "Start Game";
startGameBtn.id = 'startGameBtn';
startGameBtn.style.cssText = `
    position: fixed;
    top: 20px;
    left: 20px;
    padding: 10px 20px;
    background: #4CAF50;
    color: white;
    border: none;
    border-radius: 5px;
    font-size: 16px;
    cursor: pointer;
    z-index: 1000;
`;

startGameBtn.addEventListener('click', () => {
    if (gameState.gameStatus === 'WAITING') {
        publishGameStart();
    }
});

document.body.appendChild(startGameBtn);

// ========== PLAYER COUNT DISPLAY ==========

const playerCountDiv = document.createElement("div");
playerCountDiv.id = 'playerCount';
playerCountDiv.textContent = 'Players: 0';
playerCountDiv.style.cssText = `
    position: fixed;
    top: 70px;
    left: 20px;
    padding: 5px 10px;
    background: #333;
    color: white;
    border-radius: 3px;
    font-size: 14px;
    z-index: 1000;
`;

document.body.appendChild(playerCountDiv);

// ========== DISCONNECT HANDLING ==========

// Publish disconnect on page unload
window.addEventListener('beforeunload', () => {
    publishPlayerConnection('disconnected');
});

// ========== INITIALIZATION ==========

updateLCD('Simon Game', 'Connecting...', 'Please wait');

console.log('🎮 Simon Multiplayer Game Initialized');
console.log('🆔 Controller ID:', controllerId);
console.log('🔗 MQTT Prefix:', mqttMessagePrefix);

// Add CSS for feedback animation
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInOut {
        0% { transform: translateX(100%); opacity: 0; }
        15% { transform: translateX(0); opacity: 1; }
        85% { transform: translateX(0); opacity: 1; }
        100% { transform: translateX(100%); opacity: 0; }
    }
`;
document.head.appendChild(style);