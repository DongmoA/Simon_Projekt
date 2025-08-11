document.addEventListener('DOMContentLoaded', function() {
    initializeController();
    initializeParticles();
    setupEventListeners();
    
    setTimeout(() => {
        document.body.classList.add('loaded');
    }, 100);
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
    const controllerId = generateRandomId();
    document.getElementById('controllerId').textContent = controllerId;
    
    console.log('Controller initialized with ID:', controllerId);
}

function initializeParticles() {
    const container = document.getElementById('particlesContainer');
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


// Initialise MQTT avec le controllerId
const mqtt = new Mqtt();
mqtt.init(controllerId);

function setupEventListeners() {
    const quarters = document.querySelectorAll('.controller-quarter');
    const readyButton = document.getElementById('readyButton');
    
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
            console.log('Quarter pressed:', color);
            
            triggerColorFlash(color);
            playColorTone(color);
        });
    });
    
    readyButton.addEventListener('click', function() {
        console.log('Ready button clicked');
        toggleReadyState();
    });
}

// AudioContext global et gestion du son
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
            oscillator.stop();
            oscillator.disconnect();
            gainNode.disconnect();
        }, duration);
        console.log('Playing tone:', frequency + 'Hz');
    } catch (error) {
        console.error('Audio error:', error);
    }
}

// Reprise du contexte audio au premier clic utilisateur
window.addEventListener('click', () => {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
        ctx.resume();
    }
}, { once: true });

function playColorTone(color) {
    const quarter = document.querySelector(`[data-color="${color}"]`);
    if (quarter) {
        const frequency = parseInt(quarter.getAttribute('data-tone'), 10);
        if (frequency) {
            playTone(frequency);
        }
    }
}

async function playColorSequence(colors) {
    for (const color of colors) {
        const quarter = document.querySelector(`[data-color="${color}"]`);
        if (quarter) {
            quarter.classList.add("active");
            playColorTone(color);
            await new Promise(resolve => setTimeout(resolve, 400));
            quarter.classList.remove("active");
            await new Promise(resolve => setTimeout(resolve, 100));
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

function toggleReadyState() {
    const button = document.getElementById('readyButton');
    
    if (button.classList.contains('ready-state')) {
        button.classList.remove('ready-state');
        button.textContent = 'Ready';
        showMessage('Not ready');
    } else {
        button.classList.add('ready-state');
        button.textContent = 'Waiting...';
        showMessage('Ready! Waiting for game to start...');
        // (Test sequence retirée, retour au comportement normal)
    }
}

function setPlayerName(playerName) {
    document.getElementById('welcomePlayer').textContent = playerName;
    console.log('Player name set to:', playerName);
}

function showGameInfo() {
    document.getElementById('gameInfo').style.display = 'flex';
    document.getElementById('welcomeMessage').style.display = 'none';
}

function hideGameInfo() {
    document.getElementById('gameInfo').style.display = 'none';
    document.getElementById('welcomeMessage').style.display = 'block';
}

function updateScore(score) {
    document.getElementById('gameScore').textContent = score;
}

function updateTime(timeMs) {
    document.getElementById('gameTime').textContent = timeMs + 'ms';
}

function showMessage(message) {
    const messageDiv = document.createElement('div');
    messageDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: linear-gradient(135deg, #33ff33, #00cc00);
        color: white;
        padding: 15px 20px;
        border-radius: 8px;
        font-family: var(--font-tech);
        font-size: 12px;
        z-index: 1000;
        animation: slideIn 0.3s ease-out;
        box-shadow: 0 0 20px rgba(51, 255, 51, 0.5);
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
    }, 2000);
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
