// ================================
// SIMON GAME - JavaScript Général
// ================================

// Configuration et constantes
const CONFIG = {
    API_BASE_URL: 'http://localhost:8080/api',
    MQTT_BROKER: 'ws://iti-mqtt.mni.thm.de:9001',
    STORAGE_KEYS: {
        USER: 'simon_user',
        REMEMBER_ME: 'simon_remember',
        SETTINGS: 'simon_settings'
    }
};

// Messages d'erreur en allemand
const ERROR_MESSAGES = {
    EMPTY_FIELDS: 'Bitte füllen Sie alle Felder aus',
    INVALID_LOGIN: 'Ungültiger Benutzername oder Passwort',
    USERNAME_EXISTS: 'Dieser Benutzername ist bereits vergeben',
    PASSWORD_MISMATCH: 'Die Passwörter stimmen nicht überein',
    PASSWORD_TOO_SHORT: 'Das Passwort muss mindestens 4 Zeichen lang sein',
    INVALID_EMAIL: 'Bitte geben Sie eine gültige E-Mail-Adresse ein',
    NETWORK_ERROR: 'Netzwerkfehler. Bitte versuchen Sie es später erneut',
    SERVER_ERROR: 'Serverfehler. Bitte kontaktieren Sie den Support'
};

// Messages de succès en allemand
const SUCCESS_MESSAGES = {
    REGISTER_SUCCESS: 'Konto erfolgreich erstellt! Sie können sich jetzt anmelden.',
    LOGIN_SUCCESS: 'Erfolgreich angemeldet!',
    LOGOUT_SUCCESS: 'Erfolgreich abgemeldet!'
};

// ================================
// UTILITAIRES GÉNÉRAUX
// ================================

/**
 * Affiche un message d'erreur
 */
function showError(message, elementId = 'errorMessage') {
    const errorDiv = document.getElementById(elementId);
    if (!errorDiv) return;
    
    const errorText = errorDiv.querySelector('.error-text');
    if (errorText) {
        errorText.textContent = message;
    } else {
        errorDiv.textContent = message;
    }
    
    errorDiv.classList.add('show');
    
    // Masquer après 5 secondes
    setTimeout(() => {
        errorDiv.classList.remove('show');
    }, 5000);
}

/**
 * Affiche un message de succès
 */
function showSuccess(message, elementId = 'successMessage') {
    const successDiv = document.getElementById(elementId);
    if (!successDiv) return;
    
    const successText = successDiv.querySelector('.success-text');
    if (successText) {
        successText.textContent = message;
    } else {
        successDiv.textContent = message;
    }
    
    successDiv.classList.add('show');
    
    // Masquer après 3 secondes
    setTimeout(() => {
        successDiv.classList.remove('show');
    }, 3000);
}

/**
 * Valide une adresse email
 */
function isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

/**
 * Gestion du stockage local
 */
const Storage = {
    set: (key, value) => {
        localStorage.setItem(key, JSON.stringify(value));
    },
    
    get: (key) => {
        const item = localStorage.getItem(key);
        return item ? JSON.parse(item) : null;
    },
    
    remove: (key) => {
        localStorage.removeItem(key);
    },
    
    clear: () => {
        localStorage.clear();
    }
};

/**
 * Gestion de l'état de chargement des boutons
 */
function setButtonLoading(button, isLoading) {
    const btnText = button.querySelector('.btn-text');
    const loader = button.querySelector('.btn-loader');
    
    if (isLoading) {
        button.classList.add('loading');
        button.disabled = true;
        if (btnText) btnText.style.opacity = '0';
        if (loader) loader.style.display = 'block';
    } else {
        button.classList.remove('loading');
        button.disabled = false;
        if (btnText) btnText.style.opacity = '1';
        if (loader) loader.style.display = 'none';
    }
}

/**
 * Basculer la visibilité du mot de passe
 */
function togglePassword(inputId = 'password') {
    const passwordInput = document.getElementById(inputId);
    const eyeIcon = document.querySelector('.eye-icon');
    
    if (!passwordInput) return;
    
    if (passwordInput.type === 'password') {
        passwordInput.type = 'text';
        if (eyeIcon) eyeIcon.textContent = '🙈';
    } else {
        passwordInput.type = 'password';
        if (eyeIcon) eyeIcon.textContent = '👁️';
    }
}

