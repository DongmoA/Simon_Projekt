const params = new URLSearchParams(window.location.search);
let controllerId = params.get('id');
if (!controllerId) {
    controllerId = 'web-' + Math.random().toString(36).substring(2, 8);
    params.set('id', controllerId);
    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
}

const usernameDisplay = document.getElementById('usernameDisplay');
usernameDisplay.innerText = controllerId;

const startBtn = document.getElementById('start-btn');
const resetBtn = document.getElementById('reset-btn');
const statusEl = document.getElementById('status');
const scoreEl = document.getElementById('score');
const timerEl = document.getElementById('timer');
const highscoreEl = document.getElementById('highscore');
const colorButtons = document.querySelectorAll('.color-btn');

let playerCurrentIndex = 0;
let gameSequence = [];
let score = 0;
let highscore = 0;
let timerInterval = null;
let startTime = null;
let isGameRunning = false;

const colorMap = ["red", "blue", "yellow", "green"];
const tones = {
        red: 261, yellow: 329, green: 392, blue: 523
    };

// MQTT client
const client = mqtt.connect('ws://localhost:9001', {
    username: 'your_mqtt_username',
    password: 'your_mqtt_password',
    reconnectPeriod: 0,
    connectTimeout: 4000
});

client.on('connect', () => {
    console.log('✅ MQTT connecté');

    client.subscribe("simon/game/sendSequence", err => {
        if (err) console.error('❌ Erreur abonnement sendSequence:', err);
        else console.log('📥 Abonné à simon/game/sendSequence');
    });

    client.subscribe("simon/game/sendStatus", err => {
        if (err) console.error('❌ Erreur abonnement sendStatus:', err);
        else console.log('📥 Abonné à simon/game/sendStatus');
    });
});

client.on('error', err => {
    console.error('❌ Erreur MQTT :', err.message);
    updateStatus("Erreur MQTT : " + err.message);
});

client.on('close', () => {
    console.warn('🔌 Connexion MQTT fermée');
    updateStatus("Connexion au serveur perdue.");
});

client.on('offline', () => {
    console.warn('📴 MQTT hors-ligne');
});

client.on('reconnect', () => {
    console.log('🔁 Tentative de reconnexion...');
});

client.on('message', (topic, message) => {
    let payload;
    try {
        payload = JSON.parse(message.toString());
    } catch (e) {
        console.error("❌ Message MQTT invalide :", message.toString());
        return;
    }

    if (topic === "simon/game/sendSequence") {
        const indexSequence = payload.sequence;
        const colorSequence = indexSequence.map(index => colorMap[index]);

        console.log("✅ Séquence reçue :", colorSequence);

        gameSequence = colorSequence;
        playerCurrentIndex = 0;
        isGameRunning = true;

        updateStatus("Séquence reçue. À toi de jouer !");
        startTimer();
        playSequence(colorSequence);
    }

    if (topic === "simon/game/sendStatus") {
        updateStatus(payload.status);
        if ( payload.status === "❌ Incorrect Sequence") {
            alert("❌ impossible to continue the game . Please Click Reset Game and then Start Game") ;
            updateStatus("❌ impossible to continue the game . Please Click Reset Game and then Start Game");
            isGameRunning = false;
        }
    }
});

function sendAction(color) {
    const payload = JSON.stringify({
        color: color,
        index: playerCurrentIndex
    });
    client.publish('simon/game/ReciveSequence', payload);
}

function updateScore() {
    scoreEl.innerText = score;
    if (score > highscore) {
        highscore = score;
        highscoreEl.innerText = highscore;
    }
}

function startTimer() {
    startTime = Date.now();
    timerInterval = setInterval(() => {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
        timerEl.innerText = `${elapsed}s`;
    }, 100);
}

function resetTimer() {
    console.log("resetTimer called") ;
    clearInterval(timerInterval);
    timerEl.innerText = '00.00s';
}

function updateStatus(text) {
    statusEl.innerText = text;
}

function playToneForColor(frequency, duration = 300) {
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
}


async function playSequence(sequence) {
    await new Promise(r => setTimeout(r, 900));
    
    for (const color of sequence) {
        const btn = document.querySelector(`.color-btn.${color}`);
        if (btn ) {
        btn.classList.add('active');
        const freq = tones[color] || 440 ;
        playToneForColor(freq);
        await new Promise(r => setTimeout(r, 400));
        btn.classList.remove('active');
        await new Promise(r => setTimeout(r, 100));
        }
    }
}

/*
function playToneForColor(color) {
    const tones = {
        red: 261, yellow: 329, green: 392, blue: 523
    };
    const freq = tones[color] || 440;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
        osc.stop();
        ctx.close();
    }, 300);
}*/

// ✅ Effet visuel amélioré (boutons restent allumés brièvement)
colorButtons.forEach(button => {
    button.addEventListener('click', () => {
        if (!isGameRunning) {
            alert ( "game is not running") ;
            return;
        } 

        const color = button.getAttribute('data-color');
        sendAction(color);
        playerCurrentIndex++;
        const freq = tones[color] || 440 ;
        playToneForColor(freq);

        button.classList.add('active');
        setTimeout(() => {
            button.classList.remove('active');
        }, 300); // Garde la brillance 300ms
    });
});

// START
startBtn.addEventListener('click', () => {
   // isGameRunning = true ;
    if (client.connected) {
        client.publish('simon/game/startGame', JSON.stringify({ start: true }));
        updateStatus("Démarrage de la partie...");
    } else {
        updateStatus("MQTT non connecté.");
    }
});

// RESET
resetBtn.addEventListener('click', () => {
    resetTimer();
    isGameRunning = false;
    playerCurrentIndex = 0;
    gameSequence = [];
    score = 0;
    client.publish('simon/game/resetGame', JSON.stringify({ reset: true }));
    updateScore();
    //resetTimer();
    updateStatus("Jeu réinitialisé. Clique sur Start.");
});
