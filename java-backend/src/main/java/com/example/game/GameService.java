package com.example.game;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

public class GameService {

    // a Random object to generate random numbers
    Random random = new Random();

    /*
     * The representation of colors in the Simon game are numbers:
     * red    -> 0
     * blue   -> 1
     * yellow -> 2
     * green  -> 3
     */

    // sequence contains the generated colors during the game
    List<Integer> sequence = new ArrayList<>();

    // Generates a new random color and appends it to the sequence
    public List<Integer> createSequence() {
        int val = random.nextInt(4); // 0 to 3 
        sequence.add(val);
        return sequence;
    }

     public void reset() {
        sequence.clear();
    }

    
}