// ================================
// GESTION DES ANIMATIONS D'INPUT
// ================================

/**
 * Initialise les animations des champs de saisie
 */
function initInputAnimations() {
    document.querySelectorAll('.input-wrapper input').forEach(input => {
        // Focus
        input.addEventListener('focus', function() {
            this.parentElement.classList.add('focused');
        });
        
        // Blur
        input.addEventListener('blur', function() {
            if (this.value === '') {
                this.parentElement.classList.remove('focused');
            }
        });
        
        // Vérifier si l'input a une valeur au chargement de la page
        if (input.value !== '') {
            input.parentElement.classList.add('focused');
        }
    });
}

// ================================
// GESTION DE L'AUTHENTIFICATION
// ================================

/**
 * Connexion utilisateur
 */
async function loginUser(username, password, rememberMe = false) {
    try {
        // Simulation d'appel API
        const response = await simulateAPICall({
            endpoint: '/auth/login',
            method: 'POST',
            data: { username, password }
        });
        
        if (response.success) {
            // Stocker les informations utilisateur
            const user = {
                username: username,
                token: response.token,
                loginTime: new Date().toISOString()
            };
            
            Storage.set(CONFIG.STORAGE_KEYS.USER, user);
            
            if (rememberMe) {
                Storage.set(CONFIG.STORAGE_KEYS.REMEMBER_ME, true);
            }
            
            // Redirection vers la page d'accueil
            window.location.href = 'home.html';
            return { success: true };
        } else {
            return { success: false, message: ERROR_MESSAGES.INVALID_LOGIN };
        }
    } catch (error) {
        console.error('Erreur de connexion:', error);
        return { success: false, message: ERROR_MESSAGES.NETWORK_ERROR };
    }
}

/**
 * Inscription utilisateur
 */
async function registerUser(userData) {
    try {
        // Validation côté client
        const validation = validateRegistrationData(userData);
        if (!validation.isValid) {
            return { success: false, message: validation.message };
        }
        
        // Simulation d'appel API
        const response = await simulateAPICall({
            endpoint: '/auth/register',
            method: 'POST',
            data: userData
        });
        
        if (response.success) {
            return { success: true, message: SUCCESS_MESSAGES.REGISTER_SUCCESS };
        } else {
            return { success: false, message: response.message || ERROR_MESSAGES.SERVER_ERROR };
        }
    } catch (error) {
        console.error('Erreur d\'inscription:', error);
        return { success: false, message: ERROR_MESSAGES.NETWORK_ERROR };
    }
}

/**
 * Déconnexion utilisateur
 */
function logoutUser() {
    Storage.remove(CONFIG.STORAGE_KEYS.USER);
    Storage.remove(CONFIG.STORAGE_KEYS.REMEMBER_ME);
    showSuccess(SUCCESS_MESSAGES.LOGOUT_SUCCESS);
    
    setTimeout(() => {
        window.location.href = 'login.html';
    }, 1000);
}

/**
 * Vérifier si l'utilisateur est connecté
 */
function isUserLoggedIn() {
    const user = Storage.get(CONFIG.STORAGE_KEYS.USER);
    return user && user.token;
}

/**
 * Obtenir l'utilisateur actuel
 */
function getCurrentUser() {
    return Storage.get(CONFIG.STORAGE_KEYS.USER);
}

// ================================
// VALIDATION DES DONNÉES
// ================================

/**
 * Valide les données d'inscription
 */
function validateRegistrationData(userData) {
    const { username, password, confirmPassword } = userData;
    
    if (!username || !password || !confirmPassword) {
        return { isValid: false, message: ERROR_MESSAGES.EMPTY_FIELDS };
    }
    
    if (username.length < 3) {
        return { isValid: false, message: 'Der Benutzername muss mindestens 3 Zeichen lang sein' };
    }
    
    if (password.length < 4) {
        return { isValid: false, message: ERROR_MESSAGES.PASSWORD_TOO_SHORT };
    }
    
    if (password !== confirmPassword) {
        return { isValid: false, message: ERROR_MESSAGES.PASSWORD_MISMATCH };
    }
    
    return { isValid: true };
}

