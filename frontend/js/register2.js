
        // Animation séquentielle du logo Simon
        let currentQuarter = 0;
        const quarters = document.querySelectorAll('.simon-quarter');
        
        function animateSequence() {
            quarters.forEach(q => q.classList.remove('active'));
            quarters[currentQuarter].classList.add('active');
            currentQuarter = (currentQuarter + 1) % quarters.length;
        }
        
        setInterval(animateSequence, 800);

        // Animation des particules avec trajectoires
        function enhancedParticleAnimation() {
            const particles = document.querySelectorAll('.particle');
            particles.forEach((particle, index) => {
                const randomX = Math.random() * window.innerWidth;
                const randomY = Math.random() * window.innerHeight;
                const randomDelay = Math.random() * 8;
                const randomDuration = 6 + Math.random() * 4;
                
                particle.style.left = randomX + 'px';
                particle.style.top = randomY + 'px';
                particle.style.animationDelay = randomDelay + 's';
                particle.style.animationDuration = randomDuration + 's';
            });
        }

        // Code Matrix rain effect
        function updateCodeRain() {
            const codeLines = document.querySelectorAll('.code-line');
            codeLines.forEach(line => {
                const newCode = Array.from({length: 8}, () => Math.random() > 0.5 ? '1' : '0').join('');
                line.textContent = newCode;
            });
        }

        setInterval(updateCodeRain, 2000);

        // Progression du formulaire
        function updateFormProgress() {
            const username = document.getElementById('username').value;
            const password = document.getElementById('password').value;
            const confirmPassword = document.getElementById('confirmPassword').value;
            
            const steps = document.querySelectorAll('.progress-step');
            
            // Reset all steps
            steps.forEach(step => step.classList.remove('completed', 'active'));
            
            if (username.length >= 3) {
                steps[0].classList.add('completed');
                if (password.length >= 4) {
                    steps[1].classList.add('completed');
                    if (confirmPassword && password === confirmPassword) {
                        steps[2].classList.add('completed');
                    } else {
                        steps[2].classList.add('active');
                    }
                } else {
                    steps[1].classList.add('active');
                }
            } else {
                steps[0].classList.add('active');
            }
            
            // Update XP bar
            let progress = 0;
            if (username.length >= 3) progress += 33;
            if (password.length >= 4) progress += 33;
            if (confirmPassword && password === confirmPassword) progress += 34;
            
            document.getElementById('registrationProgress').style.width = progress + '%';
        }

        // Validation en temps réel améliorée
        document.getElementById('username').addEventListener('input', function() {
            const status = document.getElementById('usernameStatus');
            const statusIcon = status.querySelector('.status-icon');
            const statusText = status.querySelector('.status-text');
            
            if (this.value.length === 0) {
                statusIcon.textContent = '○';
                statusText.textContent = '3-15 Zeichen';
                status.className = 'input-status';
            } else if (this.value.length < 3) {
                statusIcon.textContent = '✗';
                statusText.textContent = 'Zu kurz';
                status.className = 'input-status weak';
            } else if (this.value.length <= 15) {
                statusIcon.textContent = '✓';
                statusText.textContent = 'Verfügbar';
                status.className = 'input-status strong';
            } else {
                statusIcon.textContent = '✗';
                statusText.textContent = 'Zu lang';
                status.className = 'input-status weak';
            }
            
            updateFormProgress();
        });

        document.getElementById('password').addEventListener('input', function() {
            // Logique de validation existante + mise à jour de l'affichage
            updateFormProgress();
        });

        document.getElementById('confirmPassword').addEventListener('input', function() {
            const matchDiv = document.getElementById('passwordMatch');
            const matchIcon = matchDiv.querySelector('.match-icon');
            const matchText = matchDiv.querySelector('.match-text');
            const password = document.getElementById('password').value;
            
            if (this.value === '') {
                matchIcon.textContent = '○';
                matchText.textContent = 'Passwort wiederholen';
                matchDiv.className = 'password-match';
            } else if (this.value === password) {
                matchIcon.textContent = '✓';
                matchText.textContent = 'Passwörter stimmen überein';
                matchDiv.className = 'password-match match';
            } else {
                matchIcon.textContent = '✗';
                matchText.textContent = 'Stimmen nicht überein';
                matchDiv.className = 'password-match no-match';
            }
            
            updateFormProgress();
        });

        // Achievement notification
        function showAchievement() {
            const popup = document.getElementById('achievementPopup');
            popup.classList.add('show');
            
            setTimeout(() => {
                popup.classList.remove('show');
            }, 4000);
        }

        // Initialisation
        document.addEventListener('DOMContentLoaded', function() {
            enhancedParticleAnimation();
            document.body.classList.add('loaded');
            updateFormProgress();
            
            console.log('🎮 Simon Game Registration Interface Loaded');
        });

        // Override register success to show achievement
        const originalRegisterUser = window.registerUser;
        if (originalRegisterUser) {
            window.registerUser = async function(userData) {
                const result = await originalRegisterUser(userData);
                if (result.success) {
                    showAchievement();
                }
                return result;
            };
        }
    