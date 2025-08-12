let controllers = [];
let selectedController = '';
let mqttClient = null; // Nouveau: client MQTT pour le frontend

document.addEventListener('DOMContentLoaded', function() {
    initializeParticles();
    initializeControllers();
    setupEventListeners();
    updateControllerStatus();
    
    // Démarrer la surveillance des contrôleurs web
    startWebControllerPolling();
    
    // Nouveau: Initialiser la connexion MQTT pour les mises à jour en temps réel
    initializeMQTTConnection();
    
    // Nouveau: Gestion de la fermeture de page
    window.addEventListener('beforeunload', () => {
        if (mqttClient && mqttClient.connected) {
            console.log('🔄 Page closing, disconnecting MQTT');
            mqttClient.end();
        }
    });
    
    setTimeout(() => {
        document.body.classList.add('loaded');
    }, 100);
});

function initializeParticles() {
    const container = document.getElementById('particlesContainer');
    const colors = ['red', 'green', 'blue', 'yellow'];
    
    for (let i = 0; i < 15; i++) {
        const particle = document.createElement('div');
        particle.className = `particle ${colors[Math.floor(Math.random() * colors.length)]}`;
        particle.style.left = Math.random() * 100 + '%';
        particle.style.animationDelay = Math.random() * 8 + 's';
        particle.style.animationDuration = (6 + Math.random() * 4) + 's';
        container.appendChild(particle);
    }
}

function initializeControllers() {
    if (navigator.getGamepads) {
        setInterval(detectControllers, 1000);
    }
    updateControllerSelect();
}

// ==================== CONNEXION MQTT FRONTEND ====================

function initializeMQTTConnection() {
    // Vérifier si MQTT est disponible
    if (typeof mqtt === 'undefined') {
        console.warn('⚠️ MQTT library not available, using HTTP polling only');
        return;
    }
    
    try {
        // Connexion au broker MQTT local
        const brokerUrl = 'ws://localhost:9001'; // Port par défaut de Mosquitto WebSocket
        
        mqttClient = mqtt.connect(brokerUrl, {
            clientId: 'frontend-' + Math.random().toString(36).substring(2, 8),
            clean: true,
            reconnectPeriod: 5000,
            connectTimeout: 10000
        });
        
        mqttClient.on('connect', () => {
            console.log('✅ Frontend connected to MQTT broker');
            
            // S'abonner aux mises à jour des contrôleurs
            mqttClient.subscribe('group-53/connection/status', (err) => {
                if (err) {
                    console.error('❌ Failed to subscribe to controller updates:', err);
                } else {
                    console.log('📡 Subscribed to controller updates');
                }
            });
        });
        
        mqttClient.on('message', (topic, message) => {
            if (topic === 'group-53/connection/status') {
                handleControllerUpdate(message.toString());
            }
        });
        
        mqttClient.on('error', (error) => {
            console.error('❌ Frontend MQTT Error:', error);
        });
        
        mqttClient.on('close', () => {
            console.log('⚠️ Frontend MQTT connection closed');
        });
        
    } catch (error) {
        console.error('❌ Failed to initialize MQTT connection:', error);
    }
}

function handleControllerUpdate(message) {
    try {
        const data = JSON.parse(message);
        
        if (data.type === 'controller_list_update' && data.controllers) {
            console.log('📡 Received controller list update:', data.controllers);
            
            // Mettre à jour la liste des contrôleurs web
            const webControllers = data.controllers.map(id => ({
                id: id,
                name: `🌐 ${id}`,
                connected: true,
                type: 'web'
            }));
            
            // Garder les contrôleurs physiques existants
            const physicalControllers = controllers.filter(c => c.type === 'physical' || !c.type);
            
            // Combiner les deux types
            const newControllers = [...physicalControllers, ...webControllers];
            
            // Détecter les changements
            const oldWebControllers = controllers.filter(c => c.type === 'web');
            const newWebControllers = webControllers;
            
            const addedControllers = newWebControllers.filter(newC => 
                !oldWebControllers.some(oldC => oldC.id === newC.id)
            );
            
            const removedControllers = oldWebControllers.filter(oldC => 
                !newWebControllers.some(newC => newC.id === oldC.id)
            );
            
            // Mettre à jour seulement si la liste a changé
            if (JSON.stringify(newControllers) !== JSON.stringify(controllers)) {
                controllers = newControllers;
                updateControllerSelect();
                updateControllerStatus();
                
                console.log(`🎮 Controllers updated via MQTT: ${controllers.length} total (${physicalControllers.length} physical, ${webControllers.length} web)`);
                
                // Afficher des notifications pour les changements
                if (addedControllers.length > 0) {
                    showMessage(`${addedControllers.length} web controller(s) connected!`, 'success');
                }
                
                if (removedControllers.length > 0) {
                    showMessage(`${removedControllers.length} web controller(s) disconnected`, 'info');
                }
            }
        }
    } catch (error) {
        console.error('❌ Error parsing controller update:', error);
    }
}

