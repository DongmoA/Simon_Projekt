// ================================
// SIMON GAME - JavaScript Unifié avec API Backend
// ================================

// Configuration backend
const CONFIG = {
    BACKEND_URL: '',
    API_ENDPOINTS: {
        register: '/api/register',
        login: '/api/login'
    },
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
// FONCTIONNALITÉS D'INSCRIPTION AVANCÉES
// ================================

/**
 * Calcule le niveau de sécurité du mot de passe
 */
function calculatePasswordStrength(password) {
    if (!password) return { level: 0, text: 'Mindestens 4 Zeichen', className: '' };
    
    let score = 0;
    let feedback = [];
    
    // Longueur
    if (password.length >= 4) score += 1;
    if (password.length >= 6) score += 1;
    if (password.length >= 8) score += 1;
    if (password.length >= 12) score += 1;
    
    // Complexité
    if (/[a-z]/.test(password)) {
        score += 1;
        feedback.push('Kleinbuchstaben');
    }
    if (/[A-Z]/.test(password)) {
        score += 1;
        feedback.push('Großbuchstaben');
    }
    if (/[0-9]/.test(password)) {
        score += 1;
        feedback.push('Zahlen');
    }
    if (/[^a-zA-Z0-9]/.test(password)) {
        score += 2;
        feedback.push('Sonderzeichen');
    }
    
    // Déterminer le niveau
    let level, text, className;
    
    if (password.length < 4) {
        level = 0;
        text = 'Zu kurz - mindestens 4 Zeichen';
        className = 'weak';
    } else if (score <= 3) {
        level = 1;
        text = 'Schwach - ' + feedback.slice(0, 2).join(', ');
        className = 'weak';
    } else if (score <= 5) {
        level = 2;
        text = 'Mittelmäßig - ' + feedback.slice(0, 3).join(', ');
        className = 'medium';
    } else if (score <= 7) {
        level = 3;
        text = 'Gut - ' + feedback.join(', ');
        className = 'good';
    } else {
        level = 4;
        text = 'Sehr stark - ' + feedback.join(', ');
        className = 'strong';
    }
    
    return { level, text, className };
}

/**
 * Met à jour l'affichage de la force du mot de passe
 */
function updatePasswordStrength(password, hintElement) {
    const strength = calculatePasswordStrength(password);
    
    hintElement.textContent = strength.text;
    hintElement.className = `input-hint ${strength.className}`;
    
    // Mettre à jour la barre de progression si elle existe
    const progressBar = document.querySelector('.password-strength-bar');
    if (progressBar) {
        const progress = progressBar.querySelector('.password-strength-progress');
        progress.style.width = `${(strength.level / 4) * 100}%`;
        progress.className = `password-strength-progress ${strength.className}`;
    }
}

/**
 * Vérifie la correspondance des mots de passe
 */
function checkPasswordMatch(password, confirmPassword, indicatorElement) {
    const matchIcon = indicatorElement.querySelector('.match-icon');
    const matchText = indicatorElement.querySelector('.match-text');
    
    if (confirmPassword === '') {
        indicatorElement.style.display = 'none';
        return false;
    }
    
    indicatorElement.style.display = 'flex';
    
    if (password === confirmPassword) {
        indicatorElement.classList.remove('no-match');
        indicatorElement.classList.add('match');
        matchIcon.textContent = '✅';
        matchText.textContent = 'Passwörter stimmen überein';
        return true;
    } else {
        indicatorElement.classList.remove('match');
        indicatorElement.classList.add('no-match');
        matchIcon.textContent = '❌';
        matchText.textContent = 'Passwörter stimmen nicht überein';
        return false;
    }
}

/**
 * Valide le nom d'utilisateur
 */
function validateUsername(username, hintElement) {
    if (username.length === 0) {
        hintElement.textContent = 'Mindestens 3 Zeichen';
        hintElement.className = 'input-hint';
        return false;
    } else if (username.length < 3) {
        hintElement.textContent = 'Zu kurz - mindestens 3 Zeichen';
        hintElement.className = 'input-hint weak';
        return false;
    } else if (username.length >= 3 && username.length <= 15) {
        hintElement.textContent = 'Verfügbar';
        hintElement.className = 'input-hint strong';
        return true;
    } else {
        hintElement.textContent = 'Zu lang - maximal 15 Zeichen';
        hintElement.className = 'input-hint weak';
        return false;
    }
}

/**
 * Active/désactive le bouton d'inscription selon la validité du formulaire
 */
function updateSubmitButton() {
    const username = document.getElementById('username')?.value || '';
    const password = document.getElementById('password')?.value || '';
    const confirmPassword = document.getElementById('confirmPassword')?.value || '';
    const submitBtn = document.querySelector('.register-btn');
    
    if (!submitBtn) return;
    
    const isUsernameValid = username.length >= 3 && username.length <= 15;
    const isPasswordValid = password.length >= 4;
    const isPasswordMatch = password === confirmPassword && confirmPassword !== '';
    
    const isFormValid = isUsernameValid && isPasswordValid && isPasswordMatch;
    
    if (isFormValid) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
        submitBtn.style.cursor = 'pointer';
    } else {
        submitBtn.disabled = true;
        submitBtn.style.opacity = '0.6';
        submitBtn.style.cursor = 'not-allowed';
    }
}

