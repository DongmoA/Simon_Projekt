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
        public final String username;
        public int score = 0;
        public PlayerStatus status = PlayerStatus.ACTIVE;
        public int avatarId = 1;

        public PlayerState(String username) {
            this.username = username;
        }

        public boolean isEliminated() {
            return status == PlayerStatus.ELIMINATED;
        }

        public void eliminate() {
            this.status = PlayerStatus.ELIMINATED;
        }
    }
}