// ==================== DÉTECTION DES CONTRÔLEURS WEB ====================

function startWebControllerPolling() {
    // Vérifier si MQTT est disponible
    if (typeof mqtt !== 'undefined' && mqttClient && mqttClient.connected) {
        console.log('📡 Using MQTT for real-time controller updates');
        // MQTT est disponible, pas besoin de polling HTTP
        return;
    }
    
    console.log('📡 MQTT not available, using HTTP polling');
    // Vérifier les contrôleurs web toutes les 2 secondes
    setInterval(fetchWebControllers, 2000);
    
    // Premier appel immédiat
    fetchWebControllers();
}

async function fetchWebControllers() {
    try {
        const response = await fetch('/api/controller/register');
        
        if (response.ok) {
            const data = await response.json();
            
            if (data.success && data.controllers) {
                updateWebControllers(data.controllers);
                console.log(`📡 ${data.controllers.length} web controllers detected via HTTP:`, data.controllers);
            } else {
                console.warn('No controllers data in response');
                updateWebControllers([]);
            }
        } else {
            console.warn('Failed to fetch web controllers:', response.status);
            updateWebControllers([]);
        }
    } catch (error) {
        console.error('Error fetching web controllers:', error);
        updateWebControllers([]);
    }
}

function updateWebControllers(webControllerIds) {
    // Filtrer les contrôleurs existants pour garder seulement les gamepads physiques
    const physicalControllers = controllers.filter(c => c.id.startsWith('gamepad_'));
    
    // Ajouter les contrôleurs web
    const webControllers = webControllerIds.map(id => ({
        id: id,
        name: `🌐 ${id}`,
        connected: true,
        type: 'web'
    }));
    
    // Combiner les deux types
    const newControllers = [...physicalControllers, ...webControllers];
    
    // Détecter les changements
    const oldWebControllers = controllers.filter(c => c.type === 'web');
    const addedControllers = webControllers.filter(newC => 
        !oldWebControllers.some(oldC => oldC.id === newC.id)
    );
    
    const removedControllers = oldWebControllers.filter(oldC => 
        !webControllers.some(newC => newC.id === oldC.id)
    );
    
    // Mettre à jour seulement si la liste a changé
    if (JSON.stringify(newControllers) !== JSON.stringify(controllers)) {
        controllers = newControllers;
        updateControllerSelect();
        updateControllerStatus();
        
        console.log(`🎮 Total controllers: ${controllers.length} (${physicalControllers.length} physical, ${webControllers.length} web)`);
        
        // Afficher des notifications pour les changements
        if (addedControllers.length > 0) {
            showMessage(`${addedControllers.length} web controller(s) connected!`, 'success');
        }
        
        if (removedControllers.length > 0) {
            showMessage(`${removedControllers.length} web controller(s) disconnected`, 'info');
        }
    }
}

// ==================== DÉTECTION DES GAMEPADS PHYSIQUES ====================

