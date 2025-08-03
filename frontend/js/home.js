class HomeManager {
    constructor() {
        this.selectedAvatarId = 1;
        this.currentUserProfile = null;
        this.isLoading = false;
        this.availableAvatars = []; // Nouveau: stockage des avatars récupérés
        
        this.init();
    }

    /**
     * Initialisation de la page
     */
    async init() {
        this.showLoading(true);
        
        // Debug: Afficher tout le contenu du localStorage
        this.debugLocalStorage();
        
        // Vérifier si l'utilisateur est connecté
        const user = this.getCurrentUser();
        if (!user) {
            this.redirectToLogin();
            return;
        }

        // Charger le profil utilisateur
        await this.loadUserProfile();
        
        // Initialiser les event listeners
        this.initEventListeners();
        
        // Charger les avatars depuis l'API - NOUVEAU
        await this.loadAvailableAvatars();
        
        // Animer les particules
        this.animateParticles();
        
        this.showLoading(false);
        this.showHome();
    }

    /**
     * NOUVEAU: Charger les avatars disponibles depuis l'API
     */
    async loadAvailableAvatars() {
    try {
        console.log('📡 Chargement des avatars depuis l\'API...');
        console.log('🔗 URL complète:', `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getAvatars}`);
        
        const response = await fetch(`${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getAvatars}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        console.log('📡 Response status avatars:', response.status);

        if (response.ok) {
            const avatarsData = await response.json();
            console.log('✅ Avatars récupérés:', avatarsData);
            
            // Le backend retourne: { "avatars": [...], "count": 9 }
            this.availableAvatars = avatarsData.avatars || [];
            
            console.log('📦 Avatars stockés:', this.availableAvatars);
        } else {
            throw new Error(`Erreur ${response.status}: ${response.statusText}`);
        }
        
    } catch (error) {
        console.error('❌ Erreur lors du chargement des avatars:', error);
        
        // Fallback: utiliser la logique statique
        console.log('🔄 Utilisation du fallback statique pour les avatars');
        this.generateStaticAvatars();
    }
}


    /**
     * NOUVEAU: Générer les avatars en mode fallback statique
     */
   generateStaticAvatars() {
    this.availableAvatars = [];
    for (let i = 1; i <= CONFIG.AVATARS.COUNT; i++) {
        this.availableAvatars.push({
            id: i,
            name: `Avatar ${i}`,
            url: `${CONFIG.API_ENDPOINTS.getAvatar}/${i}` // Juste le chemin relatif
        });
    }
    console.log('📦 Avatars statiques générés:', this.availableAvatars);
}

    /**
     * Debug du localStorage
     */
    debugLocalStorage() {
        console.log('🔍 === DEBUG LOCALSTORAGE ===');
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            const value = localStorage.getItem(key);
            console.log(`📦 ${key}:`, value);
        }
        console.log('🔍 === FIN DEBUG ===');
    }

    /**
     * Récupérer l'utilisateur actuel depuis le localStorage
     */
    getCurrentUser() {
        try {
            const userJson = localStorage.getItem(CONFIG.STORAGE_KEYS.USER);
            if (!userJson) {
                console.log('❌ Aucune donnée utilisateur dans localStorage');
                return null;
            }
            
            const user = JSON.parse(userJson);
            console.log('✅ User data from localStorage:', JSON.stringify(user, null, 2));
            
            // Vérifier si on a un playerId ou si on peut l'extraire des userInfo
            if (user.userInfo && user.userInfo.playerId) {
                user.playerId = user.userInfo.playerId;
                console.log('📍 PlayerId found in userInfo:', user.playerId);
            } else if (user.userInfo && user.userInfo.PID) {
                user.playerId = user.userInfo.PID;
                console.log('📍 PlayerId found as PID:', user.playerId);
            } else if (!user.playerId) {
                console.log('⚠️ No playerId found in user data');
            } else {
                console.log('📍 PlayerId already present:', user.playerId);
            }
            
            return user;
        } catch (error) {
            console.error('❌ Erreur lors de la récupération de l\'utilisateur:', error);
            return null;
        }
    }

    /**
     * Charger le profil utilisateur depuis l'API
     */
    async loadUserProfile() {
        try {
            const user = this.getCurrentUser();
            if (!user) {
                throw new Error('Aucun utilisateur connecté');
            }

            console.log('🔍 Tentative de chargement du profil pour:', user.username);

            // La route backend est GET /api/player/{playerId}
            // Donc on a besoin du playerId
            if (!user.playerId) {
                console.log('⚠️ Pas de playerId disponible');
                // Pas de route pour chercher par username, donc on utilisera les données locales
                this.loadLocalUserData();
                return null;
            }

            const profileUrl = `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getProfile}/${user.playerId}`;
            console.log('📡 URL du profil:', profileUrl);

            const response = await fetch(profileUrl, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            console.log('📡 Response status:', response.status);

            if (response.ok) {
                const profileData = await response.json();
                console.log('✅ Profil récupéré:', profileData);
                
                this.currentUserProfile = profileData;
                
                // FORCER la mise à jour de l'interface
                this.updateUserInterface(profileData);
                
                return profileData;
            } else {
                throw new Error(`Erreur ${response.status}: ${response.statusText}`);
            }
            
        } catch (error) {
            console.error('❌ Erreur lors du chargement du profil:', error);
            this.showMessage('Fehler beim Laden des Profils', 'error');
            
            // Utiliser les données locales en fallback
            this.loadLocalUserData();
            return null;
        }
    }

    /**
     * Mettre à jour l'interface avec les données du profil
     */
    updateUserInterface(profile) {
    const userNameElement = document.getElementById('userName');
    const userAvatarElement = document.getElementById('userAvatar');

    console.log('🔄 === MISE À JOUR INTERFACE ===');
    console.log('📦 Profile data:', profile);

    if (profile.username && userNameElement) {
        console.log('📝 Mise à jour du nom:', profile.username);
        userNameElement.textContent = profile.username;
    }

    if (profile.avatar && userAvatarElement) {
        console.log('🖼️ Mise à jour de l\'avatar ID:', profile.avatar);
        this.selectedAvatarId = profile.avatar;
        
        // CORRECTION: Construction explicite de l'URL avatar
        const avatarUrl = `${CONFIG.BACKEND_URL}/api/avatars/${profile.avatar}`;
        console.log('🔗 URL avatar profile générée:', avatarUrl);
        
        userAvatarElement.src = avatarUrl;
        
        // Handler d'erreur détaillé
        userAvatarElement.onerror = function() {
            console.error('❌ ERREUR chargement avatar profile:', this.src);
            this.style.border = '3px solid red';
        };
        
        userAvatarElement.onload = function() {
            console.log('✅ Avatar profile chargé avec succès:', this.src);
        };
        
        // Forcer le rafraîchissement
        userAvatarElement.style.opacity = '0.7';
        setTimeout(() => {
            userAvatarElement.style.opacity = '1';
        }, 100);
    }
    
    console.log('🔄 === FIN MISE À JOUR INTERFACE ===');
}

/**
 * Charger les données utilisateur locales (fallback)
 */
loadLocalUserData() {
    console.log('📁 === CHARGEMENT DONNÉES LOCALES ===');
    
    const user = this.getCurrentUser();
    
    // Utiliser le nom du user connecté
    if (user && user.username) {
        document.getElementById('userName').textContent = user.username;
        console.log('📝 Nom utilisateur local:', user.username);
    } else {
        const savedName = localStorage.getItem('userName');
        if (savedName) {
            document.getElementById('userName').textContent = savedName;
            console.log('📝 Nom sauvegardé:', savedName);
        }
    }

    const savedAvatar = localStorage.getItem('userAvatar');
    if (savedAvatar) {
        // CORRECTION: Construction explicite de l'URL
        const avatarId = savedAvatar.replace('.jpeg', '');
        const avatarUrl = `${CONFIG.BACKEND_URL}/api/avatars/${avatarId}`;
        
        console.log('🖼️ Avatar local ID:', avatarId);
        console.log('🔗 URL avatar local générée:', avatarUrl);
        
        const avatarElement = document.getElementById('userAvatar');
        avatarElement.src = avatarUrl;
        
        avatarElement.onerror = function() {
            console.error('❌ ERREUR chargement avatar local:', this.src);
        };
    }
    
    console.log('📁 === FIN CHARGEMENT DONNÉES LOCALES ===');
}

    /**
     * Charger les données utilisateur locales (fallback)
     */
    loadLocalUserData() {
        const user = this.getCurrentUser();
        
        // Utiliser le nom du user connecté
        if (user && user.username) {
            document.getElementById('userName').textContent = user.username;
        } else {
            const savedName = localStorage.getItem('userName');
            if (savedName) {
                document.getElementById('userName').textContent = savedName;
            }
        }

        const savedAvatar = localStorage.getItem('userAvatar');
        if (savedAvatar) {
            // MODIFIÉ: Utiliser l'URL de l'API backend au lieu du path local
            const avatarId = savedAvatar.replace('.jpeg', '');
            document.getElementById('userAvatar').src = `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getAvatar}/${avatarId}`;
        }
    }

    /**
     * Initialiser tous les event listeners
     */
    initEventListeners() {
        // Avatar container
        document.getElementById('avatarContainer').addEventListener('click', () => this.openAvatarSelector());
        
        // Edit username button
        document.getElementById('editNameBtn').addEventListener('click', () => this.editUserName());
        
        // Game modes
        document.getElementById('soloMode').addEventListener('click', () => this.startSoloMode());
        document.getElementById('multiplayerMode').addEventListener('click', () => this.startMultiplayerMode());
        
        // Logout
        document.getElementById('logoutBtn').addEventListener('click', () => this.logout());
        
        // Avatar popup
        document.getElementById('closeAvatarBtn').addEventListener('click', () => this.closeAvatarSelector());
        document.getElementById('saveAvatarBtn').addEventListener('click', () => this.saveSelectedAvatar());
        
        // Username popup
        document.getElementById('closeUsernameBtn').addEventListener('click', () => this.closeUsernameEdit());
        document.getElementById('cancelUsernameBtn').addEventListener('click', () => this.closeUsernameEdit());
        document.getElementById('saveUsernameBtn').addEventListener('click', () => this.saveUserName());
        
        // Username input enter key
        document.getElementById('newUserName').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.saveUserName();
            }
        });

        // Popup overlays
        document.querySelectorAll('.popup-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    this.closeAllPopups();
                }
            });
        });
    }

    /**
     * MODIFIÉ: Générer la grille d'avatars dynamiquement depuis l'API
     */
   generateAvatarGrid() {
    const avatarsGrid = document.getElementById('avatarsGrid');
    avatarsGrid.innerHTML = '';

    console.log('🎨 === GÉNÉRATION GRILLE AVATARS ===');
    console.log('🔧 CONFIG.BACKEND_URL:', CONFIG.BACKEND_URL);
    console.log('🔧 CONFIG.API_ENDPOINTS.getAvatar:', CONFIG.API_ENDPOINTS.getAvatar);
    console.log('📦 Available avatars:', this.availableAvatars);

    // Vérifier qu'on a des avatars à afficher
    if (!this.availableAvatars || this.availableAvatars.length === 0) {
        console.log('⚠️ Aucun avatar disponible, génération statique');
        this.generateStaticAvatars();
    }

    // Générer les options d'avatar
    this.availableAvatars.forEach(avatar => {
        const avatarOption = document.createElement('div');
        avatarOption.className = 'avatar-option';
        avatarOption.dataset.avatarId = avatar.id;
        
        // CORRECTION CRITIQUE: Construction manuelle et explicite de l'URL
        const avatarImageUrl = `${CONFIG.BACKEND_URL}/api/avatars/${avatar.id}`;
        
        console.log(`🖼️ Avatar ${avatar.id} URL finale:`, avatarImageUrl);
        
        avatarOption.innerHTML = `
            <img src="${avatarImageUrl}" alt="${avatar.name}" onerror="this.style.border='2px solid red'; console.error('❌ Erreur image avatar ${avatar.id}:', this.src);" />
            <div class="selection-check">✓</div>
        `;
        
        avatarOption.addEventListener('click', () => this.selectAvatar(avatar.id));
        avatarsGrid.appendChild(avatarOption);
    });

    console.log('✅ Grille d\'avatars générée avec', this.availableAvatars.length, 'options');
    console.log('🎨 === FIN GÉNÉRATION GRILLE ===');
}

    /**
     * Ouvrir le sélecteur d'avatar
     */
    openAvatarSelector() {
        // NOUVEAU: Générer la grille à l'ouverture pour s'assurer qu'elle est à jour
        this.generateAvatarGrid();
        
        document.getElementById('avatarPopup').classList.add('show');
        
        // Marquer l'avatar actuel comme sélectionné
        this.markSelectedAvatar(this.selectedAvatarId);
    }

    /**
     * Fermer le sélecteur d'avatar
     */
    closeAvatarSelector() {
        document.getElementById('avatarPopup').classList.remove('show');
    }

    /**
     * Sélectionner un avatar
     */
    selectAvatar(avatarId) {
        this.selectedAvatarId = avatarId;
        this.markSelectedAvatar(avatarId);
    }

    /**
     * Marquer visuellement l'avatar sélectionné
     */
    markSelectedAvatar(avatarId) {
        document.querySelectorAll('.avatar-option').forEach(option => {
            option.classList.remove('selected');
        });
        
        const selectedOption = document.querySelector(`[data-avatar-id="${avatarId}"]`);
        if (selectedOption) {
            selectedOption.classList.add('selected');
        }
    }

    /**
     * Sauvegarder l'avatar sélectionné
     */
    async saveSelectedAvatar() {
    if (this.isLoading) return;
    
    this.isLoading = true;
    this.showLoading(true);

    console.log('💾 === SAUVEGARDE AVATAR ===');

    try {
        const user = this.getCurrentUser();
        if (!user) {
            throw new Error('Aucun utilisateur connecté');
        }

        if (!user.playerId) {
            console.log('❌ Pas de playerId disponible');
            this.showMessage('PlayerId manquant. Reconnectez-vous.', 'error');
            return;
        }

        const updateUrl = `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.updateAvatar}`;
        console.log('📡 URL mise à jour:', updateUrl);
        console.log('📦 Données envoyées:', {
            playerId: user.playerId,
            avatarId: this.selectedAvatarId
        });

        const response = await fetch(updateUrl, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                playerId: user.playerId,
                avatarId: this.selectedAvatarId
            })
        });

        if (!response.ok) {
            throw new Error(`Erreur ${response.status}: ${response.statusText}`);
        }

        const result = await response.json();
        console.log('📨 Réponse backend:', result);
        
        const success = result === true || (result.message && result.message.includes("successfully"));
        
        if (success) {
            this.closeAvatarSelector();
            
            // CORRECTION: URL explicite pour l'avatar mis à jour
            const newAvatarUrl = `${CONFIG.BACKEND_URL}/api/avatars/${this.selectedAvatarId}`;
            console.log('🔗 Nouvelle URL avatar:', newAvatarUrl);
            
            const avatarElement = document.getElementById('userAvatar');
            avatarElement.src = newAvatarUrl;
            
            avatarElement.onload = function() {
                console.log('✅ Nouvel avatar chargé:', this.src);
            };
            
            localStorage.setItem('userAvatar', `${this.selectedAvatarId}.jpeg`);
            this.animateAvatarUpdate();
            this.showMessage('Avatar erfolgreich aktualisiert!', 'success');
        } else {
            this.showMessage('Fehler beim Speichern des Avatars', 'error');
        }

    } catch (error) {
        console.error('❌ Erreur sauvegarde avatar:', error);
        this.showMessage('Fehler beim Speichern des Avatars', 'error');
    } finally {
        this.isLoading = false;
        this.showLoading(false);
        console.log('💾 === FIN SAUVEGARDE AVATAR ===');
    }
}

    /**
     * Animation lors de la mise à jour de l'avatar
     */
    animateAvatarUpdate() {
        const avatar = document.getElementById('userAvatar');
        avatar.style.transform = 'scale(1.1)';
        setTimeout(() => {
            avatar.style.transform = 'scale(1)';
        }, 300);
    }

    /**
     * Ouvrir l'éditeur de nom d'utilisateur
     */
    editUserName() {
        const currentName = document.getElementById('userName').textContent;
        document.getElementById('newUserName').value = currentName;
        document.getElementById('usernamePopup').classList.add('show');
        document.getElementById('newUserName').focus();
    }

    /**
     * Fermer l'éditeur de nom d'utilisateur
     */
    closeUsernameEdit() {
        document.getElementById('usernamePopup').classList.remove('show');
    }

    /**
     * Sauvegarder le nouveau nom d'utilisateur
     */
    async saveUserName() {
        if (this.isLoading) return;

        const newName = document.getElementById('newUserName').value.trim();
        
        // Validation
        if (newName.length < 3) {
            this.showMessage('Name muss mindestens 3 Zeichen lang sein!', 'error');
            return;
        }
        
        if (newName.length > 15) {
            this.showMessage('Name darf maximal 15 Zeichen lang sein!', 'error');
            return;
        }

        this.isLoading = true;
        this.showLoading(true);

        try {
            const user = this.getCurrentUser();
            if (!user) {
                throw new Error('Aucun utilisateur connecté');
            }

            console.log('🎯 Début sauvegarde nom utilisateur:', newName);
            console.log('👤 Utilisateur actuel:', user);

            // SOLUTION TEMPORAIRE: Si pas de playerId, on fait juste la mise à jour locale
            if (!user.playerId) {
                console.log('⚠️ Pas de playerId, mise à jour locale seulement');
                this.updateUsernameLocally(newName);
                this.showMessage('Name wurde lokal aktualisiert. Für permanente Speicherung bitte neu anmelden.', 'info');
                return;
            }

            console.log('📡 Envoi de la requête PUT...');
            console.log('🔗 URL:', `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.updateUsername}`);
            console.log('📦 Données:', {
                playerId: user.playerId,
                newUsername: newName
            });

            // La route backend est PUT /api/player/username
            const response = await fetch(`${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.updateUsername}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    playerId: user.playerId,
                    newUsername: newName
                })
            });

            console.log('📡 Réponse status:', response.status);
            console.log('📡 Réponse OK:', response.ok);

            if (!response.ok) {
                throw new Error(`Erreur ${response.status}: ${response.statusText}`);
            }

            const result = await response.json();
            console.log('📨 Réponse reçue:', result);
            
            // CORRECTION: Le backend retourne un objet avec message et newUsername
            // Vérifier si la mise à jour a réussi en regardant le message
            if (result.message && result.message.includes("successfully") || result.newUsername) {
                console.log('✅ Mise à jour réussie');
                this.updateUsernameLocally(newName);
            } else {
                console.log('❌ Mise à jour échouée:', result);
                this.showMessage('Name bereits vergeben oder Spieler nicht gefunden!', 'error');
            }

        } catch (error) {
            console.error('❌ Erreur lors de la sauvegarde du nom:', error);
            this.showMessage('Fehler beim Speichern des Namens', 'error');
        } finally {
            this.isLoading = false;
            this.showLoading(false);
        }
    }

    /**
     * Mettre à jour le nom d'utilisateur localement
     */
    async updateUsernameLocally(newName) {
        try {
            // Fermer le popup d'abord
            this.closeUsernameEdit();
            
            // Mettre à jour immédiatement l'affichage
            document.getElementById('userName').textContent = newName;
            
            // Mettre à jour les données utilisateur locales
            const user = this.getCurrentUser();
            if (user) {
                user.username = newName;
                localStorage.setItem(CONFIG.STORAGE_KEYS.USER, JSON.stringify(user));
            }
            localStorage.setItem('userName', newName);
            
            // Animation de confirmation
            this.animateUsernameUpdate();
            
            // NOUVEAU: Recharger le profil depuis la base de données pour synchroniser
            console.log('🔄 Rechargement du profil depuis la base...');
            const updatedProfile = await this.loadUserProfile();
            
            // FORCER la mise à jour de l'interface avec les nouvelles données
            if (updatedProfile) {
                console.log('✅ Profil rechargé, mise à jour forcée de l\'interface');
                document.getElementById('userName').textContent = updatedProfile.username;
                
                if (updatedProfile.avatar) {
                    this.selectedAvatarId = updatedProfile.avatar;
                    const avatarUrl = `${CONFIG.BACKEND_URL}${CONFIG.API_ENDPOINTS.getAvatar}/${updatedProfile.avatar}`;
                    document.getElementById('userAvatar').src = avatarUrl;
                }
            }
            
            this.showMessage('Name erfolgreich aktualisiert!', 'success');
            
        } catch (error) {
            console.warn('Erreur lors du rechargement du profil:', error);
            this.showMessage('Name aktualisiert, aber Profil konnte nicht neu geladen werden', 'warning');
        }
    }

    /**
     * Animation lors de la mise à jour du nom
     */
    animateUsernameUpdate() {
        const nameElement = document.getElementById('userName');
        nameElement.style.color = '#00ff88';
        setTimeout(() => {
            nameElement.style.color = '#ffffff';
        }, 1000);
    }

    /**
     * Démarrer le mode solo
     */
    startSoloMode() {
        this.animateGameMode('soloMode');
        // Redirection vers le jeu solo
        setTimeout(() => {
            window.location.href = 'solo-game.html';
        }, 300);
    }

    /**
     * Démarrer le mode multijoueur
     */
    startMultiplayerMode() {
        this.animateGameMode('multiplayerMode');
        // Redirection vers le lobby multijoueur
        setTimeout(() => {
            window.location.href = '/lobb.html';
        }, 300);
    }

    /**
     * Animation des modes de jeu
     */
    animateGameMode(modeId) {
        const element = document.getElementById(modeId);
        element.style.transform = 'scale(0.95)';
        setTimeout(() => {
            element.style.transform = 'scale(1)';
        }, 150);
    }

    /**
     * Déconnexion
     */
    logout() {
        if (confirm('Möchten Sie sich wirklich abmelden?')) {
            // Nettoyer le localStorage
            Object.values(CONFIG.STORAGE_KEYS).forEach(key => {
                localStorage.removeItem(key);
            });
            
            // Nettoyer aussi les anciennes clés
            localStorage.removeItem('userName');
            localStorage.removeItem('userAvatar');
            
            // Rediriger vers la page de connexion
            window.location.href = '/login2.html';
        }
    }

    /**
     * Fermer tous les popups
     */
    closeAllPopups() {
        this.closeAvatarSelector();
        this.closeUsernameEdit();
    }

    /**
     * Rediriger vers la page de connexion
     */
    redirectToLogin() {
        window.location.href = '/login2.html';
    }

    /**
     * Afficher/masquer le loading
     */
    showLoading(show) {
        const loadingSpinner = document.getElementById('loadingSpinner');
        loadingSpinner.style.display = show ? 'flex' : 'none';
    }

    /**
     * Afficher la page d'accueil
     */
    showHome() {
        const homeContainer = document.getElementById('homeContainer');
        homeContainer.style.display = 'block';
        document.body.classList.add('loaded');
    }

    /**
     * Afficher un message à l'utilisateur
     */
    showMessage(message, type = 'info') {
        const messageContainer = document.getElementById('messageContainer');
        
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        messageDiv.textContent = message;
        
        messageContainer.appendChild(messageDiv);
        
        // Animation d'apparition
        setTimeout(() => {
            messageDiv.classList.add('show');
        }, 100);
        
        // Suppression automatique après 3 secondes
        setTimeout(() => {
            messageDiv.classList.remove('show');
            setTimeout(() => {
                if (messageContainer.contains(messageDiv)) {
                    messageContainer.removeChild(messageDiv);
                }
            }, 300);
        }, 3000);
    }

    /**
     * Animation des particules
     */
    animateParticles() {
        const particles = document.querySelectorAll('.particle');
        particles.forEach((particle, index) => {
            const delay = index * 0.5;
            particle.style.animationDelay = delay + 's';
        });
    }
}

// Initialisation quand le DOM est chargé
document.addEventListener('DOMContentLoaded', function() {
    console.log('🎮 Initialisation de Simon Game Home');
    new HomeManager();
});