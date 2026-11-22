# Beni 3D

An interactive 3D model of **Beni**, the small two-wheeled robot by Mondo Robotics, drawn entirely
in code with Three.js. There is no downloaded mesh: every part is built from shapes at run time.
The same model stars in **Beni Run**, an endless-runner game.

**Open it:** <https://vinaybothra.github.io/beni-3d-web/> ·
**Play the game:** <https://vinaybothra.github.io/beni-3d-web/game.html>

## The model

Leave it alone and it lives by itself: it looks around, wiggles, dozes off, gets lonely and perks
up when you come back. Its eyes are the robot's 14 lights and change with its mood.

- **Move the pointer over the page** and it notices you and watches you. A tap on the head is a pat.
- **Tap a part:** head, ears (wobble), wheels (spin), legs (jump), body (wiggle).
- **Drag** to turn it, **scroll or pinch** to zoom. Let go and it glides back.
- **Keyboard:** Space jump · F back flip · hold F and press an arrow key to flip that way ·
  ↓ crouch · ← → look · E ears · B blink.
- **Alive / Asleep** folds it down and switches everything off. **Personality** turns the
  living-by-itself part off while leaving the taps and keys.
- **Speaker** turns its sounds on. **Mic** lets it react to noises around you, such as a clap. Only a
  loudness number is used; nothing is recorded or sent anywhere.
- **Flip curve** opens a small graph where you shape how a flip is timed.
- White or black Beni, a gloss finish, and colour palettes down the right-hand side.

## The game

- **↑, Space or tap** to jump. Hold for a full jump, let go early for a short one.
- **↓** (or tap the lower part of the screen) to crouch under the tall bars and the flying balls.
- It gets faster as the score grows. The surface changes every 250 points and the weather every 1000.
- Your best score is kept in your browser.

## How it is made

- **No build step.** Plain JavaScript modules; Three.js is loaded from a CDN.
- **The robot** is procedural geometry on a jointed rig, with two-link leg kinematics so the wheels
  stay planted however it leans, crouches or jumps.
- **The personality** is a small engine of feelings and behaviours that picks what Beni does next.
- **The sounds** are synthesised in the browser; there are no audio files.

| File | What it holds |
|---|---|
| `index.html`, `beni3d.js` | The model page: scene, colours, taps and keys, jumps and flips, floor and reflection |
| `game.html`, `game.js` | Beni Run: rules, obstacles, scenery, weather, scoring |
| `beni-model.js` | The robot itself: geometry, materials, joints, eyes and pose helpers |
| `life.js` | The personality engine |
| `feel.js` | Synthesised sounds |
| `ears.js` | Loudness from the microphone, for the Mic switch |
| `logos.js` | The wordmark on the body and on the game's boards |

## Run it yourself

It is a static site. Serve the folder with any web server and open it, for example:

```bash
python3 -m http.server 8000
```

then go to <http://localhost:8000>. It needs an internet connection for Three.js.

## About

An independent project, not an official Mondo Robotics product. Beni, the Mondo name and the
wordmark belong to Mondo Robotics. The model is built from public photos and published
measurements, so small details are approximate.

## Licence

The code is released under the [MIT licence](LICENSE). The Beni and Mondo names and the wordmark
are not covered by it.
