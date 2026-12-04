// The move between the model page and Beni Run: one camera path and one timeline, used by both.
//
// The model page (beni3d.js) keeps the game (game.js) in a full-window iframe and owns a single
// number p: 0 = the model page as you left it, 1 = the game ready to play. Both pages draw the same
// Beni from the same camera for the same p, so the page can dissolve from one renderer to the other
// in the middle of the move and nothing jumps. Going back plays the same thing in reverse.
//
// Coordinates here are the game's: cm, Beni's wheels on y = 0 at the origin, facing +X.

export const DUR = 1.9;                        // seconds for the whole move, either way
export const SKY = '#cfe5fa';                  // the game's first sky, used until the game reports its own
export const RUNNER_YAW = Math.PI/2 - 0.32;    // which way Beni faces on the track (a little towards the camera)
export const RUNNER_HEAD = 0.45;               // and how far its head is turned to you while it waits

const clamp01 = v => Math.min(1, Math.max(0, v));
const lerp = (a, b, k) => a + (b - a)*k;
const smooth = k => { k = clamp01(k); return k*k*(3 - 2*k); };
const inOut = k => { k = clamp01(k); return k < 0.5 ? 4*k*k*k : 1 - Math.pow(-2*k + 2, 3)/2; };   // slow start, fast middle, slow stop

// where the game's camera sits: Beni stays in the left part of the picture at any window shape
export function runnerCamera(aspect){
  const k = clamp01((1.7 - aspect)/1.2);       // 0 = wide window, 1 = phone held upright
  const cx = lerp(60, 14, k);                  // well back, looking down the track ahead of Beni
  return { pos:[cx, 40, lerp(200, 270, k)], target:[cx, 19, 0], fov:30 };
}

// what each part of the move is doing at p
export function timeline(p){
  return {
    turn: inOut(p/0.40),                       // Beni turns to face along the track and stands up straight
    flat: smooth(p/0.30),                      // the model page's own backdrop, shadow and reflection give way to plain sky
    cam:  inOut((p - 0.16)/0.84),              // the camera pulls back and up: Beni shrinks to its place on the track
    swap: p >= 0.44,                           // from here the game's picture is the one on top
    veil: 1 - smooth((p - 0.50)/0.38),         // how much plain sky still covers the game's world
  };
}

// the camera between the model page's view (from) and the game's (to), e = timeline(p).cam
export function cameraAt(from, to, e){
  const mix = (a, b) => [lerp(a[0], b[0], e), lerp(a[1], b[1], e), lerp(a[2], b[2], e)];
  return { pos:mix(from.pos, to.pos), target:mix(from.target, to.target), fov:lerp(from.fov, to.fov, e) };
}
