// Variables globales
let isReady = false;
let players = {
    1: { name: "GamerPro (Vous)", avatar: "1", status: "waiting", isYou: true },
    2: { name: "SimonMaster", avatar: "2", status: "ready", isYou: false }
};

// URLs des avatars
const avatarUrls = {
    '1': '/frontendN/avatars/1.jpeg',
    '2': '/frontendN/avatars/2.jpeg',
    '3': '/frontendN/avatars/3.jpeg',
    '4': '/frontendN/avatars/4.jpeg',
    '5': '/frontendN/avatars/5.jpeg',
    '6': '/frontendN/avatars/6.jpeg',
    '7': '/frontendN/avatars/7.jpeg',
    '8': '/frontendN/avatars/8.jpeg'
};

// Gestion du bouton Prêt
function toggleReady() {
    const readyBtn = document.getElementById('readyBtn');
    const readyText = document.getElementById('readyText');
    
    isReady = !isReady;
    
    if (isReady) {
        readyBtn.classList.add('is-ready');
        readyText.textContent = 'Annuler (Prêt)';
        players[1].status = 'ready';
        
        // Mettre à jour l'affichage
        updatePlayerStatus(1, 'ready');
        addMessage('✅ Vous êtes prêt à jouer !');
        
        // Vérifier si tout le monde est prêt
        checkAllReady();
    } else {
        readyBtn.classList.remove('is-ready');
        readyText.textContent = 'Prêt pour jouer';
        players[1].status = 'waiting';
        
        // Mettre à jour l'affichage
        updatePlayerStatus(1, 'waiting');
        addMessage('⏳ En attente...');
    }
}

// Mettre à jour le statut d'un joueur
function updatePlayerStatus(playerId, status) {
    const playerSlot = document.getElementById(`player${playerId}`);
    if (playerSlot) {
        const statusElement = playerSlot.querySelector('.player-status');
        statusElement.className = `player-status status-${status}`;
        
        switch(status) {
            case 'ready':
                statusElement.textContent = 'Prêt';
                break;
            case 'waiting':
                statusElement.textContent = 'En attente';
                break;
            case 'playing':
                statusElement.textContent = 'En jeu';
                break;
        }
    }
}

// Vérifier si tous les joueurs sont prêts
function checkAllReady() {
    const connectedPlayers = Object.values(players);
    const readyPlayers = connectedPlayers.filter(p => p.status === 'ready');
    
    if (connectedPlayers.length >= 2 && readyPlayers.length === connectedPlayers.length) {
        setTimeout(() => {
            addMessage('🚀 Tous les joueurs sont prêts ! Démarrage dans 3 secondes...');
            setTimeout(startGame, 3000);
        }, 1000);
    }
}

// Démarrer le jeu
function startGame() {
    addMessage('🎮 Jeu en cours de démarrage...');
    
    // Simuler le démarrage
    setTimeout(() => {
        alert('🎯 Le jeu Simon Multijoueur commence !\n\n(Redirection vers le jeu)');
        // window.location.href = '/frontendN/html/simon-multiplayer-game.html';
    }, 1500);
}

// Ajouter un message système
function addMessage(message) {
    const messageArea = document.getElementById('messageArea');
    const timestamp = new Date().toLocaleTimeString('de-DE', { 
        hour: '2-digit', 
        minute: '2-digit' 
    });
    
    messageArea.innerHTML = `
        <div class="system-message">
            [${timestamp}] ${message}
        </div>
    `;
}

// Inviter un ami
function invitePlayer() {
    addMessage('📨 Lien d\'invitation copié dans le presse-papier !');
    
    // Simuler la copie du lien (en réalité il faudrait utiliser navigator.clipboard)
    const inviteLink = `${window.location.origin}/lobby?invite=${Date.now()}`;
    console.log('Lien d\'invitation:', inviteLink);
    
    // Animation du slot
    event.currentTarget.style.transform = 'scale(0.95)';
    setTimeout(() => {
        event.currentTarget.style.transform = 'scale(1)';
    }, 200);
}

// Quitter le lobby
function leaveLobby() {
    if (confirm('Voulez-vous vraiment quitter le lobby ?')) {
        addMessage('👋 Vous quittez le lobby...');
        setTimeout(() => {
            window.location.href = '/frontendN/html/home.html'; // Retour à l'accueil
        }, 1000);
    }
}

// Retour à l'accueil
function goBack() {
    if (confirm('Voulez-vous retourner à l\'accueil ?')) {
        window.location.href = '/frontendN/html/home.html';
    }
}

