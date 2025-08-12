# Simon Goes Multiplayer - Projekt Dokumentation

## 📋 Projektübersicht

**Simon Goes Multiplayer** ist ein innovatives Multiplayer-Gedächtnisspiel, das auf dem klassischen Simon-Spiel basiert. Das Projekt kombiniert Hardware-Controller (ESP32), ein Java-Backend, eine Web-Frontend und MQTT-Kommunikation zu einem vollständigen IoT-Spielsystem.

### 🎯 Projektziele
- Entwicklung eines Multiplayer-Gedächtnisspiels mit Web-Controllern
- Erstellung einer browser-basierten Spielplattform für mehrere Spieler
- Implementierung einer robusten MQTT-basierten Kommunikationsarchitektur
- Erstellung einer skalierbaren Backend-Architektur mit Vert.x
- Entwicklung einer benutzerfreundlichen Web-Oberfläche

## 🏗️ Systemarchitektur

Das System besteht aus mehreren Komponenten, die über MQTT und HTTP kommunizieren:

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Web Controller│    │   Web Controller│    │   Frontend      │
│   (Browser 1)   │    │   (Browser 2)   │    │   (Lobby)       │
└─────────┬───────┘    └─────────┬───────┘    └─────────┬───────┘
          │                      │                      │
          └──────────────────────┼──────────────────────┘
                                 │
                    ┌─────────────▼─────────────┐
                    │      MQTT Broker          │
                    │     (Mosquitto)           │
                    └─────────────┬─────────────┘
                                 │
                    ┌─────────────▼─────────────┐
                    │    Java Backend           │
                    │     (Vert.x)              │
                    └─────────────┬─────────────┘
                                 │
                    ┌─────────────▼─────────────┘
                    │      MariaDB              │
                    │     (Datenbank)           │
                    └───────────────────────────┘