/**
 * Ajoute des conseils de sécurité
 */
function showPasswordTips() {
    const tips = [
        'Verwenden Sie eine Mischung aus Buchstaben, Zahlen und Sonderzeichen',
        'Mindestens 6 Zeichen für bessere Sicherheit',
        'Vermeiden Sie persönliche Informationen',
        'Verwenden Sie keine gemeinsamen Wörter'
    ];
    
    const tipsContainer = document.querySelector('.password-tips');
    if (tipsContainer) {
        tipsContainer.innerHTML = tips.map(tip => `<li>${tip}</li>`).join('');
    }
}

// ================================
// APPELS API BACKEND RÉELS
// ================================

/**
 * Inscription utilisateur - APPEL API RÉEL
 */
async function registerUser(userData) {
    try {
        // Validation côté client
        const validation = validateRegistrationData(userData);
        if (!validation.isValid) {
            return { success: false, message: validation.message };
        }
        
        // Appel API réel au backend
        const response = await fetch(CONFIG.BACKEND_URL + CONFIG.API_ENDPOINTS.register, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                username: userData.username,
                password: userData.password
            })
        });
        
        const result = await response.json();
        
        if (response.ok && result.success !== false) {
            return { success: true, message: SUCCESS_MESSAGES.REGISTER_SUCCESS };
        } else {
            // Gérer les erreurs spécifiques du backend
            let errorMessage = result.message || ERROR_MESSAGES.SERVER_ERROR;
            
            if (errorMessage.toLowerCase().includes('username') || 
                errorMessage.toLowerCase().includes('existe') ||
                errorMessage.toLowerCase().includes('already')) {
                errorMessage = ERROR_MESSAGES.USERNAME_EXISTS;
            }
            
            return { success: false, message: errorMessage };
        }
    } catch (error) {
        console.error('Erreur d\'inscription:', error);
        return { success: false, message: ERROR_MESSAGES.NETWORK_ERROR };
    }
}

/**
 * Connexion utilisateur - APPEL API RÉEL
 */
/*
async function loginUser(username, password, rememberMe = false) {
    try {
        // Appel API réel au backend
        const response = await fetch(CONFIG.BACKEND_URL + CONFIG.API_ENDPOINTS.login, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                username: username,
                password: password
            })
        });
        
        const result = await response.json();
        
        if (response.ok && result.success !== false) {
            // Stocker les informations utilisateur
            const user = {
                username: username,
                token: result.token || 'token-' + Date.now(),
                loginTime: new Date().toISOString(),
                userInfo: result.user || {}
            };
            
            Storage.set(CONFIG.STORAGE_KEYS.USER, user);
            
            if (rememberMe) {
                Storage.set(CONFIG.STORAGE_KEYS.REMEMBER_ME, true);
            }
            
            // Redirection vers la page d'accueil
            window.location.href = 'home.html';
            return { success: true };
        } else {
            return { success: false, message: result.message || ERROR_MESSAGES.INVALID_LOGIN };
        }
    } catch (error) {
        console.error('Erreur de connexion:', error);
        return { success: false, message: ERROR_MESSAGES.NETWORK_ERROR };
    }
}
    */


