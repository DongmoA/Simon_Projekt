CREATE TABLE IF NOT EXISTS objects (
    id INT AUTO_INCREMENT PRIMARY KEY,
    message VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS Players (
    pid INT AUTO_INCREMENT PRIMARY KEY ,
    username   VARCHAR(150) NOT NULL ,
    password VARCHAR(255) NOT NULL 
) ;

/*
CREATE TABLE IF NOT EXISTS Controlers (
    cid INT  PRIMARY KEY ,
    name VARCHAR(150) UNIQUE ,
    Typ VARCHAR(150) NOT NULL ,
    Playersid INT REFERENCES ( Players) FOREIGN KEY 
) ;


CREATE TABLE IF NOT EXISTS  Parties_players(
    gameid INT PRIMARY KEY ,
    Partiesid INT PRIMARY KEY ,
    gameid , Partiesid REFERENCES (Game , Players) FOREIGN KEY 
    
) ;


CREATE TABLE IF NOT EXISTS Game (
    gid INT AUTO_INCREMENT PRIMARY KEY ,
    beginn_at DATE ,
    end_at DATE ,
   
) ;

CREATE TABLE IF NOT EXISTS Parties (
    paid INT AUTO_INCREMENT PRIMARY KEY ,
    int round , 
    sequence VARCHAR (255) ,
) ;
*/