```

## 🚀 Implementierte Funktionalitäten

### ✅ Pflichtfunktionen (User Stories)

#### 1. Spielmechanik und Spiellogik
- **Zufällige Farbsequenzen**: Generierung von zufälligen Farbsequenzen mit steigender Länge
- **Spielrunden**: Jede Runde fügt eine neue Farbe zur Sequenz hinzu
- **Web-Controller-UI**: Synchronisierte Anzeige der Farbsequenzen in allen Browsern
- **Multiplayer-Synchronisation**: Alle Web-Controller erhalten identische Sequenzen

#### 2. Spielereingaben
- **Maus/Touch-Eingabe-Logik**: Erkennung und Verarbeitung von Klicks/Touches auf Farbbuttons
- **Eingabevalidierung**: Überprüfung der gewählten Farben gegen die angezeigte Sequenz
- **Sofortiges Feedback**: Unmittelbare Benachrichtigung bei falschen Eingaben

#### 3. Spielende bei Fehlern
- **Fehlererkennung**: Automatische Erkennung falscher Eingaben
- **Spieler-Eliminierung**: Sofortige Benachrichtigung bei Fehlern
- **Statusaktualisierung**: Aktualisierung des Spielerstatus im Frontend

#### 4. Zeitgesteuerte Spielaktionen
- **Countdown-Implementierung**: Countdown zu Beginn jeder Runde auf dem OLED-Display
- **Timeout-Logik**: Automatische Disqualifikation bei Zeitüberschreitung
- **Leistungsbewertung**: Zeitmessung für jeden Spieler zur Unterscheidung bei gleichen Punktzahlen

#### 5. Datenbankintegration
- **ER-Diagramm**: Vollständig dokumentierte Datenbankstruktur
- **MariaDB-Schema**: Optimierte Tabellen für Spieler, Lobbys und Spielstände
- **JDBC-Integration**: Sichere Datenbankverbindungen mit Prepared Statements

#### 6. Synchrone Spielsteuerung
- **Synchronisationslogik**: Sicherstellung identischer Farbsequenzen für alle Spieler
- **Konsistenzprüfung**: Validierung der Synchronisation zwischen allen Controllern

### ✅ Frontend-Funktionen
- **Benutzerregistrierung**: Vollständiges Registrierungssystem mit Passwort-Hashing
- **Benutzeranmeldung**: Login-System mit Controller-Zuordnung
- **Spielinformationen**: Intuitive Anzeige von Runden, Gewinnern und aktiven Spielern
- **Web-Controller-Erstellung**: Automatische Erstellung von Web-Controllern
- **Spielstart**: Synchronisierter Spielstart für alle Spieler

### ✅ Controller-Funktionen
- **Web-Controller-Initialisierung**: Automatische Registrierung mit Backend
- **Browser-basierter Login**: Spieler können sich über das Frontend anmelden
- **Responsive UI**: Anzeige von Spielername, Punkten und aktueller Runde
- **Multiplayer-Synchronisation**: Alle Web-Controller erhalten identische Spielinformationen

## 🔌 Kommunikationsprotokolle

### MQTT (Message Queuing Telemetry Transport)

#### MQTT-Broker
- **Broker**: Eclipse Mosquitto
- **Ports**: 1883 (Standard), 9001 (WebSocket)
- **Authentifizierung**: Benutzername/Passwort-basiert
- **QoS**: At Least Once (1)

#### MQTT-Topics

##### Globale Spiel-Topics
```
group-53/game/status          - Spielstatus-Updates
group-53/game/sequence        - Farbsequenzen
group-53/game/timer           - Timer-Informationen
group-53/game/results/round   - Runden-Ergebnisse
group-53/game/results/final   - End-Ergebnisse
group-53/game/players/list    - Spielerliste
```

##### Kontroll-Topics
```
group-53/control/game/start   - Spielstart-Signal
group-53/control/game/stop    - Spielstopp-Signal
```

##### Controller-spezifische Topics
```
group-53/controller/{controllerId}/register  - Controller-Registrierung
group-53/controller/{controllerId}/ready     - Controller-Bereitschaft
group-53/controller/{controllerId}/input     - Spielereingaben
group-53/controller/{controllerId}/feedback  - Controller-Feedback
```

#### MQTT-Nachrichtenformat
```json
{
  "controllerId": "player_3jya7i",
  "ready": true,
  "timestamp": 1640995200000,
  "data": {
    "playerId": 123,
    "username": "Spieler1"
  }
}
```

### HTTP REST API

#### Basis-URL
```
http://localhost:8080/api
```

#### Authentifizierung
- **Passwort-Hashing**: BCrypt für sichere Passwort-Speicherung
- **Session-Management**: JWT-basierte Authentifizierung
- **CORS**: Vollständige CORS-Unterstützung für Frontend-Integration

#### API-Endpunkte

##### Benutzerverwaltung
```
POST   /api/register              - Benutzerregistrierung
POST   /api/login                 - Benutzeranmeldung
GET    /api/player/:playerId      - Spielerprofil abrufen
PUT    /api/player/username       - Benutzername aktualisieren
PUT    /api/player/avatar         - Avatar aktualisieren
GET    /api/avatars/:avatarId     - Avatar abrufen
GET    /api/avatars               - Alle Avatare auflisten
```

##### Session-Management
```
POST   /api/session/join          - Session beitreten
GET    /api/session/info          - Session-Informationen
PUT    /api/session/ready         - Spieler bereit markieren
POST   /api/session/leave         - Session verlassen
GET    /api/controller/register   - Verfügbare Controller
GET    /api/controller/ready      - Bereite Controller
GET    /api/controller/check/:id  - Controller-Verfügbarkeit prüfen
```

##### Spielsteuerung
```
POST   /api/game/start            - Spiel starten
GET    /api/game/controller-data  - Controller-Daten für Lobby
POST   /api/controller/disconnect - Controller-Disconnect
```

#### API-Antwortformate
```json
{
  "success": true,
  "data": {
    "playerId": 123,
    "username": "Spieler1",
    "avatar": 1
  },
  "message": "Benutzer erfolgreich registriert"
}
```

## 🗄️ Datenbankstruktur

### ER-Diagramm

![Entity Relationship Model](./erm.jpeg)

Das ER-Diagramm zeigt die Beziehungen zwischen den Hauptentitäten des Systems:
- **Players**: Spielerdaten mit Authentifizierung
- **lobby**: Spielesitzungen und Lobby-Verwaltung  
- **lobby_players**: Verknüpfungstabelle für Spieler in Lobbys mit detaillierten Spielstatistiken

#### Textuelle Darstellung der Beziehungen
```
┌─────────────┐    ┌─────────────────┐    ┌─────────────┐
│   Players   │    │   lobby_players │    │    lobby    │
├─────────────┤    ├─────────────────┤    ├─────────────┤
│ PID (PK)    │◄───┤ lobby_id (FK)   │◄───┤ Lobby_id   │
│ username    │    │ player_id (FK)  │    │ Lobby_name │
│ password    │    │ join_order      │    │ total_players│
│ avatar      │    │ final_position  │    │ winner_id   │
└─────────────┘    │ elimination_round│    │ rounds_completed│
                   │ total_score     │    └─────────────┘
                   │ joined_at       │
                   │ eliminated_at   │
                   │ created_at      │
                   │ ended_at        │
                   │ started_at      │
                   │ duration_seconds│
                   └─────────────────┘
