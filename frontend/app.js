
const backendUrl = 'http://localhost:8080';

// ----------- FORMULAIRE D'INSCRIPTION --------------
const registerForm = document.getElementById("registerForm");
if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const username = form.username.value.trim();
    const password = form.password.value.trim();

    if (!username || !password) {
      return alert("Les deux champs sont obligatoires.");
    }

    try {
      const res = await fetch(`${backendUrl}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();
      if (res.ok && data.status === "inscription réussie") {
        alert("Inscription réussie ! Tu peux maintenant te connecter.");
        window.location.href = "index.html";
      } else {
        alert("Erreur lors de l'inscription : " + (data.error || res.statusText));
      }
    } catch (err) {
      console.error(err);
      alert("Erreur réseau lors de l'inscription.");
    }
  });
}

// ----------- FORMULAIRE DE CONNEXION --------------
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const username = form.username.value.trim();
    const password = form.password.value.trim();

    if (!username || !password) {
      return alert("Les deux champs sont obligatoires.");
    }

    try {
      const res = await fetch(`${backendUrl}/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();
      if (res.ok && data.status === "success" && data.userId) {
        localStorage.setItem("userId", data.userId.toString());
        alert("Connexion réussie !");
        window.location.href = "album.html";
      } else {
        alert("Échec de la connexion : " + (data.error || "Identifiants incorrects"));
      }
    } catch (err) {
      console.error(err);
      alert("Erreur réseau lors de la connexion.");
    }
  });
}
