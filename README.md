# Picky Eaters

A small two-player web game you play with your face. Two little animals each get a bowl of noodles, and whoever eats the most in 30 seconds wins. Made for Shared Minds (ITP) as my final project.

**Play:** https://olibiabi.github.io/picky-eaters/

## How to play

1. **Dress up** your animal: bunny, kitty, puppy or bear, with a fur colour and a pattern.
2. **Rank 7 toppings** from favourite to least favourite in 15 seconds. Be honest, your ranking stays secret.
3. **Eat.**
   - **Chew** (open and close your mouth) to slurp a bite.
   - **Shake your head** to fling a topping off your noodles into the other bowl.
   - **Press 1–7** (or click the tray) to throw that topping into the other bowl.
   - Eating one of your **top 2** gives you a 1-second shield. Eating one of your **bottom 3** slows you down for 2.5 seconds.

You can play against a computer animal, or 1 v 1 online with a friend on another computer (one makes a room, the other joins with its 4-letter code). Keyboard works too: J to chew, K to shake.

## How it works

- **Face tracking:** MediaPipe Face Landmarker in the browser (mouth open, eyes closed, head shake). The camera shows up only as a small two-colour print, never a sharp photo.
- **Art:** the animals, bowl, toppings and background were generated with an image model in a picture-book, coloured-pencil style. Every animal comes in 4 faces (calm, chomping, happy, yuck), and the game switches between them to follow your real face. The pictures are packed into one atlas per animal and pattern in `art/sprites/atlas`.
- **Online:** Firebase Realtime Database rooms with anonymous sign-in.

Plain HTML and JavaScript with p5.js. Open `index.html` through any static server.