```

### Tabellenschema

#### Players
```sql
CREATE TABLE Players (
    PID INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(150) NOT NULL,
    password VARCHAR(255) NOT NULL,
    avatar INT DEFAULT 1
);
```

#### lobby
```sql
CREATE TABLE lobby (
    Lobby_id INT(11) NOT NULL AUTO_INCREMENT,
    Lobby_name VARCHAR(100) COLLATE utf8mb4_uca1400_ai_ci DEFAULT NULL,
    total_players INT(11) NOT NULL,
    winner_id INT(11) DEFAULT NULL,
    rounds_completed INT(11) DEFAULT 0,
    PRIMARY KEY (Lobby_id)
);
```

#### lobby_players
```sql
CREATE TABLE lobby_players (
    lobby_id INT(11) NOT NULL,
    player_id INT(11) NOT NULL,
    join_order INT(11) NOT NULL,
    final_position INT(11) NOT NULL,
    elimination_round INT(11) DEFAULT NULL,
    total_score INT(11) DEFAULT 0,
    joined_at TIMESTAMP NULL DEFAULT current_timestamp(),
    eliminated_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT current_timestamp(),
    ended_at TIMESTAMP NULL DEFAULT NULL,
    started_at TIMESTAMP NULL DEFAULT NULL,
    duration_seconds INT(11) DEFAULT NULL,
    PRIMARY KEY (lobby_id, player_id),
    CONSTRAINT fk_lobby FOREIGN KEY (lobby_id) REFERENCES lobby(Lobby_id)
);
```

## 🎮 Web-Controller

### Technologie
- **Browser-basiert**: Funktioniert auf allen modernen Browsern
- **Responsive Design**: Optimiert für Desktop, Tablet und Mobile
- **MQTT.js**: MQTT-Client für Browser-basierte Kommunikation
- **WebSocket**: Echtzeit-Kommunikation mit dem Backend

### Funktionen
- **Automatische Registrierung**: Controller meldet sich beim Start beim Backend
- **Spieler-Login**: Spieler können sich über das Frontend anmelden
- **Farbsequenz-Anzeige**: Visuelle Darstellung der Spielsequenzen
- **Touch/Maus-Input**: Erkennung von Spielereingaben über Klicks/Touches
- **MQTT-Kommunikation**: Echtzeit-Datenaustausch mit Backend
- **Multiplayer-Synchronisation**: Alle Controller erhalten identische Spielinformationen

### Browser-Unterstützung
- **Chrome/Edge**: Vollständige Unterstützung
- **Firefox**: Vollständige Unterstützung
- **Safari**: Vollständige Unterstützung
- **Mobile Browser**: Responsive Design für Touch-Geräte

## 🌐 Web-Frontend

### Technologien
- **HTML5**: Semantische Struktur
- **CSS3**: Responsive Design mit Bootstrap
- **JavaScript**: ES6+ mit modernen APIs
- **Bootstrap**: UI-Framework für responsive Design

### Komponenten
- **Lobby-System**: Spielerverwaltung und Spielstart
- **Registrierung/Login**: Benutzerverwaltung
- **Web-Controller**: Browser-basierter Controller
- **Spielstatus**: Live-Updates über WebSocket/MQTT

### Web-Controller
- **MQTT.js**: MQTT-Client für Browser
- **Responsive Design**: Funktioniert auf allen Geräten
- **Echtzeit-Updates**: Sofortige Synchronisation mit Hardware-Controllern
- **Spielintegration**: Vollständige Integration in das Spielsystem

## 🐳 Deployment und Infrastruktur

### Docker-Container
- **mosquitto**: MQTT-Broker
- **mariadb**: Datenbank
- **java-backend**: Vert.x Backend
- **nginx-frontend**: Frontend-Server
- **nginx-web-controller**: Web-Controller-Server
- **phpmyadmin**: Datenbank-Verwaltung

### Umgebungsvariablen
```bash
MQTT_USERNAME=your_mqtt_username
MQTT_PASSWORD=your_mqtt_password
DB_USER=user
DB_PASSWORD=userpassword
DB_ROOT_PASSWORD=rootpassword
DB_NAME=simon_game
DB_HOST=mariadb
DB_PORT=3306
MQTT_BROKER_URL=mosquitto
MQTT_BROKER_PORT=1883
MQTT_MESSAGE_PREFIX=group-53/
```

### Ports
| Service | Port | URL |
|---------|------|-----|
| Frontend | 80 | http://localhost |
| Web-Controller | 81 | http://localhost:81 |
| phpMyAdmin | 8081 | http://localhost:8081 |
| Backend | 8080 | http://localhost:8080/api |
| MariaDB | 3306 | Intern |
| Mosquitto | 1883/9001 | Intern |

## 🚀 Installation und Start

### Voraussetzungen
- Linux-basiertes Betriebssystem (Ubuntu empfohlen)
- Docker und Docker Compose
- Git

### Installation
```bash
# Repository klonen
git clone <your-repository-url>
cd group-53

