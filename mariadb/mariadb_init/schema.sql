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

CREATE TABLE IF NOT EXISTS lobby (
    Lobby_id INT(11) NOT NULL AUTO_INCREMENT,
    Lobby_name VARCHAR(100) COLLATE utf8mb4_uca1400_ai_ci DEFAULT NULL,
    total_players INT(11) NOT NULL,
    winner_id INT(11) DEFAULT NULL,
    rounds_completed INT(11) DEFAULT 0,
    PRIMARY KEY (Lobby_id),
    KEY winner_id (winner_id)
) ;



CREATE TABLE IF NOT EXISTS lobby_players (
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
    KEY final_position (final_position),
    KEY total_score (total_score),
    CONSTRAINT fk_lobby FOREIGN KEY (lobby_id) REFERENCES lobby (Lobby_id)
) ;