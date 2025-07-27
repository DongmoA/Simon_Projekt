// Get controller id from query parameter 'id'
const controllerIdElement = document.getElementById('controllerId');
const params = new URLSearchParams(window.location.search);
let controllerId = params.get('id');

// Generate controller id and append to URL if not given
if (!controllerId) {
    controllerId = 'web-' + Math.random().toString(36).substring(2, 8);
    params.set('id', controllerId);
    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
}
controllerIdElement.innerText = controllerId;

// Connect to Mosquitto server, subscribe and receive messages on topic 'simon/game/#'
// https://github.com/mqttjs/MQTT.js
const client = mqtt.connect('ws://localhost:9001', {
    username: 'your_mqtt_username',
    password: 'your_mqtt_password'
});

client.on('connect', () => {
    console.log('✅ Connected to MQTT broker');
    client.subscribe('simon/game/#', err => {
        if (err) console.error('❌ Subscribe Fehler:', err);
    });
});
/*
client.on('message', (topic, message) => {
    const msg = message.toString();
    console.log(`📥 Message received [${topic}]:`, msg);
});*/

client.on('message', (topic, message) => {
    console.log(`Received message on ${topic}: ${message.toString()}`);
    if (topic === 'simon/game/sequence') {
        const sequence = JSON.parse(message.toString());
        console.log('New sequence:', sequence);
        playColorSequence(sequence);
    }
});

function publishMessage(message) {
    client.publish(`simon/game/start`, message);
}

function updateLCD(textLine1, textLine2, textLine3) {
    document.querySelectorAll('.lcd-line')[0].textContent = textLine1;
    document.querySelectorAll('.lcd-line')[1].textContent = textLine2;
    document.querySelectorAll('.lcd-line')[2].textContent = textLine3;
}

updateLCD('Welcome', 'to', 'Simon');

// Add click event listener to color buttons.
document.querySelectorAll('.color-button').forEach(button => {
    button.addEventListener('click', () => {
        const color = button.getAttribute('data-color');
        publishMessage(`ID:${controllerId} ${color} pressed!`);

        // audio feedback
        const tone = parseInt(button.getAttribute('data-tone'), 10);
        playTone(tone);

        // visual feedback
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
        document.querySelector(`.color-button[data-color = "${color}"]`)?.click();
    }
});

function playTone(frequency, duration = 300) {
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

async function playColorSequence(colors) {
    for (const color of colors) {
        const button = document.querySelector(`.color-button[data-color = "${color}"]`);
        if (button) {
            button.classList.add("active");
            const tone = parseInt(button.getAttribute("data-tone"), 10);
            playTone(tone);
            await new Promise(resolve => setTimeout(resolve, 400));
            button.classList.remove("active");
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }
}


fetch("http://localhost:8080/send-sequence", {
  method: "POST"
}).then(res => res.text()).then(console.log);

publishMessage(`un autre test pour verification `) ;