# Umgebungsvariablen konfigurieren
cp .env.example .env
# .env-Datei bearbeiten

# Projekt starten
docker compose up --build --watch
```

### Projekt stoppen
```bash
# Ausführung anhalten
docker compose down

# Alles bereinigen
docker system prune -a --volumes --force
```

## 🧪 Testing

### API-Tests
- **Postman**: REST API-Tests
- **cURL**: Kommandozeilen-Tests
- **Swagger**: API-Dokumentation (optional)

### MQTT-Tests
- **MQTT Explorer**: Topic-Überwachung
- **mosquitto_pub/sub**: Kommandozeilen-Tests
- **Web-Controller**: Browser-basierte Tests

### Web-Controller-Tests
- **Browser-Entwicklertools**: Debug-Ausgaben und Netzwerk-Monitoring
- **MQTT-Client-Tests**: Überprüfung der MQTT-Verbindungen
- **Responsive Design Tests**: Funktionalität auf verschiedenen Bildschirmgrößen

## 🔧 Wartung und Troubleshooting

### Häufige Probleme
1. **Datenbankverbindung**: Überprüfen der Umgebungsvariablen
2. **MQTT-Verbindung**: Firewall-Einstellungen prüfen
3. **Build-Probleme**: Docker-Versionen überprüfen
4. **Web-Controller-Probleme**: Browser-Cache leeren, MQTT-Verbindung prüfen

### Logs
- **Backend**: Docker-Logs des java-backend Containers
- **MQTT**: Mosquitto-Logs
- **Datenbank**: MariaDB-Logs
- **Frontend**: Browser-Entwicklertools

## 📚 Zusätzliche Ressourcen

### Dokumentation
- [Project Introduction](./doc/Project-Introduction.md)
- [User Stories](./doc/User-Stories.md)
- [Explanation](./doc/Explanation.md)
- [Debugging Guide](./doc/Debugging-IntelliJ.md)

### Externe Links
- [Vert.x Dokumentation](https://vertx.io/docs/)
- [MQTT Spezifikation](https://mqtt.org/specification/)
- [ESP32 Dokumentation](https://docs.espressif.com/projects/esp-idf/)
- [Bootstrap Dokumentation](https://getbootstrap.com/docs/)

## 🤝 Beitragen

### Entwicklungsumgebung
1. Repository forken
2. Feature-Branch erstellen
3. Änderungen implementieren
4. Tests schreiben
5. Pull Request erstellen

### Code-Standards
- **Java**: Google Java Style Guide
- **JavaScript**: ESLint mit Standard-Konfiguration
- **SQL**: MySQL/MariaDB Best Practices
- **MQTT**: Standard MQTT 3.1.1

## 📄 Lizenz

Dieses Projekt ist Teil des Informatik-Projekts "Simon Goes Multiplayer" an der THM (Technische Hochschule Mittelhessen) im Sommersemester 2025.

## 👥 Team

**Gruppe 53** - Simon Goes Multiplayer
- Entwickelt im Rahmen des Informatik-Projekts
- THM - Technische Hochschule Mittelhessen
- Sommersemester 2025

---

**Letzte Aktualisierung**: Dezember 2024
**Version**: 1.0.0
**Status**: Produktionsbereit
