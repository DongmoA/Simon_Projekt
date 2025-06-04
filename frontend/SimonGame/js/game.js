document.addEventListener("DOMContentLoaded", () => {
  // Afficher le nom d'utilisateur
  const username = localStorage.getItem("simonUsername") || "Player";
  document.getElementById("usernameDisplay").textContent = username;

  const colorButtons = document.querySelectorAll(".color-btn");
  const startBtn = document.getElementById("start-btn");
  const resetBtn = document.getElementById("reset-btn");
  const logoutBtn = document.getElementById("logout-btn");

  const scoreDisplay = document.getElementById("score");
  const timerDisplay = document.getElementById("timer");
  const statusDisplay = document.getElementById("status");
  const highscoreDisplay = document.getElementById("highscore");

  let sequence = [];
  let userSequence = [];
  let score = 0;
  let isGameRunning = false;
  let timer = 0;
  let timerInterval = null;

  const sounds = {
    red: new Audio("https://s3.amazonaws.com/freecodecamp/simonSound1.mp3"),
    yellow: new Audio("https://s3.amazonaws.com/freecodecamp/simonSound2.mp3"),
    green: new Audio("https://s3.amazonaws.com/freecodecamp/simonSound3.mp3"),
    blue: new Audio("https://s3.amazonaws.com/freecodecamp/simonSound4.mp3"),
  };

  function playSound(color) {
    sounds[color].currentTime = 0;
    sounds[color].play();
  }

  function flashColor(color) {
    const btn = document.querySelector(`.color-btn[data-color="${color}"]`);
    btn.classList.add("active");
    playSound(color);
    setTimeout(() => {
      btn.classList.remove("active");
    }, 300);
  }

  function updateTimerDisplay() {
    timerDisplay.textContent = `${(timer / 100).toFixed(2)}s`;
  }

  function startTimer() {
    timer = 0;
    updateTimerDisplay();
    timerInterval = setInterval(() => {
      timer++;
      updateTimerDisplay();
    }, 10);
  }

  function stopTimer() {
    clearInterval(timerInterval);
  }

  function nextRound() {
    const colors = ["red", "yellow", "green", "blue"];
    const nextColor = colors[Math.floor(Math.random() * colors.length)];
    sequence.push(nextColor);
    userSequence = [];
    showSequence();
  }

  function showSequence() {
    let i = 0;
    const interval = setInterval(() => {
      flashColor(sequence[i]);
      i++;
      if (i >= sequence.length) clearInterval(interval);
    }, 600);
  }

  function handleUserClick(color) {
    if (!isGameRunning) return;

    playSound(color);
    userSequence.push(color);

    const index = userSequence.length - 1;
    if (userSequence[index] !== sequence[index]) {
      gameOver();
      return;
    }

    if (userSequence.length === sequence.length) {
      score++;
      scoreDisplay.textContent = score;
      setTimeout(() => nextRound(), 1000);
    }
  }

  function gameOver() {
    isGameRunning = false;
    stopTimer();
    statusDisplay.textContent = `❌ Game Over! Your score: ${score}`;
  }

  function resetGame() {
    stopTimer();
    isGameRunning = false;
    sequence = [];
    userSequence = [];
    score = 0;
    timer = 0;
    scoreDisplay.textContent = "0";
    timerDisplay.textContent = "00.00s";
    statusDisplay.textContent = 'Press "Start Game" to play';
  }

  // Event listeners
  colorButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      const color = btn.dataset.color;
      handleUserClick(color);
    });
  });

  startBtn.addEventListener("click", () => {
    if (isGameRunning) return;
    resetGame();
    isGameRunning = true;
    startTimer();
    statusDisplay.textContent = "Game in progress...";
    nextRound();
  });

  resetBtn.addEventListener("click", () => {
    resetGame();
  });

  logoutBtn.addEventListener("click", () => {
    localStorage.removeItem("simonUsername");
    localStorage.removeItem("simonHighscore");
    window.location.href = "/frontend/SimonGame/html/login.html";
  });
});
