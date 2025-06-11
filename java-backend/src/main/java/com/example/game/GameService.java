package com.example.game;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import io.vertx.core.AbstractVerticle;
import io.vertx.core.eventbus.EventBus;



public class GameService extends AbstractVerticle  {

    // a Random object to generate random numbers
    Random random = new Random();
   public  List<Integer> sequence = new ArrayList<>() ;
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
   
     public int mapColorToInt(String color) {
           return switch (color.toLowerCase()) {
             case "red" -> 0;
             case "blue" -> 1;
             case "yellow" -> 2;
             case "green" -> 3;
            default -> throw new IllegalArgumentException("Unknown color: " + color);
           };
    }

     
    // sequence contains the generated colors during the game

    // Generates a new random color and appends it to the sequence
    public List<Integer> createSequence() {
        int val = random.nextInt(4); // 0 to 3 
        sequence.add(val);
        return sequence;
    }

    public boolean  checkSequence( int Receivedsequence ,int index) {
        if (sequence.get(index) == Receivedsequence) return true ; 

       // if ( response == true && index = sequence.size()) // send to the backend the user has perfectly execute the sequence also ready to receive the next sequence 
        return false;
    }

     public void reset() {
        sequence.clear();
    }



}
