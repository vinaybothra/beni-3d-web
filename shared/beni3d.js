import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBeni, DIM, SCENE } from 'beni-model';   // each version's page maps this to its own robot
import { createLife, EMOJI, MAX_STICK } from './life.js';
import * as feel from './feel.js';
import * as hearing from './ears.js';
import { DUR, SKY, RUNNER_YAW, RUNNER_HEAD, runnerCamera, timeline, cameraAt } from './handoff.js';

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
// a number from the address (test renders): anything that is not a finite number gives the default
const num = (k, def, lo=-Infinity, hi=Infinity) => { const v = Q.has(k) ? +Q.get(k) : def; return Number.isFinite(v) ? clamp(v, lo, hi) : def; };
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // asked for less motion: no self-started tricks, quick moves
// the move into Beni Run and back (see "into Beni Run" below, and handoff.js). The game reads this object.
//   p: 0 = this page, 1 = the game · dir: which way p is going · k: how far Beni has turned to its running pose
const RUN = window.__beniRun = { p:0, dir:0, k:0, on:false, playing:false, ready:false, sky:SKY, start:null, colors:null, gloss:false, sound:false, tick:null, leave:null };
// render on demand: the scene (with shadows) is only redrawn after something changes
let dirty = true;
function invalidate(){ dirty = true; }
let toastT;
function toast(m){ const t=$('toast'); t.textContent=m; t.classList.add('show');
  clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),1400); }
let sayT;
function say(text, heard){ const el=$('say'); el.textContent=text; el.classList.toggle('heard', !!heard); el.classList.add('show');   // what Beni says (or heard)
  clearTimeout(sayT); sayT=setTimeout(()=>el.classList.remove('show'), Math.max(2500, text.length*70)); }

// ---- Scene ------------------------------------------------------------
const scene = new THREE.Scene();
// a little back and low, so Beni stands high on the page with room for the reflection
const HOME_Z = 60, CAM_Y = 7.5;
// on a tall, narrow screen (a phone held upright) the view widens so Beni still fits side to side
const homeFov = () => { const a = innerWidth/innerHeight, FIT = 0.82;
  return a >= FIT ? 42 : THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(21))*FIT/a)); };
const camera = new THREE.PerspectiveCamera(homeFov(), innerWidth/innerHeight, 1, 400);
camera.position.set(0, CAM_Y, HOME_Z);

const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;   // photographic highlight roll-off
renderer.toneMappingExposure = 0.95;
document.body.appendChild(renderer.domElement);
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.setAttribute('aria-label', 'Beni, a small two-wheeled robot, in 3D. Drag to turn it; the buttons and keys make it move.');

// soft studio reflections; key light with shadows, cool rim light from behind
const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(renderer);
scene.environment = pmrem.fromScene(room, 0.04).texture; pmrem.dispose(); room.dispose?.();
scene.add(new THREE.AmbientLight(0xffffff, 0.16));
const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(16,34,30); scene.add(key);
key.castShadow = true;
key.shadow.mapSize.set(2048,2048);
Object.assign(key.shadow.camera, { left:-34, right:34, top:42, bottom:-26, near:5, far:130 });
key.shadow.bias = -0.0005; key.shadow.normalBias = 0.05;
const rim = new THREE.DirectionalLight(SCENE.rim.color, SCENE.rim.intensity); rim.position.set(-24,12,-14); scene.add(rim);   // each version sets its own

// model: what you spin with the mouse (about the middle of the body, not the wheels)
//   → tumble: Beni's own flips → rig.root: where it has driven to and which way it faces
const PIVOT_Y = 10.5;
const HOME_YAW = num('yaw', -0.62, -Math.PI, Math.PI);               // resting view: three-quarter (?yaw= & ?pitch= override it for test renders)
const HOME_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(num('pitch', 0, -1.5, 1.5), HOME_YAW, 0, 'YXZ'));
const model = new THREE.Group(), tumble = new THREE.Group();
model.quaternion.copy(HOME_Q);
scene.add(model); model.add(tumble);
const rig = createBeni();
rig.root.position.y = -PIVOT_Y;
tumble.add(rig.root);
rig.onUpdate = invalidate;

// the floor only shows Beni's shadow
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200,200), new THREE.ShadowMaterial({ opacity:0.3 }));
floor.rotation.x = -Math.PI/2; floor.position.y = 0.01; floor.receiveShadow = true; scene.add(floor);
floor.material.depthWrite = false; floor.renderOrder = 2;      // must not hide the reflection underneath it

// ---- colourways: a theme picks four colours; everything else is shared ----
// body = shell, ear = ears + badge, wheel = tyres (hubs are a lighter shade), glow = eyes
const THEMES = {
  light: { body:'#f1f1ee', ear:'#e24a30', wheel:'#acaeb1', glow:'#ffffff' },   // white Beni (dark page)
  dark:  { body:'#1f2023', ear:'#e24a30', wheel:'#46484d', glow:'#ffffff' },   // black Beni (light page)
};
// palettes, colours in role order: body, ears, wheels, eye glow (missing roles fall back to the classic ones)
const PALETTES = [
  { name:'Classic',   colors:['#f1f1ee','#e24a30','#acaeb1'] },
  { name:'Midnight',  colors:['#1f2023','#e24a30','#46484d'] },
  { name:'Sky',       colors:['#3f7fd8','#ffd23f','#dfe6ee'] },
  { name:'Mint',      colors:['#4fb58a','#f4f1de','#2f3e46'] },
  { name:'Grape',     colors:['#7a5cc7','#ffd166','#e6e1f4'] },
  { name:'Cherry',    colors:['#d63a3a','#fff3e0','#2d2a2e'] },
  { name:'Sunny',     colors:['#f6c445','#30343f','#fafafa'] },
  { name:'Sand',      colors:['#dfd0b8','#222831','#948979'] },
  { name:'Lagoon',    colors:['#1f4287','#21e6c1','#dbe2ef','#bff8ee'] },
  { name:'Peach',     colors:['#ffc4c4','#850e35','#fff5e4'] },
  { name:'Forest',    colors:['#1b4332','#ffb703','#d8f3dc','#fff3b0'] },
  { name:'Graphite',  colors:['#3a3f47','#00adb5','#222831','#9ff3f7'] },
];
function luminance(h){
  const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);
  return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];
}
const themeFromPalette = ({colors:[body, ear=THEMES.light.ear, wheel=THEMES.light.wheel, glow='#ffffff']}) => ({ body, ear, wheel, glow });
let custom = null;          // a palette's theme while one is picked; null = the theme button's white/black