/**
 * Connexion utilisateur - APPEL API RÉEL (VERSION CORRIGÉE)
 */
/**
 * Connexion utilisateur - APPEL API RÉEL (VERSION FINALE CORRIGÉE)
 */
async function loginUser(username, password, rememberMe = false) {
    try {
        console.log('🔑 Tentative de connexion pour:', username);
        
        // Appel API réel au backend
        const response = await fetch(CONFIG.BACKEND_URL + CONFIG.API_ENDPOINTS.login, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                username: username,
                password: password
            })
        });

        console.log('📡 Status de la réponse login:', response.status);
        const result = await response.json();
        console.log('🔑 Réponse COMPLÈTE du login:', JSON.stringify(result, null, 2));
        
        if (response.ok && result.success !== false) {
            
            console.log('✅ Connexion réussie');
            console.log('🔍 PlayerId reçu:', result.playerId);
            console.log('🔍 Type du playerId:', typeof result.playerId);
            
            // Stocker les informations utilisateur avec le playerId retourné par le backend
            const user = {
                username: username,
                token: result.token || 'token-' + Date.now(),
                loginTime: new Date().toISOString(),
                userInfo: result.user || {},
                playerId: result.playerId || null // IMPORTANT: Récupérer le playerId du backend
            };

            console.log('💾 Stockage des données utilisateur:', JSON.stringify(user, null, 2));
            Storage.set(CONFIG.STORAGE_KEYS.USER, user);
            
            if (rememberMe) {
                Storage.set(CONFIG.STORAGE_KEYS.REMEMBER_ME, true);
            }

            // Redirection vers la page d'accueil
            window.location.href = 'home.html';
            return { success: true };
            
        } else {
            console.log('❌ Échec de la connexion:', result);
            return { success: false, message: result.message || ERROR_MESSAGES.INVALID_LOGIN };
        }
        
    } catch (error) {
        console.error('❌ Erreur de connexion:', error);
        return { success: false, message: ERROR_MESSAGES.NETWORK_ERROR };
    }
}

/**
 * SOLUTION ALTERNATIVE: Récupérer le playerId après le login
 * Il faudrait que votre ami ajoute cette route dans le backend
 */
