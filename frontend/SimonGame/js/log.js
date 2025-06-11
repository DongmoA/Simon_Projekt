const form = document.getElementById('loginForm');
const tableBody = document.querySelector('#lobbyTable tbody');
let playerCount = 0;

form.addEventListener('submit', function (e) {
  e.preventDefault();

  if (playerCount >= 10) {
    alert("Lobby is full!");
    return;
  }

  const username = form.username.value;
  const controllerId = "webcontroller";
  const playerStatus = "Not Ready";
  const gameRound = 0;
  const totalMoveTime = "0.00s";

  const rows = tableBody.querySelectorAll("tr");
  const row = rows[playerCount]; // sélectionne la bonne ligne vide

  row.cells[1].textContent = username;
  row.cells[2].textContent = controllerId;
  row.cells[3].textContent = playerStatus;
  row.cells[3].classList.add("status-cell");
  row.cells[3].style.color = "red";
  row.cells[3].style.cursor = "pointer";
  row.cells[4].textContent = gameRound;
  row.cells[5].textContent = totalMoveTime;

  playerCount++;
  form.reset();
});

// Permet de cliquer sur "Not Ready" pour passer à "Ready" et vice-versa
tableBody.addEventListener('click', function (e) {
  if (e.target.classList.contains('status-cell')) {
    if (e.target.textContent === "Not Ready") {
      e.target.textContent = "Ready";
      e.target.style.color = "lime";
    } else {
      e.target.textContent = "Not Ready";
      e.target.style.color = "red";
    }
  }
});
