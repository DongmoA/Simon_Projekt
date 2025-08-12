CREATE TABLE IF NOT EXISTS objects (
    id INT AUTO_INCREMENT PRIMARY KEY,
    message VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS Players (
    PID INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(150) NOT NULL,
    password VARCHAR(255) NOT NULL,
    avatar INT DEFAULT 1
);

-- Mettre à jour les joueurs existants qui ont avatar = NULL
UPDATE Players SET avatar = 1 WHERE avatar IS NULL;

 

-- TABLE: Controllers (web, rfid, button, etc.)
CREATE TABLE IF NOT EXISTS controllers (
    controller_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE, -- e.g., Webcontroller, RFID1, BTN1
    type VARCHAR(50) NOT NULL -- e.g., 'web', 'rfid', 'button'
);

-- TABLE: Link between Player and Controller
CREATE TABLE IF NOT EXISTS player_controllers (
    player_id INT PRIMARY KEY,
    controller_id INT UNIQUE, -- A controller can only be assigned to one player at a time
    FOREIGN KEY (player_id) REFERENCES Players(PID),
    FOREIGN KEY (controller_id) REFERENCES controllers(controller_id)
);

-- TABLE: Game sessions
CREATE TABLE IF NOT EXISTS games (
    game_id INT AUTO_INCREMENT PRIMARY KEY,
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP NULL
);

-- TABLE: Players participating in games
CREATE TABLE IF NOT EXISTS game_players (
    game_id INT,
    player_id INT,
    score INT DEFAULT 0,
    PRIMARY KEY (game_id, player_id),
    FOREIGN KEY (game_id) REFERENCES games(game_id),
    FOREIGN KEY (player_id) REFERENCES Players(PID)
);

-- TABLE: Rounds per game
CREATE TABLE IF NOT EXISTS rounds (
    round_id INT AUTO_INCREMENT PRIMARY KEY,
    game_id INT,
    round_number INT NOT NULL,
    sequence VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (game_id) REFERENCES games(game_id)
);

-- TABLE: Round results per player
CREATE TABLE IF NOT EXISTS round_results (
    round_id INT,
    player_id INT,
    success BOOLEAN,
    response_time_ms INT,
    PRIMARY KEY (round_id, player_id),
    FOREIGN KEY (round_id) REFERENCES rounds(round_id),
    FOREIGN KEY (player_id) REFERENCES Players(PID)
);