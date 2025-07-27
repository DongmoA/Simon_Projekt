const backendUrl = 'http://localhost:8080';

// ----------- REGISTRATION FORM --------------
const registerForm = document.getElementById("registerForm");

if (registerForm) {
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const form = e.target;
    const username = form.username.value.trim();
    const password = form.password.value.trim();
    const repeatPassword = form.repeatPassword.value.trim();

    if (!username || !password || !repeatPassword) {
      return alert("All fields are required.");
    }

    if (password !== repeatPassword) {
      return alert("Passwords do not match.");
    }

    try {
      const res = await fetch(`${backendUrl}/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ username, password })
      });

      if (res.ok) {
        const success = await res.json(); // attend true ou false
        if (success === true) {
          alert("Registration successful! You can now log in.");
          window.location.href = "login.html";
        } else {
          alert("Registration failed: Username already exists.");
        }
      } else {
        alert("Registration failed: " + res.statusText);
      }
    } catch (err) {
      console.error(err);
      alert("Network error during registration.");
    }
  });
}


// ----------- LOGIN FORM --------------
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const form = e.target;
    const username = form.username.value.trim();
    const password = form.password.value.trim();

    if (!username || !password) {
      return alert("Both fields are required.");
    }

    try {
      const res = await fetch(`${backendUrl}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.message && data.message.toLowerCase().includes("successful")) {
          alert("Login successful!");
           // 🟢 Sauvegarde du username
           localStorage.setItem("simonUsername", username);
          window.location.href = "/frontend/SimonGame/html/mode.html";
        } else {
          alert("Login failed: Incorrect username or password.");
        }
      } else {
        alert("Login failed: " + res.statusText);
      }
    } catch (err) {
      console.error(err);
      alert("Network error during login.");
    }
  });
}