// Simulation de nouveaux joueurs qui rejoignent
function simulatePlayerJoin() {
    const emptySlots = document.querySelectorAll('.player-slot.empty');
    if (emptySlots.length > 0) {
        const slot = emptySlots[0];
        const slotId = slot.id.replace('slot', '');
        
        // Avatars et noms aléatoires
        const availableAvatars = ['3', '4', '5', '6', '7', '8'];
        const playerNames = ['CodeNinja', 'PixelWarrior', 'RetroGamer', 'ByteMaster', 'NeonPlayer', 'GamerX'];
        
        const randomAvatar = availableAvatars[Math.floor(Math.random() * availableAvatars.length)];
        const randomName = playerNames[Math.floor(Math.random() * playerNames.length)];
        
        slot.className = 'player-slot occupied';
        slot.id = `player${slotId}`;
        slot.innerHTML = `
            <img src="${avatarUrls[randomAvatar]}" alt="Player ${slotId}" class="player-avatar">
            <div class="player-name">${randomName}</div>
            <div class="player-status status-waiting">En attente</div>
        `;
        
        players[slotId] = {
            name: randomName,
            avatar: randomAvatar,
            status: 'waiting',
            isYou: false
        };
        
        updatePlayerCount();
        addMessage(`🎉 ${randomName} a rejoint la partie !`);
        
        // Parfois le nouveau joueur se met prêt automatiquement
        if (Math.random() > 0.6) {
            setTimeout(() => {
                players[slotId].status = 'ready';
                updatePlayerStatus(slotId, 'ready');
                addMessage(`⚡ ${randomName} est prêt !`);
                checkAllReady();
            }, 2000 + Math.random() * 3000);
        }
    }
}

// Simulation d'un joueur qui quitte
function simulatePlayerLeave() {
    const occupiedSlots = document.querySelectorAll('.player-slot.occupied:not(#player1)');
    if (occupiedSlots.length > 0) {
        const slot = occupiedSlots[Math.floor(Math.random() * occupiedSlots.length)];
        const playerId = slot.id.replace('player', '');
        const playerName = players[playerId].name;
        
        slot.className = 'player-slot empty';
        slot.id = `slot${playerId}`;
        slot.innerHTML = `
            <div class="empty-slot">
                <div class="join-icon">➕</div>
                <div>Slot libre</div>
            </div>
        `;
        slot.onclick = invitePlayer;
        
        delete players[playerId];
        updatePlayerCount();
        addMessage(`👋 ${playerName} a quitté la partie`);
    }
}

// Mettre à jour le compteur de joueurs
function updatePlayerCount() {
    const playerCount = Object.keys(players).length;
    document.getElementById('playerCount').textContent = `${playerCount}/4`;
}

// Simulation du ping
function updatePing() {
    const ping = Math.floor(Math.random() * 50) + 10; // 10-60ms
    const pingElement = document.getElementById('pingDisplay');
    
    // Changer la couleur selon le ping
    pingElement.style.color = ping < 30 ? '#00ff88' : ping < 60 ? '#ffa502' : '#ff4757';
    pingElement.textContent = `${ping}ms`;
}

// Charger les données utilisateur depuis localStorage
function loadUserData() {
    // Charger le nom utilisateur
    const savedName = localStorage.getItem('userName');
    if (savedName) {
        players[1].name = `${savedName} (Vous)`;
        const playerNameElement = document.querySelector('#player1 .player-name');
        if (playerNameElement) {
            playerNameElement.textContent = players[1].name;
        }
    }
    
    // Charger l'avatar utilisateur
    const savedAvatar = localStorage.getItem('userAvatar');
    if (savedAvatar && avatarUrls[savedAvatar]) {
        const avatarElement = document.querySelector('#player1 .player-avatar');
        if (avatarElement) {
            avatarElement.src = avatarUrls[savedAvatar];
        }
        players[1].avatar = savedAvatar;
    }
}

// Simulation d'événements aléatoires du lobby
function simulateLobbyEvents() {
    setInterval(() => {
        const random = Math.random();
        
        if (random < 0.15) { // 15% chance qu'un joueur rejoigne
            simulatePlayerJoin();
        } else if (random < 0.25) { // 10% chance qu'un joueur quitte
            simulatePlayerLeave();
        }
    }, 8000); // Vérifier toutes les 8 secondes
}

// Messages d'aide et conseils
function showRandomTips() {
    const tips = [
        '💡 Astuce: Observez bien la séquence avant de jouer !',
        '🎯 Conseil: Restez concentré, la vitesse augmente !',
        '⚡ Info: Le mode multijoueur récompense la précision !',
        '🏆 Objectif: Survivez plus longtemps que vos adversaires !',
        '🎮 Rappel: Chaque couleur a son propre son !',
        '🔥 Challenge: Qui ira le plus loin dans la séquence ?'
    ];
    
    setInterval(() => {
        if (Math.random() < 0.3) { // 30% de chance d'afficher un conseil
            const randomTip = tips[Math.floor(Math.random() * tips.length)];
            addMessage(randomTip);
        }
    }, 15000); // Toutes les 15 secondes
}

// Initialisation
document.addEventListener('DOMContentLoaded', function() {
    // Charger les données utilisateur
    loadUserData();
    
    // Initialiser l'interface
    updatePlayerCount();
    addMessage('🎮 Connecté au lobby Simon Arcade !');
    
    // Démarrer les simulations
    setTimeout(() => {
        if (Math.random() > 0.3) { // 70% de chance qu'un joueur rejoigne
            simulatePlayerJoin();
        }
    }, 3000);
    
    // Démarrer les événements du lobby
    simulateLobbyEvents();
    
    // Démarrer les conseils
    showRandomTips();
    
    // Mettre à jour le ping régulièrement
    setInterval(updatePing, 3000);
    
    // Animation d'entrée
    setTimeout(() => {
        document.body.classList.add('loaded');
    }, 100);
    
    console.log('🕹️ Simon Arcade Lobby initialisé');
    console.log('👥 Joueurs connectés:', players);
});