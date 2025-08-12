let controllers = [];
let selectedController = '';

document.addEventListener('DOMContentLoaded', function() {
    initializeParticles();
    initializeControllers();
    setupEventListeners();
    updateControllerStatus();
    
    // Démarrer la surveillance des contrôleurs web
    startWebControllerPolling();
    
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

// ==================== DÉTECTION DES CONTRÔLEURS WEB ====================

function startWebControllerPolling() {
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
                console.log(`📡 ${data.controllers.length} web controllers detected:`, data.controllers);
            }
        } else {
            console.warn('Failed to fetch web controllers:', response.status);
        }
    } catch (error) {
        console.error('Error fetching web controllers:', error);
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
    
    // Mettre à jour seulement si la liste a changé
    if (JSON.stringify(newControllers) !== JSON.stringify(controllers)) {
        controllers = newControllers;
        updateControllerSelect();
        updateControllerStatus();
        
        console.log(`🎮 Total controllers: ${controllers.length} (${physicalControllers.length} physical, ${webControllers.length} web)`);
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

    document.getElementById('loginForm').addEventListener('submit', function(e) {
        e.preventDefault();
        
        const button = document.getElementById('loginButton');
        button.classList.add('loading');
        
        setTimeout(() => {
            button.classList.remove('loading');
            
            const username = document.getElementById('username').value;
            const password = document.getElementById('password').value;
            
            if (username && password) {
                showMessage('Login successful! Welcome to Simon Arcade!', 'success');
            } else {
                showError('Please fill in all fields');
            }
        }, 2000);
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
    fetchWebControllers();
    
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