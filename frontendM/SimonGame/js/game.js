// /frontend/SimonGame/js/game.js

(() => {
  const brokerUrl = 'ws://localhost:9001/mqtt'; // Adresse WebSocket MQTT (à adapter selon ta config)
  const clientId = 'simon-frontend-' + Math.random().toString(16).substr(2, 8);

  const options = {
    clientId,
    keepalive: 60,
    reconnectPeriod: 1000,
  };

  const mqttClient = mqtt.connect(brokerUrl, options);

  // UI Elements
  const startBtn = document.getElementById('start-btn');
  const resetBtn = document.getElementById('reset-btn');
  const logoutBtn = document.getElementById('logout-btn');
  const statusEl = document.getElementById('status');
  const scoreEl = document.getElementById('score');
  const highscoreEl = document.getElementById('highscore');
  const timerEl = document.getElementById('timer');
  const simonBoard = document.getElementById('simon-board');
  const colorButtons = simonBoard.querySelectorAll('.color-btn');

  let sequence = [];
  let playerIndex = 0;
  let score = 0;
  let highscore = 0;
  let timerInterval = null;
  let startTime = null;

  // Mapping colors to integers (must match backend)
  const colorToInt = {
    red: 0,
    yellow: 1,
    green: 2,
    blue: 3
  };

  // Flash effect for buttons
  function flashButton(color) {
    const btn = simonBoard.querySelector(`.color-btn[data-color="${color}"]`);
    if (!btn) return;
    btn.classList.add('active');
    setTimeout(() => btn.classList.remove('active'), 500);
  }

  // Update timer display
  function startTimer() {
    startTime = Date.now();
    timerInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      timerEl.textContent = (elapsed / 1000).toFixed(2) + 's';
    }, 100);
  }

  function stopTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  // Reset game state
  function resetGame() {
    sequence = [];
    playerIndex = 0;
    score = 0;
    scoreEl.textContent = '0';
    timerEl.textContent = '00.00s';
    statusEl.textContent = 'Game reset. Press "Start Game" to play';
    stopTimer();
  }

  // Handle sequence received from backend
  function handleSequence(seq) {
    sequence = seq;
    playerIndex = 0;
    score = seq.length;
    scoreEl.textContent = score;
    if (score > highscore) {
      highscore = score;
      highscoreEl.textContent = highscore;
    }

    statusEl.textContent = 'Watch the sequence';

    // Flash sequence colors one by one
    let i = 0;
    const interval = setInterval(() => {
      if (i >= sequence.length) {
        clearInterval(interval);
        statusEl.textContent = 'Your turn! Click the colors in order.';
        startTimer();
        return;
      }
      // Find color by int
      const color = Object.keys(colorToInt).find(key => colorToInt[key] === sequence[i]);
      if (color) flashButton(color);
      i++;
    }, 800);
  }

  // Handle status messages from backend
  function handleStatus(message) {
    statusEl.textContent = message;
    if (message.includes('completed')) {
      stopTimer();
    }
    if (message.includes('Incorrect')) {
      stopTimer();
      resetGame();
    }
  }

  // Send player click to backend
  function sendPlayerClick(color, index) {
    if (!mqttClient.connected) {
      alert('MQTT client not connected');
      return;
    }
    const payload = {
      color,
      index
    };
    mqttClient.publish('simon/game/ReciveSequence', JSON.stringify(payload));
  }

  // Setup MQTT events
  mqttClient.on('connect', () => {
    console.log('✅ Connected to MQTT broker');

    mqttClient.subscribe('simon/game/sendSequence', (err) => {
      if (err) console.error('Failed to subscribe to sendSequence');
    });

    mqttClient.subscribe('simon/game/sendStatus', (err) => {
      if (err) console.error('Failed to subscribe to sendStatus');
    });
  });

  mqttClient.on('message', (topic, message) => {
    try {
      const msgStr = message.toString();
      if (topic === 'simon/game/sendSequence') {
        const obj = JSON.parse(msgStr);
        if (Array.isArray(obj.sequence)) {
          handleSequence(obj.sequence);
        }
      } else if (topic === 'simon/game/sendStatus') {
        const obj = JSON.parse(msgStr);
        if (obj.status) {
          handleStatus(obj.status);
        }
      }
    } catch (err) {
      console.error('Error processing MQTT message:', err);
    }
  });

  mqttClient.on('error', (err) => {
    console.error('MQTT client error:', err);
  });

  // Button handlers
  startBtn.addEventListener('click', () => {
    if (!mqttClient.connected) {
      alert('MQTT client not connected');
      return;
    }
    mqttClient.publish('simon/game/startGame', 'start');
    statusEl.textContent = 'Starting game...';
    resetGame();
  });

  resetBtn.addEventListener('click', () => {
    resetGame();
  });

  logoutBtn.addEventListener('click', () => {
    // Simple logout - redirect to login page or clear session
    window.location.href = '/login';
  });

  // Handle player clicks on colors
  colorButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      if (playerIndex >= sequence.length) {
        statusEl.textContent = 'Press "Start Game" to begin';
        return;
      }

      const color = btn.dataset.color;
      const expectedInt = sequence[playerIndex];
      const clickedInt = colorToInt[color];

      flashButton(color);

      sendPlayerClick(color, playerIndex);

      // Optimistically increment player index; backend will verify correctness
      playerIndex++;
    });
  });

  // Initial reset
  resetGame();

})();
