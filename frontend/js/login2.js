// Animation du logo Simon au survol
        document.querySelectorAll('.simon-quarter').forEach(quarter => {
            quarter.addEventListener('mouseenter', function() {
                this.classList.add('active');
                // Animation de pulsation
                setTimeout(() => {
                    this.classList.remove('active');
                }, 300);
            });
        });

        // Animation des particules
        function animateParticles() {
            const particles = document.querySelectorAll('.particle');
            particles.forEach(particle => {
                const randomX = Math.random() * window.innerWidth;
                const randomY = Math.random() * window.innerHeight;
                const randomDelay = Math.random() * 5;
                
                particle.style.left = randomX + 'px';
                particle.style.top = randomY + 'px';
                particle.style.animationDelay = randomDelay + 's';
            });
        }

        // Effet de frappe de touches
        document.querySelectorAll('.game-input').forEach(input => {
            input.addEventListener('input', function() {
                this.parentElement.classList.add('typing');
                clearTimeout(this.typingTimeout);
                this.typingTimeout = setTimeout(() => {
                    this.parentElement.classList.remove('typing');
                }, 500);
            });
        });

        // Initialisation
        document.addEventListener('DOMContentLoaded', function() {
            animateParticles();
            
            // Animation d'entrée
            document.body.classList.add('loaded');
            
            console.log('🎮 Simon Game Interface Loaded');
        });