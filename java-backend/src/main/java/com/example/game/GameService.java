package com.example.game;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import io.vertx.core.AbstractVerticle;
import io.vertx.core.eventbus.EventBus;



public class GameService extends AbstractVerticle  {

    // a Random object to generate random numbers
    Random random = new Random();
    List<Integer> sequence = new ArrayList<>() ;
    public GameService () {

    }


        @Override
    public void start() {
        EventBus eventBus = vertx.eventBus();

        // Enregistrement du consommateur dans start()
        eventBus.consumer("news.sports", message -> {
            System.out.println("Reçu depuis le frontend: " + message.body());
        });

        
    }
    

    /*
     * The representation of colors in the Simon game are numbers:
     * red    -> 0
     * blue   -> 1
     * yellow -> 2
     * green  -> 3
     */
   

    
     
    // sequence contains the generated colors during the game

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