function detectControllers() {
    if (!navigator.getGamepads) return;
    
    const gamepads = navigator.getGamepads();
    const detectedPhysicalControllers = [];
    
    if (gamepads) {
        for (let i = 0; i < gamepads.length; i++) {
            if (gamepads[i]) {
                detectedPhysicalControllers.push({
                    id: `gamepad_${i}`,
                    name: `🎮 ${gamepads[i].id}`,
                    connected: true,
                    type: 'physical'
                });
            }
        }
    }
    
    // Garder les contrôleurs web existants
    const webControllers = controllers.filter(c => c.type === 'web');
    const newControllers = [...detectedPhysicalControllers, ...webControllers];
    
    if (JSON.stringify(newControllers) !== JSON.stringify(controllers)) {
        controllers = newControllers;
        updateControllerSelect();
        updateControllerStatus();
    }
}

// ==================== MISE À JOUR DE L'INTERFACE ====================

function updateControllerSelect() {
    const select = document.getElementById('controllerSelect');
    const currentValue = select.value;
    
    select.innerHTML = '<option value="" class="controller-option" disabled>Select a controller...</option>';
    
    // Grouper par type pour un meilleur affichage
    const physicalControllers = controllers.filter(c => c.type === 'physical' || !c.type);
    const webControllers = controllers.filter(c => c.type === 'web');
    
    // Ajouter les contrôleurs physiques
    if (physicalControllers.length > 0) {
        const physicalGroup = document.createElement('optgroup');
        physicalGroup.label = 'Physical Controllers';
        physicalControllers.forEach(controller => {
            const option = createControllerOption(controller);
            physicalGroup.appendChild(option);
        });
        select.appendChild(physicalGroup);
    }
    
    // Ajouter les contrôleurs web
    if (webControllers.length > 0) {
        const webGroup = document.createElement('optgroup');
        webGroup.label = 'Web Controllers';
        webControllers.forEach(controller => {
            const option = createControllerOption(controller);
            webGroup.appendChild(option);
        });
        select.appendChild(webGroup);
    }
    
    // Ajouter l'option de détection
    const newOption = document.createElement('option');
    newOption.value = 'detect';
    newOption.textContent = '🔍 Detect New Controller';
    newOption.className = 'controller-option new';
    select.appendChild(newOption);
    
    // Restaurer la sélection si possible
    if (currentValue && [...select.options].some(opt => opt.value === currentValue && !opt.disabled)) {
        select.value = currentValue;
    }
}

function createControllerOption(controller) {
    const option = document.createElement('option');
    option.value = controller.id;
    option.textContent = controller.name;
    option.className = 'controller-option';
    
    if (!controller.connected) {
        option.disabled = true;
        option.className += ' disabled';
        option.textContent += ' (Disconnected)';
    }
    
    return option;
}

function updateControllerStatus() {
    const indicator = document.getElementById('controllerIndicator');
    const statusText = document.getElementById('controllerStatusText');
    
    if (selectedController) {
        const controller = controllers.find(c => c.id === selectedController);
        if (controller && controller.connected) {
            indicator.className = 'controller-indicator connected';
            statusText.textContent = `${controller.name} connected`;
        } else {
            indicator.className = 'controller-indicator disconnected';
            statusText.textContent = 'Controller disconnected';
        }
    } else {
        const connectedCount = controllers.filter(c => c.connected).length;
        const physicalCount = controllers.filter(c => c.type === 'physical' || !c.type).length;
        const webCount = controllers.filter(c => c.type === 'web').length;
        
        indicator.className = 'controller-indicator';
        
        if (connectedCount > 0) {
            statusText.textContent = `${connectedCount} controller(s) available`;
            if (physicalCount > 0 && webCount > 0) {
                statusText.textContent += ` (${physicalCount} physical, ${webCount} web)`;
            } else if (physicalCount > 0) {
                statusText.textContent += ` (${physicalCount} physical)`;
            } else if (webCount > 0) {
                statusText.textContent += ` (${webCount} web)`;
            }
            
            // Ajouter une indication si MQTT est actif
            if (mqttClient && mqttClient.connected) {
                statusText.textContent += ' • Real-time updates';
            }
        } else {
            statusText.textContent = 'No controllers detected';
        }
    }
}

// ==================== EVENT LISTENERS INCHANGÉS ====================

