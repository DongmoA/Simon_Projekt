// Configuration simple et efficace pour Docker multi-machine
const CONFIG = {
    // Configuration automatique du BACKEND_URL
    BACKEND_URL: (() => {
        const hostname = window.location.hostname;
        const port = 8080;
        
        console.log('🌐 Détection automatique de l\'environnement:');
        console.log('📍 Hostname détecté:', hostname);
        
        // SOLUTION SIMPLE: Toujours utiliser le hostname de la page, même pour localhost
        // Cela fonctionne parce que si quelqu'un accède à http://192.168.1.100/
        // alors window.location.hostname sera 192.168.1.100
        const backendUrl = `http://${hostname}:${port}`;
        
        if (hostname === 'localhost' || hostname === '127.0.0.1') {
            console.log('🏠 Environnement local détecté');
            console.log('⚠️ ATTENTION: Si vous utilisez Docker, accédez plutôt via l\'IP de votre machine');
            console.log('💡 Exemple: http://192.168.1.XXX/ au lieu de http://localhost/');
        } else {
            console.log('🌍 Environnement réseau détecté');
        }
        
        return backendUrl;
    })(),
    
    API_ENDPOINTS: {
        register: '/api/register',
        login: '/api/login',
        updateUsername: '/api/player/username',
        updateAvatar: '/api/player/avatar',
        getProfile: '/api/player',
        getAvatars: '/api/avatars',
        getAvatar: '/api/avatars'
    },
    
    MQTT_BROKER: 'ws://iti-mqtt.mni.thm.de:9001',
    
    STORAGE_KEYS: {
        USER: 'simon_user',
        REMEMBER_ME: 'simon_remember',
        SETTINGS: 'simon_settings'
    },
    
    AVATARS: {
        COUNT: 9,
        PATH: '/avatars/',
        EXTENSION: '.jpeg'
    }
};

// Debug: Afficher la configuration détectée
console.log('🔧 === CONFIGURATION RÉSEAU ===');
console.log('🌐 BACKEND_URL configuré:', CONFIG.BACKEND_URL);
console.log('📍 Window location:', window.location.href);
console.log('🔧 === FIN CONFIGURATION ===');

// Instructions pour l'utilisateur
if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    console.log('📋 === INSTRUCTIONS DOCKER ===');
    console.log('🐳 Vous utilisez localhost avec Docker ?');
    console.log('💡 Pour que ça marche sur plusieurs machines :');
    console.log('   1. Trouvez votre IP: hostname -I');
    console.log('   2. Accédez via: http://VOTRE-IP/ au lieu de http://localhost/');
    console.log('   3. Les autres machines pourront aussi accéder via http://VOTRE-IP/');
    console.log('📋 === FIN INSTRUCTIONS ===');
}