// ================================
// SIMULATION D'API (À REMPLACER)
// ================================

/**
 * Simule un appel API
 */
async function simulateAPICall({ endpoint, method, data }) {
    return new Promise((resolve) => {
        setTimeout(() => {
            // Simulation pour la connexion
            if (endpoint === '/auth/login' && method === 'POST') {
                if (data.username === 'demo' && data.password === 'demo') {
                    resolve({
                        success: true,
                        token: 'fake-jwt-token-' + Date.now(),
                        user: { username: data.username }
                    });
                } else {
                    resolve({ success: false, message: ERROR_MESSAGES.INVALID_LOGIN });
                }
            }
            
            // Simulation pour l'inscription
            else if (endpoint === '/auth/register' && method === 'POST') {
                if (data.username === 'existinguser') {
                    resolve({ success: false, message: ERROR_MESSAGES.USERNAME_EXISTS });
                } else {
                    resolve({ success: true });
                }
            }
            
            // Défaut
            else {
                resolve({ success: true });
            }
        }, 1500); // Simule un délai réseau
    });
}

// ================================
// GESTION DES FORMULAIRES
// ================================

/**
 * Gère le formulaire de connexion
 */
function handleLoginForm() {
    const loginForm = document.getElementById('loginForm');
    if (!loginForm) return;
    
    loginForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;
        const rememberMe = document.getElementById('rememberMe')?.checked || false;
        const loginBtn = document.querySelector('.login-btn');
        
        if (!username || !password) {
            showError(ERROR_MESSAGES.EMPTY_FIELDS);
            return;
        }
        
        // Afficher l'état de chargement
        setButtonLoading(loginBtn, true);
        
        // Tentative de connexion
        const result = await loginUser(username, password, rememberMe);
        
        if (!result.success) {
            showError(result.message);
            setButtonLoading(loginBtn, false);
        }
        // Si succès, la redirection se fait automatiquement
    });
}

/**
 * Gère le formulaire d'inscription
 */
function handleRegisterForm() {
    const registerForm = document.getElementById('registerForm');
    if (!registerForm) return;
    
    registerForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const userData = {
            username: document.getElementById('username').value.trim(),
            password: document.getElementById('password').value,
            confirmPassword: document.getElementById('confirmPassword').value
        };
        
        const registerBtn = document.querySelector('.register-btn');
        
        // Afficher l'état de chargement
        setButtonLoading(registerBtn, true);
        
        // Tentative d'inscription
        const result = await registerUser(userData);
        
        setButtonLoading(registerBtn, false);
        
        if (result.success) {
            showSuccess(result.message);
            // Rediriger vers la page de connexion après 2 secondes
            setTimeout(() => {
                window.location.href = 'login.html';
            }, 2000);
        } else {
            showError(result.message);
        }
    });
}

// ================================
// INITIALISATION
// ================================

/**
 * Initialise l'application au chargement de la page
 */
document.addEventListener('DOMContentLoaded', function() {
    // Initialiser les animations d'input
    initInputAnimations();
    
    // Initialiser les gestionnaires de formulaires
    handleLoginForm();
    handleRegisterForm();
    
    // Vérifier l'authentification pour les pages protégées
    const protectedPages = ['home.html', 'game.html', 'profile.html'];
    const currentPage = window.location.pathname.split('/').pop();
    
    if (protectedPages.includes(currentPage) && !isUserLoggedIn()) {
        window.location.href = 'login.html';
    }
    
    // Si sur la page de connexion et déjà connecté, rediriger
    if (currentPage === 'login.html' && isUserLoggedIn()) {
        window.location.href = 'home.html';
    }
    
    console.log('Simon Game App initialized ✅');
});

// ================================
// FONCTIONS GLOBALES EXPOSÉES
// ================================

// Exposer les fonctions nécessaires globalement
window.togglePassword = togglePassword;
window.logoutUser = logoutUser;
window.getCurrentUser = getCurrentUser;