function setupEventListeners() {
    document.getElementById('passwordToggle').addEventListener('click', function() {
        const passwordField = document.getElementById('password');
        const isPassword = passwordField.type === 'password';
        passwordField.type = isPassword ? 'text' : 'password';
        this.textContent = isPassword ? '🙈' : '👁️';
    });

    document.querySelectorAll('.game-input').forEach(input => {
        input.addEventListener('focus', function() {
            this.parentElement.classList.add('typing');
        });
        
        input.addEventListener('blur', function() {
            this.parentElement.classList.remove('typing');
        });
    });

    document.getElementById('controllerSelect').addEventListener('change', function() {
        selectedController = this.value;
        
        if (this.value === 'detect') {
            showControllerSearching();
            this.value = '';
            selectedController = '';
        } else {
            updateControllerStatus();
        }
    });

    document.getElementById('newControllerBtn').addEventListener('click', function() {
        const controllerWindow = window.open('http://localhost:81/controller.html', '_blank','width=900,height=700,scrollbars=yes,resizable=yes');
        
        if (controllerWindow) {
            showMessage('Controller window opened!', 'success');
            
            // Forcer une mise à jour après 2 secondes pour détecter le nouveau contrôleur
            setTimeout(() => {
                fetchWebControllers();
            }, 2000);
        } else {
            showError('Failed to open controller window. Please allow popups.');
        }
    });

    document.getElementById('loginForm').addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const button = document.getElementById('loginButton');
        button.classList.add('loading');
        
        const username = document.getElementById('username').value;
        const password = document.getElementById('password').value;
        const controllerId = selectedController;
        
        if (!username || !password) {
            button.classList.remove('loading');
            showError('Please fill in all fields');
            return;
        }
        
        if (!controllerId) {
            button.classList.remove('loading');
            showError('Please select a controller');
            return;
        }
        
        try {
            console.log('🔐 Starting login process...');
            console.log('📝 Username:', username);
            console.log('🎮 Controller ID:', controllerId);
            
            // Authentifier l'utilisateur
            const loginResponse = await fetch('/api/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ username, password })
            });
            
            console.log('📡 Login response status:', loginResponse.status);
            const loginData = await loginResponse.json();
            console.log('📡 Login response data:', loginData);
            
            if (loginData.success) {
                console.log('✅ Login successful, joining lobby...');
                
                // Stocker les données utilisateur dans le localStorage
                const userData = {
                    playerId: loginData.playerId,
                    username: username,
                    avatarId: loginData.avatarId || 1
                };
                localStorage.setItem('currentUser', JSON.stringify(userData));
                console.log('💾 User data stored in localStorage:', userData);
                
                // Login réussi, ajouter le joueur au lobby
                const joinResponse = await fetch('/api/session/join', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        playerId: loginData.playerId,
                        username: username,
                        controllerId: controllerId
                    })
                });
                
                console.log('📡 Join response status:', joinResponse.status);
                const joinData = await joinResponse.json();
                console.log('📡 Join response data:', joinData);
                
                if (joinData.success) {
                    console.log('✅ Successfully joined lobby, opening lobby window...');
                    showMessage('Login successful! Added to lobby!', 'success');
                    
                    // Réinitialiser le formulaire
                    document.getElementById('username').value = '';
                    document.getElementById('password').value = '';
                    selectedController = '';
                    document.getElementById('controllerSelect').value = '';
                    
                    // Ouvrir le lobby dans une nouvelle fenêtre si pas déjà ouvert
                    openLobbyWindow();
                    
                } else {
                    console.error('❌ Failed to join lobby:', joinData.error);
                    showError(joinData.error || 'Failed to join lobby');
                }
            } else {
                console.error('❌ Login failed:', loginData.error);
                showError(loginData.error || 'Login failed');
            }
        } catch (error) {
            console.error('❌ Login error:', error);
            showError('Login failed. Please try again.');
        } finally {
            button.classList.remove('loading');
        }
    });

    document.querySelectorAll('.simon-quarter').forEach(quarter => {
        quarter.addEventListener('mouseenter', function() {
            this.classList.add('active');
        });
        
        quarter.addEventListener('mouseleave', function() {
            this.classList.remove('active');
        });
    });
}