let gloss = false; try{ gloss = localStorage.getItem('beni-gloss') === 'on'; }catch(e){}
function applyTheme(){
  const t=document.documentElement.dataset.theme;
  const light = t==='light' || (!t && matchMedia('(prefers-color-scheme: light)').matches);
  RUN.colors = custom || (light ? THEMES.light : THEMES.dark); RUN.gloss = gloss;      // the runner in the game wears the same colours
  rig.setColors(RUN.colors);
  rig.setFinish(gloss);
  $('gloss').textContent = gloss ? '◉ Gloss on' : '◎ Gloss off';
  invalidate();
}
$('gloss').addEventListener('click', ()=>{
  gloss = !gloss; try{ localStorage.setItem('beni-gloss', gloss ? 'on' : 'off'); }catch(e){}
  applyTheme();
});
// panel of pie swatches: each pie is split evenly, one slice per palette colour
const panel = $('palettes');
function pickPalette(i, remember=true){
  const pal = PALETTES[i];
  custom = themeFromPalette(pal);
  // page background stays the opposite of the body (CSS keys off data-theme)
  document.documentElement.dataset.theme = luminance(pal.colors[0]) > 0.3 ? 'light' : 'dark';
  $('theme').textContent = '🎨 ' + pal.name;
  [...panel.children].forEach((b,j)=>{ b.classList.toggle('on', j===i); b.setAttribute('aria-pressed', String(j===i)); });
  if(remember) try{ localStorage.setItem('beni-palette', i); }catch(e){}
  applyTheme();
}
PALETTES.forEach((pal,i)=>{
  const b=document.createElement('button'), n=pal.colors.length;
  b.className='swatch'; b.title=pal.name; b.setAttribute('aria-label', pal.name + ' colours'); b.setAttribute('aria-pressed', 'false');
  b.style.background = `conic-gradient(${pal.colors.map((c,j)=>`${c} ${j*100/n}% ${(j+1)*100/n}%`).join(',')})`;
  b.addEventListener('click', ()=>pickPalette(i));
  panel.appendChild(b);
});
function clearPalette(){
  custom = null; [...panel.children].forEach(b=>{ b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
  try{ localStorage.removeItem('beni-palette'); }catch(e){}
}
// the theme button (and the OS light/dark setting) go back to the white / black Beni
addEventListener('themechange', ()=>{ clearPalette(); applyTheme(); ink = null; });
matchMedia('(prefers-color-scheme: light)').addEventListener('change', ()=>{ if(!custom) applyTheme(); });

let saved = null; try{ saved = localStorage.getItem('beni-palette'); }catch(e){}
saved = Q.get('palette') ?? (Q.has('theme') ? null : saved);   // e.g. ?palette=3 or ?theme=dark (test renders)
if(saved !== null && PALETTES[+saved]) pickPalette(+saved, !Q.has('palette')); else applyTheme();

// ---- pose and movement --------------------------------------------------
// Everything that moves is a number: `S` (the stance and the moves you trigger), `sim` (where Beni has
// driven to), `P` (the posture the personality engine asks for). applyState() adds them up and
// turns them into joint angles.
// ---- the flip's motion curve (editable in the "Flip curve" panel) ----------------------------
// x = how far through the flip (0..1), y = how far round it has turned (0 = upright, 1 = a full turn).
// Points are joined by a smooth curve (Catmull-Rom); the default starts fast, slows in the middle
// and speeds up again. y may go a little past 0 or 1 for a wind-up or an overshoot.
const CURVE_PRESETS = {
  'Fast-slow-fast': [[0,0],[0.25,0.4],[0.5,0.5],[0.75,0.6],[1,1]],
  'Smooth':         [[0,0],[0.5,0.5],[1,1]],
  'Linear':         [[0,0],[1,1]],
};
let flipPts = CURVE_PRESETS['Fast-slow-fast'].map(p => [...p]), flipSecs = 1.0;      // flipSecs = time in the air
try{ const s = JSON.parse(localStorage.getItem('beni-flip-curve')); if(Array.isArray(s?.pts) && s.pts.length >= 2 && s.pts.every(p => p.length === 2 && isFinite(p[0]) && isFinite(p[1]))){ flipPts = s.pts; flipSecs = clamp(+s.secs || 1, 0.4, 3); } }catch(e){}
function flipCurve(u){
  const p = flipPts, n = p.length; u = clamp(u, 0, 1);
  let i = 0; while(i < n-2 && u > p[i+1][0]) i++;
  const [x0, y0] = p[i], [x1, y1] = p[i+1], h = Math.max(1e-6, x1 - x0), s = clamp((u - x0)/h, 0, 1);
  const slope = k => k <= 0 ? (p[1][1]-p[0][1])/Math.max(1e-6, p[1][0]-p[0][0]) : k >= n-1 ? (p[n-1][1]-p[n-2][1])/Math.max(1e-6, p[n-1][0]-p[n-2][0])
                   : (p[k+1][1]-p[k-1][1])/Math.max(1e-6, p[k+1][0]-p[k-1][0]);
  const m0 = slope(i)*h, m1 = slope(i+1)*h, s2 = s*s, s3 = s2*s;
  return (2*s3-3*s2+1)*y0 + (s3-2*s2+s)*m0 + (-2*s3+3*s2)*y1 + (s3-s2)*m1;
}
const FLIP_FWD = new THREE.Vector3(), FLIP_SIDE = new THREE.Vector3();
const FLIP_SIGN = { back:-1, front:1, left:1, right:-1 };
const S = { flipDir:'back', h:DIM.STAND_H, pitch:0, zL:DIM.STAND_Z, zR:DIM.STAND_Z, hop:0, squat:0, tuck:0, lean:0, roll:0, flip:0, headYaw:0, earL:0, earR:0, eye:1, spinL:0, spinR:0 };
const P = { pitch:0, roll:0, height:0, head:0 }, Pt = { pitch:0, roll:0, height:0, head:0 };   // posture now, and its target
const sim = { x:0, z:0, th:0, v:0, w:0, lean:0, roll:0, f:0, t:0 };                             // driven position, heading, speeds, stick
const look = { yaw:0, pitch:0, ty:0, tp:0 };       // the head follows the pointer
const ears = [{ a:0, v:0 }, { a:0, v:0 }];         // the rubber ears wobble on their own
let lying = +(Q.get('alive') === '0');             // how folded-down Beni is right now, 0..1 (asleep, or the engine dozing)
let lieTarget = 0;                                 // what the personality engine asks for

const ease = k => k*k*(3-2*k), bump = k => Math.sin(Math.PI*clamp(k,0,1));
function applyState(){
  // k: on the way into the game Beni leaves whatever it was doing for the runner's plain standing pose
  const k = RUN.k, j = 1 - k, TAU = Math.PI*2;
  // lying down in three overlapping stages: crouch, belly to the floor, wheels swung up beside the body
  const F = lying*j, a = ease(clamp(F/0.5,0,1)), b = ease(clamp((F-0.45)/0.35,0,1)), c = ease(clamp((F-0.65)/0.35,0,1));
  const up = 1 - b;                                             // how much of the standing posture still applies
  const h = lerp(lerp(lerp(S.h, 6.9, a), DIM.BELLY_H, b) + up*(P.height - S.squat), DIM.STAND_H, k);
  const z = v => lerp(lerp(lerp(v, -1.2, a), -3.15, b), DIM.STAND_Z, k);
  rig.stance({ h, pitch:j*up*(S.pitch + S.lean + P.pitch + sim.lean + look.pitch), roll:j*up*(S.roll + P.roll + sim.roll),
               zL:z(S.zL), zR:z(S.zR), liftL:S.tuck*j, liftR:S.tuck*j, swing:c*1.75 });   // thighs end up lying forward, knees on the floor, wheels up beside the body
  rig.root.position.set(sim.x*j, -PIVOT_Y, sim.z*j); rig.root.rotation.y = sim.th;
  // flips turn about Beni's own side axis (front / back) or forward axis (left / right), whichever way it faces
  const fx = Math.sin(sim.th), fz = Math.cos(sim.th), side = S.flipDir === 'left' || S.flipDir === 'right';
  tumble.quaternion.setFromAxisAngle(side ? FLIP_FWD.set(fx, 0, fz) : FLIP_SIDE.set(fz, 0, -fx), S.flip*j);
  rig.headYaw.rotation.y = lerp(S.headYaw + look.yaw + P.head, RUNNER_HEAD, k);
  rig.ears[0].rotation.x = rig.EAR_REST + (S.earL + ears[0].a)*j; rig.ears[1].rotation.x = rig.EAR_REST + (S.earR + ears[1].a)*j;
  rig.setEyes(lerp(S.eye, 1, k));
  rig.spin(lerp(S.spinL, Math.round(S.spinL/TAU)*TAU, k), lerp(S.spinR, Math.round(S.spinR/TAU)*TAU, k));
}
// tiny tween engine: step(k) runs with k from 0 to 1
const anims = new Set();
function tween(dur, step, done){ const a = { t:0, dur, step, done }; anims.add(a); invalidate(); return a; }
const busy = {};                                   // one animation per kind at a time
function once(kind, dur, step, done){
  if(busy[kind]) return false;
  busy[kind] = true; tween(dur, step, ()=>{ busy[kind] = false; done?.(); }); return true;
}
// A real jump, timed from the robot's own reference jump (open-beni): crouch for 0.15 s, spring up
// with the legs stretched, tuck the wheels in the air, land and soak it up. `turns` adds a back-flip.
const G_JUMP = 981;
let flipNow = -1;                                  // how far through the current flip (0..1), or -1
function leap(height, turns=0, dir='back'){
  if(busy.leap || lying > 0.05 || !alive) return false;
  // flips are shown in slow motion (low gravity) so the turn can be seen: about 1 s in the air, kept low so it stays in view
  const G = turns ? 8*height/(flipSecs*flipSecs) : G_JUMP, v0 = Math.sqrt(2*G*height), air = 2*v0/G, pre = turns ? 0.3 : 0.15, post = turns ? 0.5 : 0.3, total = pre + air + post;
  once('leap', total, k=>{
    const t = k*total;
    if(t < pre){ S.squat = 2.6*ease(t/pre); S.hop = 0; S.tuck = 0; }
    else if(t < pre + air){ const u = t - pre, f = u/air;
      S.hop = v0*u - G*u*u/2; S.squat = 2.6 - 4.8*ease(clamp(u/0.07,0,1)) + 2.2*ease(clamp((f-0.2)/0.5,0,1));
      S.tuck = 2.8*bump(clamp(f*(turns ? 1.6 : 1), 0, 1)); flipNow = clamp((f-0.04)/0.9,0,1); S.flip = FLIP_SIGN[dir]*turns*2*Math.PI*flipCurve(flipNow); S.lean = turns ? 0 : -0.1*bump(f); }
    else { const u = (t - pre - air)/post; S.hop = 0; S.tuck = 0; S.flip = 0; S.squat = 2.4*bump(u*0.5+0.5) + 0.0; S.lean = 0.06*bump(u); }
  }, ()=>{ S.squat = S.hop = S.tuck = S.flip = S.lean = 0; flipNow = -1; });
  if(turns) S.flipDir = dir;
  feel.chirp(turns ? 'flip' : 'hop'); setTimeout(()=>feel.chirp('land'), (pre+air)*1000);
  return true;
}
const actions = {
  blink(){ once('blink', 0.16, k=>{ S.eye = 1 - bump(k); }); },
  ears(){ ears[0].v += 7; ears[1].v -= 7; feel.chirp('ear'); invalidate(); },
  hop(){ return leap(18); },                       // 18 cm, the robot's standard jump
  flip(dir='back'){ return leap(13, 1, dir); },       // dir: back (plain F), front, left, right
  spinWheels(){ const l = S.spinL, r = S.spinR; if(once('spin', 1.1, k=>{ S.spinL = l - ease(k)*Math.PI*4; S.spinR = r - ease(k)*Math.PI*4; })) feel.chirp('spin'); },
  wiggle(){ if(once('wiggle', 0.6, k=>{ S.lean = Math.sin(k*Math.PI*3)*0.07*(1-k); })) feel.chirp('body'); },
};

// ---- alive: the personality engine drives Beni whenever you leave it alone -------------------
// The viewer plays the part of the robot's body for the engine in life.js.
const LIFE_RATE = num('rate', 3, 0.1, 100);           // feelings drift 3× faster than on the robot, so a desk visit shows more
// Alive: standing, the engine runs. Asleep: a complete shutdown — folded down, eyes black, nothing reacts.
let alive = Q.get('alive') !== '0'; try{ if(localStorage.getItem('beni-alive') === 'off' && !Q.has('alive') && !Q.has('still')) alive = false; }catch(e){}
// Personality on/off: off leaves Beni awake and standing with plain white eyes, but it does nothing by
// itself; taps and keys still work. (?still=1 forces it off for test renders of the standing model.)
let engineOn = !CALM; try{ const v = localStorage.getItem('beni-personality'); if(v) engineOn = v !== 'off'; }catch(e){}   // less motion asked for: off until switched on
let frozen = Q.has('still') || !engineOn;
const world = { battery:82, charging:false, pointerIn:Q.has('person'), holding:false };
// Speaker and Mic switches. Speaker off: no sound effects, no speech. Mic off: nothing listens, so
// no noise or voice events. Either engine simply never performs those operations while they are off.
let speakerOn = false; try{ speakerOn = localStorage.getItem('beni-speaker-on') === 'yes'; }catch(e){}   // the speaker stays off until you switch it on
let micOn = false;                                 // the mic always starts off
const UP = new THREE.Vector3(0,1,0), upNow = new THREE.Vector3(), upHome = new THREE.Vector3();
const tiltDeg = () => THREE.MathUtils.radToDeg(upNow.copy(UP).applyQuaternion(model.quaternion).angleTo(upHome.copy(UP).applyQuaternion(HOME_Q)));
const canMove = () => alive && !frozen && !world.holding && !resetting && lying < 0.05 && !busy.leap && tiltDeg() < 8;
// where the visitor (your pointer) is, as an angle Beni can turn towards
const bearing = () => clamp(-HOME_YAW + ptr.x*0.7, -1.6, 1.6);
let lastLeds = [];
const body = {
  senses(){
    const people = world.pointerIn ? [{ id:1, kind:'person', x:0.5 - clamp((bearing() - sim.th)/1.4, -0.5, 0.5),
      closeness:clamp(0.25 + (HOME_Z - camera.position.z)/(HOME_Z - 26)*0.6, 0.1, 0.95) }] : [];
    return { connected:true, battery_pct:Math.round(world.battery), charging:world.charging, people, tilt_deg:tiltDeg(),
             velocity_cm_s:sim.v, motion_available:canMove(),
             sound_level:micOn ? hearing.level() : null };
  },
  setLeds(frame){ if(frame.length === lastLeds.length && frame.every((c, i) => c === lastLeds[i])) return;   // the same lights: nothing to redraw
    lastLeds = frame.slice(); invalidate(); rig.setLeds(frame.map(c => [(c>>>24)&255, (c>>>16)&255, (c>>>8)&255].map(v => Math.min(255, v + (c&255))/255*0.6))); },   // 0.6 = the scaffold's led_brightness
  drive(forward, turn){ sim.f = forward; sim.t = turn; },
  lookAt(x){ const err = clamp(x - 0.5, -0.5, 0.5); if(Math.abs(err) < 0.06) body.drive(0, 0); else body.drive(0, Math.trunc(2*err*MAX_STICK)); },
  jump: () => canMove() && actions.hop(),
  flip: () => canMove() && actions.flip(),
  playSound: effect => speakerOn && (feel.chirp(effect === 0 ? 'happy' : 'alert'), true),
  posture(p){ Pt.pitch = p.pitch || 0; Pt.roll = p.roll || 0; Pt.height = p.height || 0; Pt.head = p.head || 0; },
  lie(on){ lieTarget = on ? 1 : 0; },
  dock(on){ world.charging = on; },
};
const life = createLife(body, { seed:num('seed', Date.now()), rate:LIFE_RATE });

// If this page is served by bridge.py, the real microdog brain (Python) drives Beni instead of the
// copy in life.js. Ten times a second the page tells it about the world (visitor, tipping, the
// switches) and gets back what the brain's robot is doing: LEDs, sticks, jumps, sounds, words.
const remote = { on:false, busy:false, down:false, at:0, since:0, d:null, doing:'', doingAt:0, jumps:0, flips:0, sounds:0, pat:false, note:'' };
try{   // only asked for on this computer; a hosted copy of the page never looks for it
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || /\.(local|localhost|test)$/.test(location.hostname);
  const r = local ? await fetch('/api/life', { method:'POST', body:'{}', signal:AbortSignal.timeout?.(1500) }) : null, d = r?.ok ? await r.json() : null;
  if(d?.ok){ Object.assign(remote, { on:true, jumps:d.jumps, flips:d.flips, sounds:d.sounds, since:d.last }); }
}catch(e){}
// Body language for what the brain is doing. The scaffold's behaviours only use lights, sticks,
// jumps and sounds; these add the lean, tilt and height seen in Mondo's videos. (t = seconds into it)
const LANGUAGE = {
  rest:        t => ({ height:0.18*Math.sin(t*1.6) }),
  watch:       t => ({ height:0.7, roll:0.1*bump(((t % 5) - 1.2)/1.6)*(Math.floor(t/5) % 2 ? -1 : 1) }),
  ask:         t => ({ height:0.7, roll:0.08*Math.sin(t*0.9) }),
  talk:        t => ({ height:0.6, roll:0.07*Math.sin(t*0.9) }),
  look_around: () => ({ height:0.5 }),
  wiggle:      (t, turn) => ({ roll:Math.sign(turn)*0.1, height:0.4 }),
  play:        t => ({ pitch:0.3*bump(t/0.9), height:-2.4*bump(t/0.9) }),
  zoomies:     (t, turn) => ({ roll:Math.sign(turn)*0.07 }),
  fidget:      t => ({ roll:0.08*Math.sin(t*3), head:0.35*Math.sin(t*1.7) }),
  lonely:      t => ({ pitch:0.16, height:-1.2, head:0.6*Math.sin(t*1.4) }),
  greet:       t => ({ height:1.0, roll:0.09*Math.sin(t*5)*clamp(t-0.6, 0, 1) }),
  greet_dog:   (t, turn) => ({ roll:Math.sign(turn)*0.1, height:0.6 }),
  startled:    t => ({ pitch:-0.2*bump(t/0.7), height:1.8*bump(t/0.7) }),
  sigh:        t => ({ height:-1.5*bump(t/2.5), pitch:0.1*bump(t/2.5) }),
  worried:     () => ({ pitch:0.12, height:-0.8 }),
};
function applyRemote(d){
  if(!d?.ok) return;
  remote.d = d; remote.since = d.last;
  rig.setLeds(d.leds);                               // already scaled by the scaffold's led_brightness
  sim.f = d.stick.forward; sim.t = d.stick.turn;
  if(d.doing !== remote.doing){ remote.doing = d.doing; remote.doingAt = performance.now(); }
  if(d.jumps > remote.jumps) actions.hop();
  if(d.flips > remote.flips) actions.flip();
  if(d.sounds > remote.sounds) feel.chirp(d.lastSound === 0 ? 'happy' : 'alert');
  remote.jumps = d.jumps; remote.flips = d.flips; remote.sounds = d.sounds;
  lieTarget = ['doze', 'go_to_bed'].includes(d.doing) || d.mode === 'docking' ? 1 : 0;
  world.battery = d.battery; world.charging = d.charging;
  for(const e of d.events){ if(e.kind === 'say') say(e.text); else if(e.kind === 'heard') say('“' + e.text.replace(/^[^:]*: /, '') + '”', true); }
  if(d.micNote !== remote.note){ remote.note = d.micNote; if(d.micNote) toast(d.micNote); }
}
function remoteStep(){
  const now = performance.now();
  if(!remote.busy && now - remote.at > 90){
    remote.busy = true; remote.at = now;
    const req = { awake:true, since:remote.since, speaker:speakerOn, mic:micOn, person:world.pointerIn, tilt:tiltDeg(),
                  x:0.5 - clamp((bearing() - sim.th)/1.4, -0.5, 0.5), close:clamp(0.25 + (HOME_Z - camera.position.z)/(HOME_Z - 26)*0.6, 0.1, 0.95) };
    if(remote.pat){ req.pat = true; remote.pat = false; }
    fetch('/api/life', { method:'POST', body:JSON.stringify(req), signal:AbortSignal.timeout?.(2000) }).then(r => r.json())
      .then(d => { remote.down = false; if(alive && !frozen && !RUN.on) applyRemote(d); })   // a late answer never wakes a sleeping Beni
      .catch(()=>{ remote.down = true; sim.f = sim.t = 0; }).finally(()=>{ remote.busy = false; });   // no answer: it stops where it is
  }
  const d = remote.d; if(!d) return;
  const turn = d.stick.turn, p = (LANGUAGE[remote.doing] || (()=>({})))((now - remote.doingAt)/1000, turn);
  body.posture({ pitch:(p.pitch || 0) + d.stick.pitch*0.012, roll:(p.roll || 0) + d.stick.roll*0.012, height:(p.height || 0) + d.stick.height*0.3,
                 head:(p.head || 0) + d.stick.yaw/1000*1.5 + clamp(-turn/150*0.5, -0.5, 0.5) });     // the head leads a turn
}
const DARK = Array(DIM.LEDS).fill(0);
const tellBrain = awake => { if(remote.on) fetch('/api/life', { method:'POST', body:JSON.stringify({ awake, speaker:speakerOn, mic:micOn, person:false }) }).catch(()=>{}); };
function setAlive(on, remember=true){
  alive = on; if(remember) try{ localStorage.setItem('beni-alive', on ? 'on' : 'off'); }catch(e){}
  $('alive').textContent = on ? '♥ Alive' : '☾ Asleep'; $('mood').style.display = on && !frozen ? '' : 'none';
  if(on){ if(frozen) rig.setLeds(null); }
  else {                                             // shut everything down
    if(!remote.on) life.stop();
    rig.setLeds(DARK); lieTarget = 0; sim.f = sim.t = 0; look.ty = look.tp = 0;
    for(const k in Pt) Pt[k] = 0;
    $('say').classList.remove('show');
  }
  tellBrain(on && !frozen);
  invalidate();
}
function setEngine(on, remember=true){
  engineOn = on; frozen = Q.has('still') || !on; if(remember) try{ localStorage.setItem('beni-personality', on ? 'on' : 'off'); }catch(e){}
  $('engine').textContent = on ? '✦ Personality on' : '✧ Personality off';
  $('mood').style.display = alive && !frozen ? '' : 'none';
  if(frozen){                                        // stop the engine and settle into a plain standing Beni
    if(!remote.on) life.stop();
    if(alive) rig.setLeds(null);
    lieTarget = 0; sim.f = sim.t = 0; for(const k in Pt) Pt[k] = 0;
    $('say').classList.remove('show');
    tellBrain(false);
  }
  invalidate();
}
$('engine').addEventListener('click', ()=>setEngine(!engineOn));
$('alive').addEventListener('click', ()=>setAlive(!alive));
setEngine(engineOn, false); setAlive(alive, false); if(!alive) lying = 1;   // it starts already folded if it was left asleep
function setSpeaker(on, remember=true){
  speakerOn = on; feel.T.sound = on; RUN.sound = on; if(remember) try{ localStorage.setItem('beni-speaker-on', on ? 'yes' : 'no'); }catch(e){}
  if(on && remember) feel.wake();                    // switched on by a click: sound can start now
  $('speaker').textContent = on ? '🔊 Speaker on' : '🔇 Speaker off';
}
let micAsking = false;
async function setMic(on){
  if(micAsking) return;                              // the browser is still asking: a second click waits for the answer
  // built-in engine: the browser's microphone gives a loudness number; microdog: Python opens the Mac's microphone itself
  if(on && !remote.on){ micAsking = true;
    try{ await hearing.start(); }catch(e){ toast(e.name === 'NotAllowedError' ? 'Microphone not allowed' : 'No microphone available'); on = false; }
    micAsking = false; }
  if(!on) hearing.stop();
  micOn = on; $('mic').textContent = on ? '🎤 Mic on' : '🎤 Mic off';
}
hearing.onEnd(() => { if(micOn) setMic(false); });     // unplugged, or permission taken back: the switch shows it
$('speaker').addEventListener('click', ()=>setSpeaker(!speakerOn));
$('mic').addEventListener('click', ()=>setMic(!micOn));
setSpeaker(speakerOn && Q.get('speaker') !== '0', false); setMic(false);
// the drives, the body and the little physical details, once per frame
let moodShown = '';
function liveStep(dt){
  if(RUN.on) return;                                 // away in the game: the engine and the body wait
  if(alive && !frozen){
    if(remote.on) remoteStep();
    else { life.tick(dt); world.battery = clamp(world.battery + (world.charging ? 20 : -0.4)*dt/60, 5, 100); }
    const emotion = remote.on ? (remote.d?.emotion || 'calm') : life.emotion[0];
    const doing = (remote.on ? remote.doing : life.current?.name || '').replace(/_/g, ' ');
    const mood = remote.down ? 'microdog · not answering' : `${remote.on ? 'microdog · ' : ''}${EMOJI[emotion] || ''} ${emotion} · ${doing}`;
    if((!remote.on || remote.d || remote.down) && mood !== moodShown){ moodShown = mood; $('mood').textContent = mood; }
  }
  if(rig.setBattery?.(alive ? world.battery : 0, alive && world.charging, performance.now()/1000)) invalidate();   // the lights on its back
  // lying down / standing up
  const goal = alive ? lieTarget : 1;
  lying = clamp(lying + Math.sign(goal - lying)*dt/(goal > lying ? 1.1 : 0.9), Math.min(lying, goal), Math.max(lying, goal));
  // posture eases towards what the engine asked for
  for(const k in P) P[k] += (Pt[k] - P[k])*Math.min(1, dt*8);
  // driving: stick offsets → speed and turn rate, with a balancing robot's lean
  const go = canMove(), vt = go ? sim.f/100*13 : 0, wt = go ? -sim.t/MAX_STICK*2.3 : 0, v0 = sim.v;
  sim.v += (vt - sim.v)*Math.min(1, dt*7); sim.w += (wt - sim.w)*Math.min(1, dt*10);
  const acc = dt > 0 ? (sim.v - v0)/dt : 0;
  sim.lean += (clamp(acc*0.0024, -0.2, 0.2) - sim.lean)*Math.min(1, dt*9);
  sim.roll += (clamp(-sim.w*0.035, -0.09, 0.09) - sim.roll)*Math.min(1, dt*6);
  let dth = sim.w*dt, dx = Math.sin(sim.th)*sim.v*dt, dz = Math.cos(sim.th)*sim.v*dt;
  // left to itself with nobody around, it drifts back to its mark
  if(go && !sim.f && !sim.t && !world.pointerIn){ dth += -sim.th*Math.min(1, dt*0.9); dx += -sim.x*Math.min(1, dt*0.7); dz += -sim.z*Math.min(1, dt*0.7); }
  sim.th += dth; sim.x += dx; sim.z += dz;
  const r = Math.hypot(sim.x, sim.z); if(r > 11){ sim.x *= 11/r; sim.z *= 11/r; }      // it stays on its spot of floor
  const fwd = dx*Math.sin(sim.th) + dz*Math.cos(sim.th);
  S.spinL += (fwd - dth*DIM.TRACK)/DIM.WHEEL_R; S.spinR += (fwd + dth*DIM.TRACK)/DIM.WHEEL_R;
  // ears: springs shaken by how the head moves
  const pitch = rig.base.rotation.x + S.flip, hopV = dt > 0 ? (S.hop - (liveStep.hop ?? 0))/dt : 0, pv = dt > 0 ? (pitch - (liveStep.pitch ?? pitch))/dt : 0;
  const push = dt > 0 ? clamp(-(pv - (liveStep.pv ?? 0))/dt*0.02 - (hopV - (liveStep.hopV ?? 0))/dt*0.0007, -70, 70) : 0;
  liveStep.hop = S.hop; liveStep.pitch = pitch; liveStep.pv = pv; liveStep.hopV = hopV;
  for(const e of ears){ e.v += (-170*e.a - 9*e.v + push)*dt; e.a = clamp(e.a + e.v*dt, -0.7, 0.7); }
  // anything still on its way somewhere asks for a picture; a Beni at rest costs nothing (lights and taps ask for their own)
  let moving = Math.abs(sim.v) > 0.01 || Math.abs(sim.w) > 0.001 || Math.abs(lying - goal) > 1e-4;
  for(const e of ears) if(Math.abs(e.a) > 0.002 || Math.abs(e.v) > 0.02) moving = true;
  for(const k in P) if(Math.abs(Pt[k] - P[k]) > 1e-4) moving = true;
  if(moving) invalidate();
}
// idle: a blink every few seconds (skipped in test renders, ?still=1)
if(!Q.has('still')) (function idle(){ setTimeout(()=>{ if(!document.hidden && alive && lying < 0.5) actions.blink(); idle(); }, 2600+Math.random()*3800); })();

// ---- interaction: hover + tap via raycasting ----------------------------
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();
function pick(e){
  const r = renderer.domElement.getBoundingClientRect();
  ptr.x = ((e.clientX-r.left)/r.width)*2-1;
  ptr.y = -((e.clientY-r.top)/r.height)*2+1;
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObject(rig.root, true).find(h => h.object.isMesh && h.object.visible);
  return hit ? hit.object.userData.part : null;
}
function press(part){
  if(!alive) return;                                 // asleep: nothing reacts
  if(part === 'head'){ feel.chirp('happy'); actions.blink(); if(remote.on) remote.pat = true; else life.event('praised'); }   // a pat
  else if(part === 'ear') actions.ears();
  else if(part === 'wheel') actions.spinWheels();
  else if(part === 'leg') actions.hop();
  else if(part === 'body') actions.wiggle();
}

// ---- keyboard ------------------------------------------------------------
const held = new Set();
addEventListener('keydown', e=>{
  if(RUN.on || e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT') return;            // leave browser shortcuts and the panel's slider alone
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if((k === ' ' || k === 'Enter') && e.target.closest?.('button, a')) return;                       // Space on a focused button presses it
  if(!alive || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','e','b','f'].includes(k)) return;      // asleep: nothing reacts
  e.preventDefault(); if(e.repeat) return;
  held.add(k);
  const ARROW = { ArrowUp:'front', ArrowDown:'back', ArrowLeft:'left', ArrowRight:'right' };
  const heldArrow = Object.keys(ARROW).find(a => held.has(a));
  if(k === 'f') actions.flip(ARROW[heldArrow] || 'back');
  else if(held.has('f') && ARROW[k]) actions.flip(ARROW[k]);                          // F is down: the arrow picks the direction
  else if(k === ' ' || k === 'ArrowUp') actions.hop();
  else if(k === 'ArrowDown'){ feel.chirp('crouch'); tween(0.22, t=>{ if(held.has('ArrowDown') && !busy.leap) S.squat = Math.max(S.squat, ease(t)*4); }); }
  else if(k === 'ArrowLeft' || k === 'ArrowRight'){ feel.chirp('look'); invalidate(); }
  else if(k === 'e') actions.ears();
  else if(k === 'b'){ feel.chirp('blink'); actions.blink(); }
});
addEventListener('blur', () => { held.clear(); invalidate(); });     // keys held while switching away count as let go
addEventListener('keyup', e=>{
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; held.delete(k);
  if(k === 'ArrowDown'){ const from = S.squat; tween(0.25, t=>{ if(!busy.leap) S.squat = from*(1-ease(t)); }); }
  invalidate();
});

// ---- move Beni itself: drag turns it left and right, right-/shift-drag slides it,
// scroll or pinch zooms; letting go (or the cursor leaving) eases it back to the start ----
const cvs = renderer.domElement;
const AY = new THREE.Vector3(0,1,0), dq = new THREE.Quaternion();
const pointers = new Map();
const pan = new THREE.Vector2();                   // slid sideways / lifted (it can be lifted, never pushed into the floor)
let mode = null, last = null, start = null, moved = false, pinchD = 0, resetting = false, down = null;

const ret = { t:0, dur:1.4, q:new THREE.Quaternion(), p:new THREE.Vector2(), z:0 };
function startReturn(){
  if(resetting || RUN.on) return;
  const away = model.quaternion.angleTo(HOME_Q) > 0.05 || pan.length() > 0.2 || Math.abs(camera.position.z-HOME_Z) > 1;
  ret.t = 0; ret.q.copy(model.quaternion); ret.p.copy(pan); ret.z = camera.position.z;
  ret.dur = away && !CALM ? Math.min(3, Math.max(0.8, 4/feel.T.rot)) : 0.01;   // one timed glide: slow start, fast middle, slow brake
  if(away) feel.whoosh();
  resetting = true;
}
function rotateBy(dx){                              // turns left and right only, so the wheels stay on the floor
  model.quaternion.premultiply(dq.setFromAxisAngle(AY, dx*0.008));
  invalidate();
}
function zoomTo(z){ camera.position.z = Math.min(110, Math.max(26, z)); invalidate(); }

cvs.addEventListener('contextmenu', e=>e.preventDefault());
cvs.addEventListener('pointerdown', e=>{
  cvs.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
  resetting = false; world.pointerIn = true;
  if(pointers.size > 2) return;                // a third finger changes nothing
  if(pointers.size === 2){                      // second finger: pinch-zoom, never a tap
    const [a,b] = [...pointers.values()]; pinchD = Math.hypot(a.x-b.x, a.y-b.y);
    mode = 'pinch'; down = null; return;
  }
  mode = (e.button === 2 || e.shiftKey) ? 'pan' : 'spin';
  last = start = {x:e.clientX, y:e.clientY}; moved = false;
  down = pick(e);
  cvs.style.cursor = 'grabbing';
});
cvs.addEventListener('pointermove', e=>{
  if(!pointers.has(e.pointerId)){                // just hovering: Beni notices you; with the engine off, its head follows the pointer
    const part = pick(e); cvs.style.cursor = part ? 'pointer' : 'grab'; world.pointerIn = true;
    look.ty = frozen ? clamp(ptr.x*0.55 + 0.25, -0.75, 0.75) : 0; look.tp = frozen ? clamp(-ptr.y*0.1, -0.08, 0.1) : 0;
    invalidate(); return;
  }
  pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if(mode === 'pinch' && pointers.size === 2){
    const [a,b] = [...pointers.values()], d = Math.hypot(a.x-b.x, a.y-b.y);
    if(d > 1 && pinchD > 1) zoomTo(camera.position.z * pinchD / d); pinchD = d; return;
  }
  const dx = e.clientX-last.x, dy = e.clientY-last.y;
  last = {x:e.clientX, y:e.clientY};
  if(!moved && Math.hypot(e.clientX-start.x, e.clientY-start.y) < 6) return;   // still a tap
  moved = true; world.holding = true;
  if(mode === 'spin') rotateBy(dx);
  else if(mode === 'pan'){ const k = camera.position.z*0.0011; pan.x += dx*k; pan.y = Math.max(0, pan.y - dy*k); invalidate(); }
});
function endPointer(e){
  pointers.delete(e.pointerId);
  if(e.type !== 'pointercancel' && mode !== 'pinch' && !moved && down && pick(e) === down) press(down);   // a tap, not a drag (or a cancelled touch)
  if(pointers.size === 0){
    if(moved || mode === 'pinch') startReturn();          // let go → ease back to the start
    mode = null; down = null; world.holding = false; cvs.style.cursor = 'grab';
  }
}
cvs.addEventListener('pointerup', endPointer);
cvs.addEventListener('pointercancel', endPointer);
// zoom springs back a moment after the wheel stops; leaving the page springs back too
let wheelT;
cvs.addEventListener('wheel', e=>{
  e.preventDefault(); resetting = false;
  zoomTo(camera.position.z * Math.exp(e.deltaY*0.0012));
  clearTimeout(wheelT); wheelT = setTimeout(startReturn, 900);
}, {passive:false});
cvs.addEventListener('pointerleave', ()=>{ if(!pointers.size){ world.pointerIn = Q.has('person'); look.ty = look.tp = 0; invalidate(); startReturn(); } });

addEventListener('resize', ()=>{
  camera.aspect = innerWidth/innerHeight; if(!document.documentElement.classList.contains('to-run')) camera.fov = homeFov();
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); invalidate();
});

// ---- standing on the floor ---------------------------------------------------------------
// However Beni is turned or posed, its lowest point rests on the floor: nothing sinks into it.
// A few hundred points sampled from every part are enough to find that lowest point each frame.
const FLOOR_Y = 0;
const samples = [];
function sampleParts(){                                   // again once the detailed parts replace the built-in ones
  samples.length = 0; rig.root.updateMatrixWorld(true);
  rig.root.traverse(o => {
    if(!o.visible) return;
  if(o.isInstancedMesh){                                   // tread blocks: their centres, plus half a block
    const pts = new Float32Array(o.count*3), m = new THREE.Matrix4();
    for(let i=0;i<o.count;i++){ o.getMatrixAt(i, m); pts.set([m.elements[12], m.elements[13], m.elements[14]], i*3); }
    samples.push({ o, pts, pad:0.11 });
  } else if(o.isMesh && o.geometry.attributes.position){
    const p = o.geometry.attributes.position, step = Math.max(1, Math.floor(p.count/90)), pts = [];
    for(let i=0;i<p.count;i+=step) pts.push(p.getX(i), p.getY(i), p.getZ(i));
    samples.push({ o, pts:new Float32Array(pts), pad:0 });
  }
  });
}
sampleParts();
function lowestPoint(){
  model.updateMatrixWorld(true);
  let min = Infinity;
  for(const { o, pts, pad } of samples){
    const e = o.matrixWorld.elements, a = e[1], b = e[5], c = e[9], d = e[13] - pad;
    for(let i=0;i<pts.length;i+=3){ const y = a*pts[i] + b*pts[i+1] + c*pts[i+2] + d; if(y < min) min = y; }
  }
  return min;
}
function settle(){                                         // put Beni on the floor (plus any hop or lift)
  model.position.set(pan.x, 0, 0);
  model.position.y = FLOOR_Y - lowestPoint() + S.hop*(1 - RUN.k) + pan.y;
}

// ---- water reflection: a mirrored copy of Beni under the floor it stands on ----
// The copy shares geometry but has its own materials, which fade with depth and are never drawn
// above the floor. A second, depth-only copy is drawn first so the see-through reflection never
// shows its own insides.
const FADE = 13, REFLECT = 0.34;        // fade depth (cm) and peak strength
const mirror = new THREE.Group();
mirror.position.y = 2*FLOOR_Y; mirror.scale.y = -1;     // reflect about y = FLOOR_Y
function copyOf(){ const c = model.clone();              // glow sprites don't reflect
  const drop = []; c.traverse(o=>{ if(o.isSprite) drop.push(o); }); drop.forEach(o=>o.parent.remove(o)); return c; }
const nodes = o => { const a = []; o.traverse(n=>{ if(!n.isSprite) a.push(n); }); return a; };
let reflection, prepass, src, dstA, dstB;

const reflU = { value:1 };                               // 1 = full reflection; fades out on the way into the game
function waterFade(m, colour){
  m.customProgramCacheKey = () => 'water' + (colour ? 1 : 0);
  m.onBeforeCompile = sh => {
    sh.uniforms.uRefl = reflU;
    sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <project_vertex>',
      `#include <project_vertex>
  vec4 wpos = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wpos = instanceMatrix * wpos;
  #endif
  vWY = (modelMatrix * wpos).y;`);
    // a mirror image is lit like the real thing, so un-mirror the normal before lighting
    sh.fragmentShader = 'uniform float uRefl;\nvarying float vWY;\n' + sh.fragmentShader.replace('#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
  { vec3 wn = normal * mat3(viewMatrix); wn.y = -wn.y; normal = mat3(viewMatrix) * wn; nonPerturbedNormal = normal; }`)
      .replace('#include <dithering_fragment>',
      `#include <dithering_fragment>
  if(vWY > ${FLOOR_Y.toFixed(3)}) discard;` + (colour ? `
  gl_FragColor.a *= uRefl * ${REFLECT.toFixed(3)} * clamp(1.0 - (${FLOOR_Y.toFixed(3)} - vWY) / ${FADE.toFixed(3)}, 0.0, 1.0);` : ''));
  };
}
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite:false }); waterFade(depthOnly, false);
const reflMats = new Map();          // original material → reflection's copy
function buildReflection(){          // again once the real robot's shape has loaded
  if(reflection) mirror.remove(prepass, reflection);
  reflection = copyOf(); prepass = copyOf();
  src = nodes(model); dstA = nodes(reflection); dstB = nodes(prepass);
  reflection.traverse(o=>{
    o.castShadow = false; o.receiveShadow = false;
    if(!o.material) return;
    if(!reflMats.has(o.material)){ const c=o.material.clone(); waterFade(c, true);
      c.transparent = true; c.depthWrite = false; c.depthFunc = THREE.LessEqualDepth; reflMats.set(o.material, c); }
    o.material = reflMats.get(o.material);
  });
  prepass.traverse(o=>{ o.castShadow = false; o.receiveShadow = false; if(o.material) o.material = depthOnly; });
  mirror.add(prepass, reflection);
}
buildReflection(); scene.add(mirror);
rig.realShape?.then(ok => { if(ok){ reflMats.forEach((c, m) => { c.side = m.side; c.needsUpdate = true; }); buildReflection(); sampleParts(); invalidate(); } });

function syncReflection(){
  for(let i=0;i<src.length;i++){ const s = src[i];
    const a = dstA[i], b = dstB[i];
    a.position.copy(s.position); a.quaternion.copy(s.quaternion); a.scale.copy(s.scale);
    b.position.copy(s.position); b.quaternion.copy(s.quaternion); b.scale.copy(s.scale); }
  for(const [m, c] of reflMats){
    c.color.copy(m.color);
    if(m.roughness !== undefined){ c.roughness = m.roughness; if(m.clearcoat !== undefined){ c.clearcoat = m.clearcoat; c.bumpScale = m.bumpScale; } }
  }
}

// ---- the flip curve panel ----
const curveCv = $('curveCv'), cx2 = curveCv.getContext('2d');
const CW = curveCv.width, CH = curveCv.height, PAD = 22, YMIN = -0.25, YMAX = 1.25;
const toX = x => PAD + x*(CW-2*PAD), toY = y => CH-PAD - (y-YMIN)/(YMAX-YMIN)*(CH-2*PAD);
const fromX = px => clamp((px-PAD)/(CW-2*PAD), 0, 1), fromY = py => clamp(YMIN + (CH-PAD-py)/(CH-2*PAD)*(YMAX-YMIN), YMIN, YMAX);
let ink, dim, edge;
function curveColours(){ const cs = getComputedStyle(document.documentElement);
  ink = cs.getPropertyValue('--ink').trim(); dim = cs.getPropertyValue('--dim').trim(); edge = cs.getPropertyValue('--edge').trim(); }
function drawCurve(){
  if(!ink) curveColours();
  cx2.clearRect(0,0,CW,CH); cx2.lineWidth = 1; cx2.strokeStyle = edge; cx2.fillStyle = dim; cx2.font = '10px -apple-system, sans-serif';
  cx2.strokeRect(toX(0), toY(1), toX(1)-toX(0), toY(0)-toY(1));                     // the 0..1 box
  cx2.setLineDash([3,4]); cx2.beginPath(); cx2.moveTo(toX(0), toY(0)); cx2.lineTo(toX(1), toY(1)); cx2.stroke(); cx2.setLineDash([]);   // a steady turn, for comparison
  cx2.fillText('time →', CW-PAD-30, CH-6); cx2.fillText('turned ↑', 4, 12); cx2.fillText('0', 8, toY(0)+3); cx2.fillText('1', 10, toY(1)+3);
  cx2.strokeStyle = '#e24a30'; cx2.lineWidth = 2.5; cx2.beginPath();
  for(let i=0;i<=120;i++){ const u = i/120, x = toX(u), y = toY(flipCurve(u)); i ? cx2.lineTo(x, y) : cx2.moveTo(x, y); } cx2.stroke();
  flipPts.forEach(([x, y], k) => { cx2.beginPath(); cx2.arc(toX(x), toY(y), 6, 0, 7); cx2.fillStyle = k === dragK ? '#e24a30' : ink; cx2.fill(); });
  if(flipNow >= 0){ cx2.beginPath(); cx2.arc(toX(flipNow), toY(flipCurve(flipNow)), 5, 0, 7); cx2.fillStyle = '#2bd17e'; cx2.fill(); }     // where the flip is right now
}
let dragK = -1;
const saveCurve = () => { try{ localStorage.setItem('beni-flip-curve', JSON.stringify({ pts:flipPts, secs:flipSecs })); }catch(e){} };
function nearestPoint(px, py){ let best = -1, bd = 14; flipPts.forEach(([x, y], k) => { const d = Math.hypot(toX(x)-px, toY(y)-py); if(d < bd){ bd = d; best = k; } }); return best; }
curveCv.addEventListener('pointerdown', e=>{
  const r = curveCv.getBoundingClientRect(), px = (e.clientX-r.left)*CW/r.width, py = (e.clientY-r.top)*CH/r.height;
  let k = nearestPoint(px, py);
  if(k < 0){                                          // empty space: add a point there
    const x = clamp(fromX(px), 0.02, 0.98); flipPts.push([x, fromY(py)]); flipPts.sort((a,b) => a[0]-b[0]); k = flipPts.findIndex(p => p[0] === x);
  }
  dragK = k; curveCv.setPointerCapture(e.pointerId); drawCurve();
});
curveCv.addEventListener('pointermove', e=>{
  if(dragK < 0) return;
  const r = curveCv.getBoundingClientRect(), px = (e.clientX-r.left)*CW/r.width, py = (e.clientY-r.top)*CH/r.height, last = flipPts.length-1;
  if(dragK === 0 || dragK === last) flipPts[dragK][1] = fromY(py);                          // the ends stay at the start and end of the flip
  else flipPts[dragK] = [clamp(fromX(px), flipPts[dragK-1][0]+0.02, flipPts[dragK+1][0]-0.02), fromY(py)];
  drawCurve();
});
for(const ev of ['pointerup', 'pointercancel']) curveCv.addEventListener(ev, ()=>{ if(dragK < 0) return; dragK = -1; saveCurve(); drawCurve(); });
curveCv.addEventListener('dblclick', e=>{                // double-click a point to remove it
  const r = curveCv.getBoundingClientRect(), k = nearestPoint((e.clientX-r.left)*CW/r.width, (e.clientY-r.top)*CH/r.height);
  if(k > 0 && k < flipPts.length-1){ flipPts.splice(k, 1); saveCurve(); drawCurve(); }
});
const presetBox = $('curvePresets');
for(const [name, pts] of Object.entries(CURVE_PRESETS)){
  const b = document.createElement('button'); b.className = 'mini'; b.textContent = name;
  b.addEventListener('click', ()=>{ flipPts = pts.map(p => [...p]); saveCurve(); drawCurve(); });
  presetBox.appendChild(b);
}
$('curveSecs').value = flipSecs; $('curveSecsVal').textContent = flipSecs.toFixed(1) + ' s';
$('curveSecs').addEventListener('input', e=>{ flipSecs = +e.target.value; $('curveSecsVal').textContent = flipSecs.toFixed(1) + ' s'; saveCurve(); });
$('curveTest').addEventListener('click', ()=>{ if(alive) actions.flip(); else toast('Wake Beni first'); });
function showCurve(on){ const p = $('curvePanel'); p.hidden = !on; $('curveBtn').setAttribute('aria-expanded', String(on)); if(on){ ink = null; drawCurve(); } }
$('curveBtn').addEventListener('click', ()=> showCurve($('curvePanel').hidden));
$('curveClose').addEventListener('click', ()=>{ showCurve(false); $('curveBtn').focus(); });
addEventListener('keydown', e=>{ if(e.key === 'Escape' && !$('curvePanel').hidden){ showCurve(false); $('curveBtn').focus(); } });
// ---- into Beni Run and back -----------------------------------------------------------------
// The game runs in a full-window iframe on top of this page. Play takes RUN.p from 0 to 1 and the way
// back takes it to 0 again; handoff.js says what Beni and the camera do at each p, here and in the
// game. Both draw the same Beni from the same camera for the same p, so the page dissolves from this
// picture to the game's in the middle of the move. Nothing here is lost: coming back, Beni is
// exactly as it was left, and the engine carries on.
const runFrame = document.createElement('iframe');
runFrame.id = 'runner'; runFrame.title = 'Beni Run'; runFrame.tabIndex = -1; runFrame.inert = true;
const BEHIND = ['#overlay', '#palettes', '.dock', '#curvePanel', '#say', '#toast', 'body > canvas'];
function setBehind(on){ for(const q of BEHIND) document.querySelectorAll(q).forEach(el => el.inert = on); }   // the page's controls, while the game is on top
const skyEl = $('sky');
const runFrom = { q:new THREE.Quaternion(), cam:new THREE.Vector3() }, runTo = new THREE.Quaternion();
let runAlpha = 0, runWait = 0, runLoaded = false;
function loadRunner(){ if(runLoaded) return; runLoaded = true; runFrame.src = 'game.html?embed=1' + (Q.get('real') === '0' ? '&real=0' : ''); document.body.appendChild(runFrame); }   // the game shows the same Beni
// fetched once Play is about to be used (pointer over it, focus on it, a finger on it), so a visit that never plays
// never builds the game; a computer with no data saving also fetches it when the browser is idle, so Play starts at once
for(const ev of ['pointerenter', 'focus', 'pointerdown']) $('play').addEventListener(ev, loadRunner, { once:true });
if(!matchMedia('(pointer: coarse)').matches && !navigator.connection?.saveData)
  setTimeout(() => (window.requestIdleCallback || setTimeout)(loadRunner, { timeout:4000 }), 3000);
function runGo(dir){
  if(dir < 0 && !RUN.on) return;
  if(dir > 0 && !RUN.on){                                  // setting off: note how things stand, to come back to
    loadRunner();
    resetting = false; held.clear(); pointers.clear(); mode = null; world.pointerIn = false;
    sim.v = sim.w = sim.f = sim.t = 0;
    runFrom.q.copy(model.quaternion); runFrom.cam.copy(camera.position);
    runTo.setFromAxisAngle(AY, RUNNER_YAW - sim.th);       // so that Beni itself ends up facing along the track
    applyState(); settle();
    const x = camera.position.x - model.position.x, y = camera.position.y - (model.position.y - PIVOT_Y);
    RUN.start = { pos:[x, y, camera.position.z], target:[x, y, 0], fov:camera.fov };      // this page's camera, measured from Beni's feet
    rig.setLeds(null); $('say').classList.remove('show');
    RUN.on = true; runWait = 0; document.documentElement.classList.add('to-run'); setBehind(true);
    tellBrain(false);
  }
  RUN.dir = dir; invalidate();
}
RUN.leave = () => { if(history.state?.run) history.back(); else runGo(-1); };
addEventListener('popstate', () => runGo(/game\.html$/.test(location.pathname) ? 1 : -1));     // Back and Forward play the move too
$('play').addEventListener('click', e => {
  if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;                    // new tab / new window: a plain link
  e.preventDefault(); if(RUN.dir > 0) return;
  feel.whoosh(); history.pushState({ run:1 }, '', 'game.html'); runGo(1);
});
const MOVE_S = CALM ? 0.6 : DUR;                          // seconds the move takes
function runStep(dt){                                      // once per frame while the move is on
  RUN.p = clamp(RUN.p + RUN.dir*dt/MOVE_S, 0, 1);
  const T = timeline(RUN.p);
  RUN.k = T.turn; model.quaternion.slerpQuaternions(runFrom.q, runTo, T.turn);
  skyEl.style.background = RUN.sky; skyEl.style.opacity = T.flat;
  floor.material.opacity = 0.3*(1 - T.flat); reflU.value = 1 - T.flat;
  const want = T.swap && RUN.ready ? 1 : 0;                // the game's picture dissolves in over this one
  runAlpha = clamp(runAlpha + Math.sign(want - runAlpha)*dt/0.24, 0, 1); runFrame.style.opacity = runAlpha;
  if(RUN.dir > 0 && RUN.p >= 1){
    if(runAlpha >= 1){                                     // arrived: the game takes over, this page rests
      RUN.playing = true; RUN.dir = 0; runFrame.style.pointerEvents = 'auto'; runFrame.inert = false; cvs.style.visibility = 'hidden';
      runFrame.contentWindow.focus();
    } else if(!RUN.ready && (runWait += dt) > 4) location.replace('game.html');      // the game never answered: open it the plain way
  }
  if(RUN.dir < 0 && RUN.playing){ RUN.playing = false; runFrame.style.pointerEvents = 'none'; runFrame.inert = true; cvs.style.visibility = ''; window.focus(); }
  if(RUN.dir < 0 && RUN.p <= 0 && runAlpha <= 0){          // home again, as it was left
    RUN.on = false; RUN.dir = 0; RUN.k = 0; document.documentElement.classList.remove('to-run'); setBehind(false); $('play').focus({ preventScroll:true });
    model.quaternion.copy(runFrom.q); camera.position.copy(runFrom.cam); camera.rotation.set(0, 0, 0); camera.fov = homeFov(); camera.updateProjectionMatrix();
    skyEl.style.opacity = 0; floor.material.opacity = 0.3; reflU.value = 1;
    if(!alive) rig.setLeds(DARK);
    tellBrain(alive && !frozen); startReturn();
  }
  invalidate();
}
function runCamera(){                                      // after settle(): the shared camera, placed from Beni's feet
  const c = cameraAt(RUN.start, runnerCamera(camera.aspect), timeline(RUN.p).cam);
  const ox = model.position.x, oy = model.position.y - PIVOT_Y;
  camera.position.set(c.pos[0] + ox, c.pos[1] + oy, c.pos[2]); camera.fov = c.fov;
  camera.lookAt(c.target[0] + ox, c.target[1] + oy, c.target[2]); camera.updateProjectionMatrix();
}

// ?ff=N lives N seconds instantly before the first frame and logs what Beni did (test renders)
function frame(dt){
  for(const a of anims){ a.t += dt; const k = Math.min(1, a.t/a.dur); a.step(k); if(k >= 1){ anims.delete(a); a.done?.(); } }
  if(anims.size) invalidate();
  liveStep(dt);
  if(!$('curvePanel').hidden && flipNow >= 0) drawCurve();
}
if(Q.has('ff') && !remote.on){ for(let i=0;i<num('ff', 0, 0, 600)*60;i++) frame(1/60);
  console.log('LIFE ' + JSON.stringify({ did:life.history, emotion:life.emotion[0], at:[sim.x, sim.z, sim.th].map(v => +v.toFixed(2)), lying:+lying.toFixed(2) })); }

let lastT = performance.now();
(function loop(now=performance.now()){
  requestAnimationFrame(loop);
  const dt = Math.max(0, Math.min(0.05, (now-lastT)/1000)); lastT = now;
  if(RUN.playing && !RUN.dir) return;                      // the game is on top: nothing to do here
  if(RUN.on) runStep(dt);
  if(resetting){
    ret.t = Math.min(1, ret.t + dt/ret.dur);
    const p = ret.t, e = p*p*p*(p*(p*6-15)+10);             // smootherstep: pull away, cruise, brake
    model.quaternion.slerpQuaternions(ret.q, HOME_Q, e);
    pan.copy(ret.p).multiplyScalar(1-e);
    zoomTo(ret.z + (HOME_Z-ret.z)*e);
    if(p >= 1){ model.quaternion.copy(HOME_Q); pan.set(0,0); zoomTo(HOME_Z); resetting = false; }
  }
  frame(dt);
  // head: arrow keys look left/right, otherwise it follows the pointer (engine off) or the visitor (engine on)
  const visitor = alive && !frozen && world.pointerIn && lying < 0.3 ? clamp(bearing() - sim.th, -0.8, 0.8)*0.85 : look.ty;
  const ty = !alive ? 0 : held.has('ArrowLeft') ? 0.8 : held.has('ArrowRight') ? -0.8 : visitor;
  const dy = ty - look.yaw, dp = look.tp - look.pitch;
  if(Math.abs(dy) > 0.002 || Math.abs(dp) > 0.002){ const f = Math.min(1, dt*7); look.yaw += dy*f; look.pitch += dp*f; invalidate(); }
  if(dirty){
    dirty = false; applyState(); settle(); if(RUN.on) runCamera(); rig.update(camera); syncReflection();
    renderer.render(scene,camera);
    if(RUN.on && !RUN.playing && RUN.tick) RUN.tick(dt);   // the game draws the same instant of the move, in step with this page
    window.__beniStarted = true;
  }   // idle = no GPU work
})();
