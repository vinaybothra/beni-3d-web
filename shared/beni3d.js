import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBeni, DIM, SCENE } from 'beni-model';   // each version's page maps this to its own robot
import { createLife, EMOJI, MAX_STICK } from './life.js';
import * as feel from './feel.js';
import * as hearing from './ears.js';
import { DUR, SKY, RUNNER_YAW, RUNNER_HEAD, runnerCamera, timeline, cameraAt } from './handoff.js';
import { flip, flipCurve, curvePanel } from './flip-curve.js';
import { floorContact } from './floor.js';
import { waterReflection } from './water.js';
import { randomPalette, validColors } from './random-palette.js';

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
// a number from the address (test renders): anything that is not a finite number gives the default
const num = (k, def, lo=-Infinity, hi=Infinity) => { const v = Q.has(k) ? +Q.get(k) : def; return Number.isFinite(v) ? clamp(v, lo, hi) : def; };
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // asked for less motion: no self-started tricks, quick moves
// the move into Beni Run and back (see "into Beni Run" below, and handoff.js). The game reads this object.
//   p: 0 = this page, 1 = the game · dir: which way p is going · k: how far Beni has turned to its running pose
const RUN = window.__beniRun = { p:0, dir:0, k:0, on:false, playing:false, ready:false, sky:SKY, start:null, colors:null, gloss:false, sound:false, tick:null, leave:null };
const UPRIGHT = matchMedia('(orientation: portrait) and (pointer: coarse)');   // a phone held upright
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
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;   // photographic highlight roll-off
renderer.toneMappingExposure = 0.95;
document.body.appendChild(renderer.domElement);
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.setAttribute('aria-label', 'Beni, a small two-wheeled robot, in 3D. Drag to turn it; the buttons and keys make it move.');

// soft studio reflections; key light with shadows, cool rim light from behind
const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, 0.04).texture; scene.environmentIntensity = 0.7;   // r187 lights the room brighter than r160 did pmrem.dispose(); room.dispose?.();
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

// no floor is drawn: Beni stands on its own reflection (water.js), with no shadow under it here.
// The key light still shades Beni itself; Beni Run draws its own shadow on its track.