function showControllerSearching() {
    const indicator = document.getElementById('controllerIndicator');
    const statusText = document.getElementById('controllerStatusText');
    
    indicator.className = 'controller-indicator searching';
    statusText.textContent = 'Searching for controllers...';
    
    // Forcer une recherche immédiate
    if (mqttClient && mqttClient.connected) {
        console.log('🔍 Searching via MQTT...');
        // MQTT est actif, les mises à jour arrivent automatiquement
    } else {
        console.log('🔍 Searching via HTTP...');
        fetchWebControllers();
    }
    
    setTimeout(() => {
        updateControllerStatus();
    }, 2000);
}

function showError(message) {
    const errorDisplay = document.getElementById('errorDisplay');
    const errorMessage = document.getElementById('errorMessage');
    
    errorMessage.textContent = message;
    errorDisplay.classList.add('show');
    
    setTimeout(() => {
        errorDisplay.classList.remove('show');
    }, 5000);
}

function showMessage(message, type = 'info') {
    const messageDiv = document.createElement('div');
    messageDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'success' ? 'linear-gradient(135deg, #33ff33, #00cc00)' : 'linear-gradient(135deg, #00ffff, #0099cc)'};
        color: white;
        padding: 15px 20px;
        border-radius: 8px;
        font-family: var(--font-tech);
        font-size: 12px;
        z-index: 1000;
        animation: slideIn 0.3s ease-out;
        box-shadow: 0 0 20px rgba(0, 255, 255, 0.5);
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

// Nouveau: Fonction pour ouvrir le lobby dans une nouvelle fenêtre
let lobbyWindow = null;

function openLobbyWindow() {
    console.log('🎮 Attempting to open lobby window...');
    
    // Vérifier si le lobby est déjà ouvert
    if (lobbyWindow && !lobbyWindow.closed) {
        console.log('🎮 Lobby window already open, focusing...');
        // Le lobby est déjà ouvert, le mettre au premier plan
        lobbyWindow.focus();
        return;
    }
    
    // Ouvrir le lobby dans une nouvelle fenêtre
    lobbyWindow = window.open('/lobby/lobby.html', 'simon_lobby', 
        'width=1200,height=800,scrollbars=yes,resizable=yes,menubar=no,toolbar=no');
    
    if (lobbyWindow) {
        console.log('✅ Lobby window opened successfully');
        
        // Vérifier périodiquement si la fenêtre est fermée
        const checkLobbyWindow = setInterval(() => {
            if (lobbyWindow.closed) {
                clearInterval(checkLobbyWindow);
                lobbyWindow = null;
                console.log('🎮 Lobby window closed');
            }
        }, 1000);
        
    } else {
        console.error('❌ Failed to open lobby window - popup blocked');
        showError('Failed to open lobby window. Please allow popups or click the link below.');
        
        // Alternative : créer un lien pour ouvrir le lobby
        const lobbyLink = document.createElement('div');
        lobbyLink.innerHTML = `
            <div style="
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: white;
                padding: 20px;
                border-radius: 8px;
                box-shadow: 0 4px 20px rgba(0,0,0,0.3);
                z-index: 10000;
                text-align: center;
                border: 2px solid #007bff;
            ">
                <h3>🎮 Lobby Ready!</h3>
                <p>Click the link below to open the lobby:</p>
                <a href="/lobby/lobby.html" target="_blank" style="
                    display: inline-block;
                    background: #007bff;
                    color: white;
                    padding: 10px 20px;
                    text-decoration: none;
                    border-radius: 4px;
                    margin: 10px;
                ">Open Lobby</a>
                <br>
                <button onclick="this.parentElement.remove()" style="
                    background: #6c757d;
                    color: white;
                    border: none;
                    padding: 5px 10px;
                    border-radius: 4px;
                    cursor: pointer;
                    margin-top: 10px;
                ">Close</button>
            </div>
        `;
        document.body.appendChild(lobbyLink);
    }
}

const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
`;
document.head.appendChild(style);