async function findPlayerIdByUsername(username) {
    try {
        // Cette route n'existe pas encore dans votre backend
        // Votre ami devrait ajouter: 
        // router.get("/api/player/search/:username").handler(this::handleFindPlayerByUsername);
        
        const response = await fetch(`${CONFIG.BACKEND_URL}/api/player/search/${username}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        if (response.ok) {
            const playerData = await response.json();
            return playerData.playerId || playerData.PID;
        }
        return null;
    } catch (error) {
        console.error('Impossible de récupérer le playerId:', error);
        return null;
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
        window.location.href = 'login2.html';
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
        
        // Tentative de connexion avec API réelle
        const result = await loginUser(username, password, rememberMe);
        
        if (!result.success) {
            showError(result.message);
            setButtonLoading(loginBtn, false);
        }
        // Si succès, la redirection se fait automatiquement
    });
}

/**
 * Initialise tous les événements pour le formulaire d'inscription
 */
function initRegisterForm() {
    const passwordInput = document.getElementById('password');
    const confirmPasswordInput = document.getElementById('confirmPassword');
    const usernameInput = document.getElementById('username');
    const matchIndicator = document.getElementById('passwordMatchIndicator');
    
    if (!passwordInput || !confirmPasswordInput || !usernameInput) return;
    
    // Validation du mot de passe
    passwordInput.addEventListener('input', function() {
        const password = this.value;
        const hint = this.parentElement.querySelector('.input-hint');
        if (hint) updatePasswordStrength(password, hint);
        
        // Vérifier la correspondance si le champ de confirmation n'est pas vide
        if (confirmPasswordInput.value !== '' && matchIndicator) {
            checkPasswordMatch(password, confirmPasswordInput.value, matchIndicator);
        }
        
        updateSubmitButton();
    });
    
    // Validation de la confirmation du mot de passe
    confirmPasswordInput.addEventListener('input', function() {
        const confirmPassword = this.value;
        const password = passwordInput.value;
        if (matchIndicator) checkPasswordMatch(password, confirmPassword, matchIndicator);
        updateSubmitButton();
    });
    
    // Validation du nom d'utilisateur
    usernameInput.addEventListener('input', function() {
        const username = this.value;
        const hint = this.parentElement.querySelector('.input-hint');
        if (hint) validateUsername(username, hint);
        updateSubmitButton();
    });
    
    // Initialiser l'état du bouton
    updateSubmitButton();
    
    console.log('Register form initialized ✅');
}

/**
 * Gère la soumission du formulaire d'inscription
 */
function handleRegisterForm() {
    const registerForm = document.getElementById('registerForm');
    if (!registerForm) return;
    
    registerForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
        const registerBtn = document.querySelector('.register-btn');
        
        // Validation finale
        if (password !== confirmPassword) {
            showError('Die Passwörter stimmen nicht überein');
            return;
        }
        
        if (username.length < 3) {
            showError('Der Benutzername muss mindestens 3 Zeichen lang sein');
            return;
        }
        
        if (password.length < 4) {
            showError('Das Passwort muss mindestens 4 Zeichen lang sein');
            return;
        }
        
        // Afficher l'état de chargement
        setButtonLoading(registerBtn, true);
        
        // Préparer les données
        const userData = {
            username: username,
            password: password,
            confirmPassword: confirmPassword
        };
        
        try {
            // Appel à la fonction d'inscription avec API réelle
            const result = await registerUser(userData);
            
            setButtonLoading(registerBtn, false);
            
            if (result.success) {
                showSuccess(result.message);
                // Redirection après 2 secondes
                setTimeout(() => {
                    window.location.href = 'login2.html';
                }, 2000);
            } else {
                showError(result.message);
            }
        } catch (error) {
            setButtonLoading(registerBtn, false);
            showError('Ein unerwarteter Fehler ist aufgetreten');
            console.error('Registration error:', error);
        }
    });
}

// ================================
// FONCTIONS DE DEBUG
// ================================

/**
 * Teste la connexion au backend
 */
async function testBackendConnection() {
    try {
        console.log('🔗 Test de connexion au backend:', CONFIG.BACKEND_URL);
        
        const response = await fetch(CONFIG.BACKEND_URL + '/health');
        
        if (response.ok) {
            console.log('✅ Backend accessible');
            return true;
        } else {
            console.log('❌ Backend répond mais erreur:', response.status);
            return false;
        }
    } catch (error) {
        console.log('❌ Backend non accessible:', error.message);
        return false;
    }
}

// ================================
// INITIALISATION
// ================================

/**
 * Initialise l'application au chargement de la page
 */
document.addEventListener('DOMContentLoaded', function() {
    console.log('🚀 Initialisation Simon Game App...');
    console.log('📡 Backend URL:', CONFIG.BACKEND_URL);
    console.log('🎯 Endpoints:', CONFIG.API_ENDPOINTS);
    
    // Test de connexion backend (optionnel)
    testBackendConnection();
    
    // Initialiser les animations d'input
    initInputAnimations();
    
    // Initialiser les gestionnaires de formulaires
    handleLoginForm();
    
    // Vérifier si on est sur la page d'inscription
    if (document.getElementById('registerForm')) {
        initRegisterForm();
        handleRegisterForm();
        showPasswordTips();
    }
    
    // Vérifier l'authentification pour les pages protégées
    const protectedPages = ['home.html', 'game.html', 'profile.html'];
    const currentPage = window.location.pathname.split('/').pop();
    
    if (protectedPages.includes(currentPage) && !isUserLoggedIn()) {
        window.location.href = 'login2.html';
    }
    
    // Si sur la page de connexion et déjà connecté, rediriger
    if (currentPage === 'login2.html' && isUserLoggedIn()) {
        window.location.href = 'home.html';
    }
    
    console.log('✅ Simon Game App initialized');
});

// ================================
// FONCTIONS GLOBALES EXPOSÉES
// ================================

// Exposer les fonctions nécessaires globalement
window.togglePassword = togglePassword;
window.logoutUser = logoutUser;
window.getCurrentUser = getCurrentUser;
window.testBackendConnection = testBackendConnection;