// ---- colourways: a palette picks four colours; everything else is shared ----
// body = shell, ear = ears + badge, wheel = tyres (hubs are a lighter shade), glow = eyes
const THEMES = { light: { body:'#f1f1ee', ear:'#e24a30', wheel:'#acaeb1', glow:'#ffffff' } };   // white Beni: the fallback for missing roles
// palettes, colours in role order: body, ears, wheels, eye glow (missing roles fall back to the classic ones)
const PALETTES = [
  { name:'Classic white', colors:['#f1f1ee','#e24a30','#acaeb1'] },
  { name:'Midnight black', colors:['#1f2023','#e24a30','#46484d'] },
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
let custom = null;          // the picked palette's colours (set before the first frame)

// Gloss, Speaker and Mic are icon buttons: their colour (and aria-pressed) says on or off, the tooltip says it in words
function toggled(b, on, words){ b.setAttribute('aria-pressed', String(on)); b.title = words; }
let gloss = false; try{ gloss = localStorage.getItem('beni-gloss') === 'on'; }catch(e){}
function applyTheme(){
  RUN.colors = custom || THEMES.light; RUN.gloss = gloss;      // the runner in the game wears the same colours
  rig.setColors(RUN.colors);
  rig.setFinish(gloss);
  toggled($('gloss'), gloss, gloss ? 'Gloss on' : 'Gloss off');
  invalidate();
}
$('gloss').addEventListener('click', ()=>{
  gloss = !gloss; try{ localStorage.setItem('beni-gloss', gloss ? 'on' : 'off'); }catch(e){}
  applyTheme();
});
// ---- one colour picker: the palettes and the dice -----------------------------------------------
// Classic white and Midnight black come first, then the other palettes; the dice at the end mixes a new palette
// every press. One choice is saved: a palette's number, or 'random' (its colours saved beside it).
const panel = $('palettes');
const pie = colors => `conic-gradient(${colors.map((c,j)=>`${c} ${j*100/colors.length}% ${(j+1)*100/colors.length}%`).join(',')})`;
function swatch(name, label, background){
  const b = document.createElement('button');
  b.className = 'swatch'; b.title = name; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', 'false');
  if(background) b.style.background = background;
  panel.appendChild(b); return b;
}
const pies = PALETTES.map(pal => swatch(pal.name, pal.name + ' colours', pie(pal.colors)));
const dice = swatch('Random colours', 'Random colours');
dice.classList.add('dice');
dice.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/>'
  + '<g fill="currentColor" stroke="none"><circle cx="8.5" cy="8.5" r="1.6"/><circle cx="15.5" cy="8.5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="8.5" cy="15.5" r="1.6"/><circle cx="15.5" cy="15.5" r="1.6"/></g></svg>';
// wear a choice; remember=false for choices from the address, which never change what is saved
function choose(c, colors, remember=true){
  const el = c === 'random' ? dice : pies[+c];
  [...panel.children].forEach(b=>{ b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', String(b === el)); });
  if(c === 'random'){ dice.style.background = pie(colors); dice.classList.add('rolled'); }
  else colors = PALETTES[+c].colors;
  custom = themeFromPalette({ colors });
  // the page is the opposite of the body: a light Beni on a dark page, a dark Beni on a light page (CSS keys off data-theme)
  document.documentElement.dataset.theme = luminance(colors[0]) > 0.3 ? 'light' : 'dark';
  if(remember) try{
    localStorage.setItem('beni-colours', c);
    localStorage.setItem('beni-page', document.documentElement.dataset.theme);     // read before anything else loads, so the page opens in its colours
    if(c === 'random') localStorage.setItem('beni-palette-random', JSON.stringify(colors));
  }catch(e){}
  applyTheme();
  dispatchEvent(new Event('themechange'));            // the page's colours changed (the flip curve panel redraws in them)
}
pies.forEach((b,i)=>b.addEventListener('click', ()=>choose(String(i))));
dice.addEventListener('click', ()=>{
  choose('random', randomPalette(custom ? [custom.body, custom.ear, custom.wheel] : null));
  if(!CALM){ dice.classList.add('roll'); setTimeout(()=>dice.classList.remove('roll'), 250); }   // the dice gives a little turn
});

// what to wear at the start: the address (?palette=N or random, ?theme=light or dark: never saved), else the saved
// choice, else what an earlier version of the page saved (a palette, or its white / black Beni button), else, on a
// first visit, the device decides: a light device setting gives black Beni on a light page, a dark one white Beni on
// a dark page, so Beni stands out from the page and the page matches the device. That first pick is not saved.
const store = k => { try{ return localStorage.getItem(k); }catch(e){ return null; } };
let savedRandom = null; try{ savedRandom = JSON.parse(store('beni-palette-random')); }catch(e){}
if(!validColors(savedRandom)) savedRandom = null;
if(savedRandom){ dice.style.background = pie(savedRandom); dice.classList.add('rolled'); }      // the dice shows the last mix even when another pie is on
const known = c => (c === 'random' && !!savedRandom) || (/^\d{1,2}$/.test(c ?? '') && !!PALETTES[+c]);
const FROM_THEME = { light:'0', dark:'1' };            // the old button's white Beni and black Beni (its 'auto' is no choice)
const DEVICE_PICK = () => matchMedia('(prefers-color-scheme: light)').matches ? '1' : '0';
const asked = Q.get('palette') === 'random' ? 'random' : known(Q.get('palette')) ? String(+Q.get('palette')) : FROM_THEME[Q.get('theme')];
if(asked) choose(asked, asked === 'random' ? randomPalette() : null, false);
else {
  let c = store('beni-colours');
  if(!known(c)){                                     // moving over from the old saved values, once
    const old = store('beni-palette'), oldTheme = store('beni-theme');
    c = known(old) ? (old === 'random' ? old : String(+old)) : FROM_THEME[oldTheme] ?? null;
    try{ localStorage.removeItem('beni-palette'); localStorage.removeItem('beni-theme'); }catch(e){}
    if(c) choose(c, savedRandom); else choose(DEVICE_PICK(), null, false);
  }
  else choose(c, savedRandom, false);
}

// ---- pose and movement --------------------------------------------------
// Everything that moves is a number: `S` (the stance and the moves you trigger), `sim` (where Beni has
// driven to), `P` (the posture the personality engine asks for). applyState() adds them up and
// turns them into joint angles.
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
function leap(height, turns=0, dir='back'){
  if(busy.leap || lying > 0.05 || !alive) return false;
  // flips are shown in slow motion (low gravity) so the turn can be seen: about 1 s in the air, kept low so it stays in view
  const G = turns ? 8*height/(flip.secs*flip.secs) : G_JUMP, v0 = Math.sqrt(2*G*height), air = 2*v0/G, pre = turns ? 0.3 : 0.15, post = turns ? 0.5 : 0.3, total = pre + air + post;
  once('leap', total, k=>{
    const t = k*total;
    if(t < pre){ S.squat = 2.6*ease(t/pre); S.hop = 0; S.tuck = 0; }
    else if(t < pre + air){ const u = t - pre, f = u/air;
      S.hop = v0*u - G*u*u/2; S.squat = 2.6 - 4.8*ease(clamp(u/0.07,0,1)) + 2.2*ease(clamp((f-0.2)/0.5,0,1));
      S.tuck = 2.8*bump(clamp(f*(turns ? 1.6 : 1), 0, 1)); flip.now = clamp((f-0.04)/0.9,0,1); S.flip = FLIP_SIGN[dir]*turns*2*Math.PI*flipCurve(flip.now); S.lean = turns ? 0 : -0.1*bump(f); }
    else { const u = (t - pre - air)/post; S.hop = 0; S.tuck = 0; S.flip = 0; S.squat = 2.4*bump(u*0.5+0.5) + 0.0; S.lean = 0.06*bump(u); }
  }, ()=>{ S.squat = S.hop = S.tuck = S.flip = S.lean = 0; flip.now = -1; });
  if(turns) S.flipDir = dir;
  feel.chirp(turns ? 'flip' : 'hop'); setTimeout(()=>feel.chirp('land'), (pre+air)*1000);
  return true;
}
// A tapped wheel drives Beni: like a two-wheeled robot whose tapped wheel turns faster than the other,
// it rolls forward the way it faces on a gentle curve away from that wheel (the left wheel curves it to
// its right, the right wheel to its left), eases to a stop, waits a moment and backs up to where it was.
// The wheels turn exactly as far as Beni travels. Asked for less motion: only the tapped wheel turns.
const DRIVE = { out:1.1, wait:0.5, back:1.5, dist:9 };
const DRIVE_K = -0.54/DIM.TRACK;                   // curvature (per cm) for the left wheel: its speed ≈ 3.3× the other's
let drv = null;                                    // the drive under way: how far along its path Beni has been put so far
function drivePose(u, k){                          // where Beni is u (0..1) along the curve, from where it started (its own frame)
  const s = u*DRIVE.dist, a = k*s;
  return Math.abs(a) < 1e-6 ? { x:0, z:s, th:0 } : { x:(1 - Math.cos(a))/k, z:Math.sin(a)/k, th:a };
}
function driveTo(u){                               // moves Beni (and turns its wheels) from the last point to u
  const d = drv, p = drivePose(u, d.k), q = d.at, c = Math.cos(d.th0), sn = Math.sin(d.th0);
  const lx = p.x - q.x, lz = p.z - q.z, dth = p.th - q.th, ds = (u - d.u)*DRIVE.dist;
  sim.x += lx*c + lz*sn; sim.z += -lx*sn + lz*c; sim.th += dth;          // from Beni's own frame to the floor's
  S.spinL += (ds - dth*DIM.TRACK)/DIM.WHEEL_R; S.spinR += (ds + dth*DIM.TRACK)/DIM.WHEEL_R;
  d.at = p; d.u = u;
}
function driveStop(){ if(drv && !drv.done){ driveTo(0); drv.done = true; } }   // straight back to where it started (Beni Run takes over)
function drive(side){                              // side: 0 = its left wheel, 1 = its right wheel
  if(busy.drive) return;
  if(CALM || lying > 0.05 || busy.leap){          // no driving: just the wheel you touched turns over, forwards
    const key = side ? 'spinR' : 'spinL', from = S[key];
    if(once('drive', 0.8, k=>{ S[key] = from + ease(k)*Math.PI; })) feel.chirp('spin');
    return;
  }
  const { out, wait, back } = DRIVE, total = out + wait + back;
  drv = { k:side ? -DRIVE_K : DRIVE_K, th0:sim.th, u:0, at:{ x:0, z:0, th:0 }, done:false };
  const mine = drv;
  once('drive', total, k=>{
    if(mine.done) return;
    const t = k*total;
    const u = t < out ? 1 - (1 - t/out)**2.5                                  // rolls off briskly and eases to a stop
            : t < out + wait ? 1
            : 1 - ease(ease((t - out - wait)/back));                          // then backs up to its spot, gently at both ends
    driveTo(u);
  }, ()=>{ if(!mine.done){ driveTo(0); mine.done = true; } });
  feel.chirp('spin');
}
const actions = {
  blink(){ once('blink', 0.16, k=>{ S.eye = 1 - bump(k); }); },
  ears(){ ears[0].v += 7; ears[1].v -= 7; feel.chirp('ear'); invalidate(); },
  hop(){ return leap(18); },                       // 18 cm, the robot's standard jump
  flip(dir='back'){ return leap(13, 1, dir); },       // dir: back (plain F), front, left, right
  drive,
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
  $('alive').textContent = on ? '♥ Alive' : '☾ Asleep';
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
  toggled($('speaker'), on, on ? 'Speaker on' : 'Speaker off');
}
let micAsking = false;
async function setMic(on){
  if(micAsking) return;                              // the browser is still asking: a second click waits for the answer
  // built-in engine: the browser's microphone gives a loudness number; microdog: Python opens the Mac's microphone itself
  if(on && !remote.on){ micAsking = true;
    try{ await hearing.start(); }catch(e){ toast(e.name === 'NotAllowedError' ? 'Microphone not allowed' : 'No microphone available'); on = false; }
    micAsking = false; }
  if(!on) hearing.stop();
  micOn = on; toggled($('mic'), on, on ? 'Mic on' : 'Mic off');
}
hearing.onEnd(() => { if(micOn) setMic(false); });     // unplugged, or permission taken back: the switch shows it
$('speaker').addEventListener('click', ()=>setSpeaker(!speakerOn));
$('mic').addEventListener('click', ()=>setMic(!micOn));
setSpeaker(speakerOn && Q.get('speaker') !== '0', false); setMic(false);
// the drives, the body and the little physical details, once per frame
let moodShown = '';                                   // the mood goes to the browser console, once each time it changes
function liveStep(dt){
  if(RUN.on) return;                                 // away in the game: the engine and the body wait
  if(alive && !frozen){
    if(remote.on) remoteStep();
    else { life.tick(dt); world.battery = clamp(world.battery + (world.charging ? 20 : -0.4)*dt/60, 5, 100); }
    const emotion = remote.on ? (remote.d?.emotion || 'calm') : life.emotion[0];
    const doing = (remote.on ? remote.doing : life.current?.name || '').replace(/_/g, ' ');
    const mood = remote.down ? 'microdog · not answering' : `${remote.on ? 'microdog · ' : ''}${EMOJI[emotion] || ''} ${emotion} · ${doing}`;
    if((!remote.on || remote.d || remote.down) && mood !== moodShown){ moodShown = mood; console.log('mood:', mood); }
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
  pickSide = -1; for(let o = hit?.object; o; o = o.parent) if(o === rig.legs[0].hip || o === rig.legs[1].hip){ pickSide = o === rig.legs[0].hip ? 0 : 1; break; }
  return hit ? hit.object.userData.part : null;
}
let pickSide = -1;                                   // which side the last picked part is on: 0 left, 1 right, -1 neither
function press(part, side=-1){
  if(!alive) return;                                 // asleep: nothing reacts
  if(part === 'head'){ feel.chirp('happy'); actions.blink(); if(remote.on) remote.pat = true; else life.event('praised'); }   // a pat
  else if(part === 'ear') actions.ears();
  else if(part === 'wheel') actions.drive(side < 0 ? 0 : side);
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
let mode = null, last = null, start = null, moved = false, pinchD = 0, resetting = false, down = null, downSide = -1;

const ret = { t:0, dur:1.4, q:new THREE.Quaternion(), p:new THREE.Vector2(), z:0 };
function startReturn(){
  if(resetting || RUN.on) return;
  const away = model.quaternion.angleTo(HOME_Q) > 0.05 || pan.length() > 0.2 || Math.abs(camera.position.z-HOME_Z) > 1;
  ret.t = 0; ret.q.copy(model.quaternion); ret.p.copy(pan); ret.z = camera.position.z;
  ret.dur = away && !CALM ? Math.min(3, Math.max(0.8, 4/2.8)) : 0.01;   // one timed glide: slow start, fast middle, slow brake
  if(away) feel.whoosh();
  resetting = true;
}
function rotateBy(dx){                              // turns left and right only, so the wheels stay on the floor
  model.quaternion.premultiply(dq.setFromAxisAngle(AY, dx*0.008));
  invalidate();
}
function zoomTo(z){ camera.position.z = Math.min(110, Math.max(26, z)); invalidate(); }

cvs.addEventListener('contextmenu', e=>e.preventDefault());
// Safari on iPhone zooms the whole page on a pinch, and that zoom never springs back: keep the pinch for Beni
for(const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive:false });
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
  down = pick(e); downSide = pickSide;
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
  if(e.type !== 'pointercancel' && mode !== 'pinch' && !moved && down && pick(e) === down) press(down, downSide);   // a tap, not a drag (or a cancelled touch)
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
const floorAt = floorContact(rig, model);
function settle(){                                         // put Beni on the floor (plus any hop or lift)
  model.position.set(pan.x, 0, 0);
  model.position.y = FLOOR_Y - floorAt.lowest() + S.hop*(1 - RUN.k) + pan.y;
}

// ---- water reflection: a mirrored copy of Beni under the floor (water.js) ----
const water = waterReflection(scene, model, FLOOR_Y);
rig.realShape?.then(ok => { if(ok){ water.rebuild(); floorAt.sample(); invalidate(); } });   // the detailed parts are in place

// ---- the flip curve panel ----
const curve = curvePanel({ onTest:() => { if(alive) actions.flip(); else toast('Wake Beni first'); } });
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
function loadRunner(){ if(runLoaded) return; runLoaded = true; runFrame.src = 'game.html' + (Q.get('real') === '0' ? '?real=0' : ''); document.body.appendChild(runFrame); }   // the game shows the same Beni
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
    driveStop();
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
  RUN.dir = dir; showTurnFirst(); invalidate();
}
RUN.leave = () => { if(history.state?.run) history.back(); else runGo(-1); };
addEventListener('popstate', () => runGo(/game\.html$/.test(location.pathname) ? 1 : -1));     // Back and Forward play the move too
$('play').addEventListener('click', e => {
  if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;                    // new tab / new window: a plain link
  e.preventDefault(); if(RUN.dir > 0) return;
  feel.whoosh(); history.pushState({ run:1 }, '', 'game.html'); runGo(1);
});
// an upright phone: ask to turn it sideways at once, not after the move into the game; turning it (or coming back) clears it
function showTurnFirst(){ document.documentElement.classList.toggle('turn-first', UPRIGHT.matches && RUN.on && !RUN.playing && RUN.dir >= 0); }
UPRIGHT.addEventListener?.('change', showTurnFirst);
const MOVE_S = CALM ? 0.6 : DUR;                          // seconds the move takes
function runStep(dt){                                      // once per frame while the move is on
  RUN.p = clamp(RUN.p + RUN.dir*dt/MOVE_S, 0, 1);
  const T = timeline(RUN.p);
  RUN.k = T.turn; model.quaternion.slerpQuaternions(runFrom.q, runTo, T.turn);
  skyEl.style.background = RUN.sky; skyEl.style.opacity = T.flat;
  water.strength.value = 1 - T.flat;
  const want = T.swap && RUN.ready ? 1 : 0;                // the game's picture dissolves in over this one
  runAlpha = clamp(runAlpha + Math.sign(want - runAlpha)*dt/0.24, 0, 1); runFrame.style.opacity = runAlpha;
  if(RUN.dir > 0 && RUN.p >= 1){
    if(runAlpha >= 1){                                     // arrived: the game takes over, this page rests
      RUN.playing = true; RUN.dir = 0; runFrame.style.pointerEvents = 'auto'; runFrame.inert = false; cvs.style.visibility = 'hidden'; document.documentElement.classList.remove('turn-first');   // the game's own card takes over
      runFrame.contentWindow.focus();
    } else if(!RUN.ready && (runWait += dt) > 4) location.replace('game.html');      // the game never answered: open it the plain way
  }
  if(RUN.dir < 0 && RUN.playing){ RUN.playing = false; runFrame.style.pointerEvents = 'none'; runFrame.inert = true; cvs.style.visibility = ''; window.focus(); }
  if(RUN.dir < 0 && RUN.p <= 0 && runAlpha <= 0){          // home again, as it was left
    RUN.on = false; RUN.dir = 0; RUN.k = 0; document.documentElement.classList.remove('to-run', 'turn-first'); setBehind(false); $('play').focus({ preventScroll:true });
    model.quaternion.copy(runFrom.q); camera.position.copy(runFrom.cam); camera.rotation.set(0, 0, 0); camera.fov = homeFov(); camera.updateProjectionMatrix();
    skyEl.style.opacity = 0; water.strength.value = 1;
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
  if(curve.isOpen() && flip.now >= 0) curve.draw();
}
if(Q.has('ff') && !remote.on){ for(let i=0;i<num('ff', 0, 0, 600)*60;i++) frame(1/60);
  console.log('LIFE ' + JSON.stringify({ did:life.history, emotion:life.emotion[0], at:[sim.x, sim.z, sim.th].map(v => +v.toFixed(2)), lying:+lying.toFixed(2) })); }

// for the smoke test: where Beni has driven to, and a point on screen where a tap lands on wheel i (0 = left)
const probe = new THREE.Vector3();
window.__beniTest = {
  pose: () => ({ x:sim.x, z:sim.z, th:sim.th }),
  wheel: i => {
    const r = renderer.domElement.getBoundingClientRect();
    for(const [dx, dy] of [[0,-0.7], [0.7,0], [-0.7,0], [0,0.7], [0,0], [0,-0.4]]){
      rig.legs[i].wheel.getWorldPosition(probe); probe.x += dx*DIM.WHEEL_R; probe.y += dy*DIM.WHEEL_R; probe.project(camera);
      const at = { clientX:r.left + (probe.x + 1)/2*r.width, clientY:r.top + (1 - probe.y)/2*r.height };
      if(pick(at) === 'wheel' && pickSide === i) return { x:at.clientX, y:at.clientY };
    }
    return null;
  },
};
let lastT = performance.now();
function loop(now=performance.now()){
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
    dirty = false; applyState(); settle(); if(RUN.on) runCamera(); rig.update(camera); water.sync();
    renderer.render(scene,camera);
    if(RUN.on && !RUN.playing && RUN.tick) RUN.tick(dt);   // the game draws the same instant of the move, in step with this page
    if(!window.__beniStarted){ window.__beniStarted = true; document.documentElement.classList.add('drawn'); }
  }   // idle = no GPU work
}
// build the shader programs before the first frame without freezing the page (in parallel where the browser
// can), so a phone shows the waking-up note instead of a stuck screen; then start drawing
Promise.resolve(renderer.extensions.has('KHR_parallel_shader_compile') ? renderer.compileAsync(scene, camera) : null).catch(() => {}).then(() => { lastT = performance.now(); loop(); });
