CREATE TABLE IF NOT EXISTS objects (
    id INT AUTO_INCREMENT PRIMARY KEY,
    message VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS Players (
    PID INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(150) NOT NULL,
    password VARCHAR(255) NOT NULL,
    avatar INT DEFAULT NULL
);

-- Table : Controllers - Links controllers to players (1 controller = 1 player, 1 player = multiple controllers)
CREATE TABLE IF NOT EXISTS controllers (
    controller_id VARCHAR(255) PRIMARY KEY,
    player_id INT NOT NULL,
    CONSTRAINT fk_controllers_player 
        FOREIGN KEY (player_id) REFERENCES Players(PID) 
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- Table : Lobby
CREATE TABLE Lobby (
    Lobby_id INT(11) NOT NULL AUTO_INCREMENT,
    Lobby_name VARCHAR(100) DEFAULT NULL,
    total_players INT(11) NOT NULL,
    winner_id INT(11) DEFAULT NULL,
    rounds_completed INT(11) DEFAULT 0,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP NULL DEFAULT NULL,
    started_at TIMESTAMP NULL DEFAULT NULL,
    duration_seconds INT(11) DEFAULT NULL,
    PRIMARY KEY (Lobby_id),
    KEY winner_id (winner_id),
    CONSTRAINT Lobby_ibfk_1 FOREIGN KEY (winner_id) 
        REFERENCES Players (pid) ON DELETE SET NULL
) ;

-- Table : lobby_players
CREATE TABLE lobby_players (
    lobby_id INT(11) NOT NULL,
    player_id INT(11) NOT NULL,
    join_order INT(11) NOT NULL,
    final_position INT(11) NOT NULL,
    elimination_round INT(11) DEFAULT NULL,
    total_score INT(11) DEFAULT 0,
    joined_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    eliminated_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (lobby_id, player_id),
    KEY idx_lobby_players_player (player_id),
    KEY idx_lobby_players_position (final_position),
    KEY idx_lobby_players_score (total_score),
    CONSTRAINT lobby_players_ibfk_1 FOREIGN KEY (lobby_id) 
        REFERENCES Lobby (Lobby_id) ON DELETE CASCADE,
    CONSTRAINT lobby_players_ibfk_2 FOREIGN KEY (player_id) 
        REFERENCES Players (pid) ON DELETE CASCADE,
    CONSTRAINT chk_join_order_positive CHECK (join_order > 0),
    CONSTRAINT chk_final_position_positive CHECK (final_position > 0)
) ;
