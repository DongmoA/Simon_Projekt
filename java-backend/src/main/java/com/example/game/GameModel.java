package com.example.game;

public class GameModel {

    public enum GameState {
        WAITING,
        COUNTDOWN,
        PLAYING,
        FINISHED
    }

    public enum PlayerStatus {
        READY,
        WAITING,
        ACTIVE,
        ELIMINATED,
        WINNER
    }

    public static class PlayerState {
        public String username; // ✅ CORRIGÉ : Supprimé 'final' pour permettre la modification
        public int score = 0;
        public PlayerStatus status = PlayerStatus.ACTIVE;
        
        // Nouveaux champs pour le système de lobby
        public int playerId = -1;
        public int avatarId = 1;
        public String controllerId = "";
        public int joinOrder = 0;
        public int totalMoves = 0;
        public String time = "00:00";
        public int round = 0;

        public PlayerState(String username) {
            this.username = username;
        }
        
        public PlayerState(String username, int playerId, int avatarId, String controllerId) {
            this.username = username;
            this.playerId = playerId;
            this.avatarId = avatarId;
            this.controllerId = controllerId;
        }

        public boolean isEliminated() {
            return status == PlayerStatus.ELIMINATED;
        }

        public void eliminate() {
            this.status = PlayerStatus.ELIMINATED;
        }
    }
}
