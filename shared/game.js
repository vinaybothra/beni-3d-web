// Beni Run — an endless runner starring the procedural Beni model.
// Up to jump (hold for higher), down to fold and go under things (in the air: drop faster);
// the track gets faster; the surface changes every 250 points
// (blue track → clay court → grass, after the three scenes on Mondo's site).
//
// The runner is a small interface (see beniRunner below) so another model — the planned
// scooter — can be dropped in later without touching the game rules.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBeni, DIM } from 'beni-model';   // each version's page maps this to its own robot
import { LOGO_SVG } from './logos.js';
import * as feel from './feel.js';
import { RUNNER_YAW, RUNNER_HEAD, runnerCamera, timeline, cameraAt } from './handoff.js';

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const DEMO = Q.has('demo');                       // ?demo=1: starts by itself and plays itself (test renders)
const pick = (k, n) => { const v = Math.floor(+Q.get(k)); return Number.isFinite(v) ? ((v % n) + n) % n : 0; };   // ?theme=N, ?weather=N: any number wraps round
const FF = Math.min(600, Math.max(0, +Q.get('ff') || 0));   // ?ff=N seconds, at most ten minutes
const CALM = matchMedia('(prefers-reduced-motion: reduce)');   // no shake or pulse for visitors who ask for less motion
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
// Opened from the model page, the game sits in an iframe on top of it and the two share one move
// (handoff.js): H.p goes 0 → 1 as the big Beni shrinks to its place on the track. H is null when
// the game is opened by itself.
let H = null; try{ if(parent !== window && parent.__beniRun) H = parent.__beniRun; }catch(e){}

// ---- rules (cm and seconds; Beni is 23 cm tall, so this is a Beni-sized world) ----
const GRAVITY = 430, JUMP_V = 168;                // apex ≈ 33 cm — the real robot's jump is 25 cm
const SPEED0 = 78, SPEED_MAX = 190, SPEED_PER_POINT = 0.09;
const BOOST = 1.6, BOOST_RATE = 4;                 // holding → runs 1.6× faster; eases in and out over about a quarter second
const SPAWN_X = 172, GONE_X = -70;
const THEME_EVERY = 250, WEATHER_EVERY = 1000;

// ---- scene ----------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);
renderer.domElement.setAttribute('role', 'img'); renderer.domElement.setAttribute('aria-label', 'Beni Run: Beni running along a track, jumping and ducking past obstacles');

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.85;   // r187 lights the room brighter than r160 did
scene.fog = new THREE.Fog(0xffffff, 240, 520);
const camera = new THREE.PerspectiveCamera(30, 1, 1, 900);
function aim(c){ camera.position.fromArray(c.pos); camera.fov = c.fov; camera.lookAt(c.target[0], c.target[1], c.target[2]); camera.updateProjectionMatrix(); }
function frame(){                                 // Beni stays in the left part of the picture at any window shape (see runnerCamera)
  camera.aspect = innerWidth/innerHeight; aim(runnerCamera(camera.aspect));
  renderer.setSize(innerWidth, innerHeight);
}
frame(); addEventListener('resize', frame);

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 0.75); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(-40, 90, 60); sun.target.position.set(25, 0, 0);
const PHONE = matchMedia('(pointer: coarse)').matches;    // phones and tablets: touch wording, touch bands and a lighter shadow map
sun.castShadow = true; sun.shadow.mapSize.setScalar(PHONE ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left:-90, right:190, top:70, bottom:-60, near:10, far:300 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; sun.shadow.radius = 3;
scene.add(sun, sun.target);

// ---- surfaces ------------------------------------------------------------
const THEMES = [
  { name:'Track', sky:'#cfe5fa', ground:'#2c68c6', lane:'#3476d6', wall:'#17345f', stand:'#5d7fae', accent:'#ffd23f', cone:'#ff6a1f' },
  { name:'Clay',  sky:'#f7dfc6', ground:'#bf5a33', lane:'#cc6a40', wall:'#1e5a3d', stand:'#b98d73', accent:'#ffffff', cone:'#1f4fd0' },
  { name:'Grass', sky:'#d5f0e3', ground:'#43913f', lane:'#52a54b', wall:'#f3f3ee', stand:'#7fae8d', accent:'#ee4a2a', cone:'#ff6a1f' },
];
function speckle(size, lo, hi, dots=0){             // light grain that the material colour shows through
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), d = x.createImageData(size, size);
  for(let i=0;i<d.data.length;i+=4){ const v = lo + Math.random()*(hi-lo) | 0; d.data[i]=d.data[i+1]=d.data[i+2]=v; d.data[i+3]=255; }
  x.putImageData(d, 0, 0);
  for(let i=0;i<dots;i++){ x.fillStyle = `hsl(${Math.random()*360|0} 60% ${55+Math.random()*30|0}%)`;
    x.fillRect(Math.random()*size|0, Math.random()*size|0, 3, 3); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const grainTex = speckle(256, 218, 255); grainTex.repeat.set(14, 7);
const crowdTex = (()=>{                             // far stands: rows of seats with a few people-coloured dots
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#e9e9e9'; x.fillRect(0,0,512,128);
  for(let y=0;y<128;y+=16){ x.fillStyle = '#cfcfcf'; x.fillRect(0, y, 512, 5); }
  for(let i=0;i<260;i++){ x.fillStyle = `hsl(${Math.random()*360|0} 35% ${62+Math.random()*22|0}%)`;
    x.fillRect(Math.random()*512|0, (Math.random()*8|0)*16+6, 5, 8); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(7, 1); return t;
})();
const groundMat = new THREE.MeshStandardMaterial({ map:grainTex, roughness:0.95 });
const laneMat = new THREE.MeshStandardMaterial({ map:grainTex, roughness:0.92 });
const lineMat = new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.8 });
const wallMat = new THREE.MeshStandardMaterial({ roughness:0.8 });
const standMat = new THREE.MeshStandardMaterial({ map:crowdTex, roughness:1 });
const accentMat = new THREE.MeshStandardMaterial({ roughness:0.6, side:THREE.DoubleSide });
const flat = (w, d, mat, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI/2; m.position.set(40, y, z); m.receiveShadow = true; scene.add(m); return m; };
flat(900, 420, groundMat, 0, -60);
flat(900, 30, laneMat, 0.02, 0);                                   // the lane Beni runs in
for(const z of [-15, 15, -45]) flat(900, 0.9, lineMat, 0.04, z);   // lane lines
const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
box(900, 26, 3, wallMat, 40, 13, -78);
box(900, 3, 4, lineMat, 40, 27, -78);
[[40, -100], [70, -125], [100, -150]].forEach(([y, z]) => box(900, 30, 26, standMat, 40, y, z));

// things that scroll past: dashes on the lane lines and Mondo boards along the wall
const scroll = [];
for(let i=0;i<14;i++){
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.9), lineMat); dash.rotation.x = -Math.PI/2;
  dash.position.set(-150 + i*40, 0.05, -30); dash.receiveShadow = true; scene.add(dash); scroll.push({ o:dash, span:560 });
}
// advertising boards: the Mondo wordmark, printed from the real logo SVG
const adTex = (()=>{
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const draw = img => {
    x.fillStyle = '#ffffff'; x.fillRect(0,0,1024,256);
    if(img) x.drawImage(img, 242, 36, 540, 115);
    x.fillStyle = '#B93A24'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '700 40px -apple-system, Helvetica, Arial, sans-serif'; x.letterSpacing = '26px'; x.fillText('ROBOTICS', 525, 200);
    tex.needsUpdate = true;
  };
  draw(null);
  const im = new Image(); im.onload = () => draw(im); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(LOGO_SVG.mondo);
  return tex;
})();
const adMat = new THREE.MeshStandardMaterial({ map:adTex, roughness:0.7 });
for(let i=0;i<7;i++){
  const board = new THREE.Mesh(new THREE.PlaneGeometry(64, 16), adMat);
  board.position.set(-70 + i*105, 13, -76.4); scene.add(board); scroll.push({ o:board, span:735 });
}
// ---- weather: changes every 1000 points (clear → rain → night → snow → sunset → …) ----
const WEATHERS = [
  { name:'Clear',  tint:'#ffffff', amt:0,    dim:1,    sun:1.9,  hemi:0.75, light:'#ffffff', rain:0, snow:0, wet:0 },
  { name:'Rain',   tint:'#8fa0b4', amt:0.7,  dim:0.72, sun:0.8,  hemi:0.6,  light:'#cfd8e6', rain:1, snow:0, wet:1 },
  { name:'Night',  tint:'#1c2a52', amt:0.9,  dim:0.36, sun:0.45, hemi:0.3, light:'#9fb4ff', rain:0, snow:0, wet:0.3 },
  { name:'Snow',   tint:'#e6edf5', amt:0.65, dim:0.95, sun:1.1,  hemi:0.95, light:'#eef4ff', rain:0, snow:1, wet:0 },
  { name:'Sunset', tint:'#ff9a5c', amt:0.6,  dim:0.92, sun:1.5,  hemi:0.55, light:'#ffb070', rain:0, snow:0, wet:0 },
];
const W0 = pick('weather', WEATHERS.length);
let wFrom = W0, wAt = wFrom, wMix = 1;
const Wn = {}, wTint = new THREE.Color(), wLight = new THREE.Color(), tmpW = new THREE.Color();     // the blended weather right now
function blendWeather(){
  const a = WEATHERS[wFrom], b = WEATHERS[wAt];
  for(const k of ['amt','dim','sun','hemi','rain','snow','wet']) Wn[k] = lerp(a[k], b[k], wMix);
  wTint.set(a.tint).lerp(tmpW.set(b.tint), wMix); wLight.set(a.light).lerp(tmpW.set(b.light), wMix);
}
blendWeather();
let obstaclePaint = null;                           // set once the obstacle materials exist
const colour = { sky:new THREE.Color(), ground:new THREE.Color(), lane:new THREE.Color(), wall:new THREE.Color(), stand:new THREE.Color(), accent:new THREE.Color(), cone:new THREE.Color() };
const tmpC = new THREE.Color();
const THEME0 = pick('theme', THEMES.length);
let themeAt = THEME0, themeMix = 1, themeFrom = themeAt;
function paintTheme(){
  const a = THEMES[themeFrom], b = THEMES[themeAt];
  for(const k in colour) colour[k].set(a[k]).lerp(tmpC.set(b[k]), themeMix);
  colour.sky.lerp(wTint, Wn.amt).multiplyScalar(Wn.dim);                       // weather greys, darkens or warms the sky
  for(const k of ['ground','lane']) colour[k].lerp(tmpC.set('#ffffff'), Wn.snow*0.5);     // snow settles on the track
  for(const k of ['ground','lane','wall','stand']) colour[k].multiplyScalar(lerp(1, 0.3 + 0.7*Wn.dim, 0.9));
  sun.intensity = Wn.sun; sun.color.copy(wLight); hemi.intensity = Wn.hemi;
  groundMat.roughness = lerp(0.95, 0.28, Wn.wet); laneMat.roughness = lerp(0.92, 0.22, Wn.wet);      // a wet track shines
  document.documentElement.style.setProperty('--ink', Wn.dim < 0.62 ? '#f1f4fa' : '#141a24');
  scene.background = colour.sky; scene.fog.color.copy(colour.sky);
  groundMat.color.copy(colour.ground); laneMat.color.copy(colour.lane); wallMat.color.copy(colour.wall);
  standMat.color.copy(colour.stand); accentMat.color.copy(colour.accent);
  if(obstaclePaint) obstaclePaint(colour.cone);        // cones and bars change colour with the surface so they always stand out
  document.documentElement.style.setProperty('--sky', '#' + colour.sky.getHexString());
}
paintTheme();

// ---- the runner -----------------------------------------------------------
// A runner supplies: root (Object3D, origin on the floor, facing +X), halfLen, standTop, duckTop, shape (optional:
// a promise settled when its final parts are in place),
// lift() (how far its underside is off the floor), and update(dt, g) to animate itself from the
// game state g = { speed, y, vy, air, duck, dead, running }.
function beniRunner(){
  const rig = createBeni();
  const CLASSIC = { body:'#f1f1ee', ear:'#ee4a2a', wheel:'#b6b9bf' };
  rig.setColors(CLASSIC);
  const root = new THREE.Group(); rig.root.rotation.y = RUNNER_YAW; root.add(rig.root);   // faces along the track, turned a little to the camera
  let t = 0, spin = 0, fold = 0, tuck = 0, pitch = 0, ear = 0, eye = 1, nod = 0, blinkIn = 2, sway = 0;
  const ease = k => { k = clamp(k, 0, 1); return k*k*(3-2*k); };
  const to = (v, target, rate, dt) => v + (target - v)*Math.min(1, rate*dt);
  return {
    root, halfLen:5.5, standTop:21.5, duckTop:16.6, shape:rig.realShape,
    lift: () => tuck,
    paint(colors, gloss){ rig.setColors(colors || CLASSIC); rig.setFinish(!!gloss); },     // wear the colours picked on the model page
    update(dt, g){
      t += dt; if(!g.dead) spin += g.speed*dt/DIM.WHEEL_R;
      const ground = !g.air && !g.dead;
      fold = to(fold, g.duck && !g.air && !g.dead ? 1 : 0, g.duck ? 22 : 16, dt);      // down: crouch low
      tuck = to(tuck, g.air ? 2.6 : 0, g.air ? 9 : 22, dt);
      const stretch = g.air ? clamp(g.vy/JUMP_V, 0, 1)*1.3 : 0;
      const bob = ground && g.running ? Math.sin(t*10)*0.13 : 0;
      pitch = to(pitch, g.dead ? (g.sinceOver < 0.4 ? -0.5 : 0.1) : (g.running ? 0.07 : 0) + (g.air ? -g.vy*0.0011 : 0), g.dead ? 14 : 10, dt);
      ear = to(ear, g.dead ? -1.15 : g.duck && !g.air ? -1.0 : g.air ? clamp(-g.vy*0.003, -0.4, 0.5)
              : g.running ? -0.12 + Math.sin(t*15)*0.05 : 0, 14, dt);
      nod = to(nod, g.dead ? 0.1 : g.duck ? 0.14 : 0, 12, dt);
      blinkIn -= dt; if(blinkIn < -0.12 || g.still) blinkIn = 2 + Math.random()*3;
      sway = to(sway, g.still ? 0 : 1, 2, dt);                 // arriving from the model page it holds still, then starts to look about
      eye = to(eye, g.dead ? (Math.sin(g.sinceOver*22) > 0 || g.sinceOver > 1 ? 0.3 : 0.9) : blinkIn < 0 ? 0 : 1, 30, dt);
      // down: a deep crouch with a forward bow; the wheels stay on the track and keep rolling
      const k = ease(fold);
      rig.stance({ h:lerp(DIM.STAND_H + stretch + bob, 6.9, k), pitch:pitch + 0.22*k, zL:lerp(DIM.STAND_Z, -1.0, k), zR:lerp(DIM.STAND_Z, -1.0, k),
                   liftL:tuck, liftR:tuck*0.85 });
      rig.spin(spin); rig.setEyes(eye);
      rig.ears[0].rotation.x = rig.EAR_REST + ear; rig.ears[1].rotation.x = rig.EAR_REST + ear*0.9;
      rig.headTilt.rotation.x = nod; rig.headYaw.rotation.y = g.dead ? 0.1 + Math.sin(g.sinceOver*9)*0.5*Math.exp(-1.3*g.sinceOver) : g.running ? 0.1 : RUNNER_HEAD + Math.sin(t*0.8)*0.15*sway;   // dazed: the head wobbles to a stop
      root.position.y = g.y; root.position.x = g.dead ? g.kx : 0; rig.update(camera);
    },
  };
}
const runner = beniRunner();                         // another runner only has to supply the same fields
scene.add(runner.root);

// ---- arriving from the model page -----------------------------------------------------------
// While the move is on, the world is drawn, covered by plain sky (the veil), and Beni is drawn
// again on top: at first only Beni is there, exactly as on the model page, then the track appears
// around it as the camera pulls back.
const onVeilLayer = () => runner.root.traverse(o => o.layers.enable(1));   // layer 1 = just Beni, for the pass on top of the veil
onVeilLayer(); runner.shape?.then(onVeilLayer);                    // again once the detailed parts are in place
scene.traverse(o => { if(o.isLight) o.layers.enable(1); });
const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ transparent:true, depthTest:false, depthWrite:false, toneMapped:false, fog:false }));
veil.position.z = -0.5; veil.frustumCulled = false;
const veilScene = new THREE.Scene(); veilScene.add(veil);
const veilCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
let veilAmt = 0;
function draw(){
  renderer.render(scene, camera);
  if(veilAmt <= 0.001) return;
  veil.material.opacity = veilAmt; veil.material.color.copy(colour.sky);
  renderer.autoClear = false;
  renderer.render(veilScene, veilCam);
  renderer.clearDepth(); camera.layers.set(1); scene.background = null;
  renderer.render(scene, camera);
  scene.background = colour.sky; camera.layers.set(0); renderer.autoClear = true;
}

// ---- obstacles -------------------------------------------------------------
const M = {
  cone:  new THREE.MeshStandardMaterial({ color:0xff6a1f, roughness:0.55 }),
  white: new THREE.MeshStandardMaterial({ color:0xf7f7f4, roughness:0.6 }),
  dark:  new THREE.MeshStandardMaterial({ color:0x24262b, roughness:0.6 }),
  ball:  new THREE.MeshStandardMaterial({ color:0xd8ee3a, roughness:1 }),
};
obstaclePaint = c => M.cone.color.copy(c); paintTheme();
const shadow = o => { o.traverse(m => { if(m.isMesh) m.castShadow = m.receiveShadow = true; }); return o; };
// every obstacle of a kind has the same shapes, so they are made once and shared (nothing to free when one goes)
const GEO = {
  coneBase:new THREE.BoxGeometry(8.6, 0.7, 8.6), coneBody:new THREE.CylinderGeometry(0.85, 3.4, 10.4, 28), coneBand:new THREE.CylinderGeometry(1.74, 2.36, 2.5, 28),
  hurdlePost:new THREE.CylinderGeometry(0.5, 0.5, 15.5, 12), hurdleFoot:new THREE.BoxGeometry(8, 0.7, 1.3), hurdleSeg:new THREE.BoxGeometry(1.3, 3, 3),
  gatePost:new THREE.CylinderGeometry(0.7, 0.7, 32, 12), gateFoot:new THREE.BoxGeometry(10, 0.7, 1.6),
  gateSeg:[new THREE.BoxGeometry(3.2, 4.2, 3), new THREE.BoxGeometry(3.2, 3.4, 3)], gateMark:new THREE.PlaneGeometry(13, 13),
  ball:new THREE.SphereGeometry(3.5, 32, 20),
};
function makeCone(){
  const g = new THREE.Group();
  const base = new THREE.Mesh(GEO.coneBase, M.cone); base.position.y = 0.35;
  const body = new THREE.Mesh(GEO.coneBody, M.cone); body.position.y = 5.9;
  const band = new THREE.Mesh(GEO.coneBand, M.white); band.position.y = 6.3;
  g.add(base, body, band); return shadow(g);
}
function makeHurdle(){
  const g = new THREE.Group();
  for(const z of [-13, 13]){
    const post = new THREE.Mesh(GEO.hurdlePost, M.white); post.position.set(0, 7.75, z);
    const foot = new THREE.Mesh(GEO.hurdleFoot, M.dark); foot.position.set(-2.5, 0.35, z);
    g.add(post, foot);
  }
  for(let i=0;i<9;i++){                           // striped bar
    const seg = new THREE.Mesh(GEO.hurdleSeg, i%2 ? M.dark : M.white); seg.position.set(0, 15.5, -12 + i*3);
    g.add(seg);
  }
  return shadow(g);
}
const downTex = (()=>{                             // "go under" arrow painted on the track
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.strokeStyle = '#ffffff'; x.lineWidth = 16; x.lineCap = x.lineJoin = 'round';
  for(const y of [34, 70]){ x.beginPath(); x.moveTo(30, y); x.lineTo(64, y+30); x.lineTo(98, y); x.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
})();
const downMat = new THREE.MeshBasicMaterial({ map:downTex, transparent:true, opacity:0.85, depthWrite:false });
function makeGate(){                               // two bars across the lane, too tall to jump: fold down and slide under
  const g = new THREE.Group();
  for(const z of [-15.5, 15.5]){
    const post = new THREE.Mesh(GEO.gatePost, M.white); post.position.set(0, 16, z);
    const foot = new THREE.Mesh(GEO.gateFoot, M.dark); foot.position.set(0, 0.35, z);
    g.add(post, foot);
  }
  for(const [y, geo] of [[20.2, GEO.gateSeg[0]], [28.5, GEO.gateSeg[1]]]) for(let i=0;i<10;i++){        // striped bars
    const seg = new THREE.Mesh(geo, i%2 ? M.cone : M.white); seg.position.set(0, y, -13.5 + i*3);
    g.add(seg);
  }
  shadow(g);
  const mark = new THREE.Mesh(GEO.gateMark, downMat);         // arrows on the track just before it
  mark.rotation.set(-Math.PI/2, 0, Math.PI/2); mark.position.set(-17, 0.07, 0); g.add(mark);
  return g;
}
const ballMat = (()=>{                            // the seam painted on every ball
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0,0,256,128); x.strokeStyle = '#9aa0a8'; x.lineWidth = 7;
  x.beginPath(); for(let i=0;i<=256;i+=4) x.lineTo(i, 64 + Math.sin(i/256*Math.PI*4)*34); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = M.ball.clone(); m.map = t; return m;
})();
function makeBall(){ return shadow(new THREE.Mesh(GEO.ball, ballMat)); }
// rain streaks and snowflakes: one cloud of particles each, falling through the view
const NP = 1400, pp = new Float32Array(NP*3).map((_, i) => i%3 === 0 ? -80 + Math.random()*320 : i%3 === 1 ? Math.random()*110 : -75 + Math.random()*150);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP*6), 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color:0xdfe9f7, transparent:true, opacity:0, fog:false })); rain.frustumCulled = false; scene.add(rain);
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP*3), 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color:0xffffff, size:1.5, transparent:true, opacity:0, fog:false, depthWrite:false })); snow.frustumCulled = false; scene.add(snow);
function fall(dt, wind){
  const raining = Wn.rain > 0.02, snowing = Wn.snow > 0.02;
  rain.visible = raining; snow.visible = snowing; rain.material.opacity = 0.55*Wn.rain; snow.material.opacity = 0.9*Wn.snow;
  if(!raining && !snowing) return;
  const vy = raining ? -260 : -24, vx = raining ? -40 - wind*0.5 : -8 - wind*0.6, r = rainGeo.attributes.position.array, s = snowGeo.attributes.position.array;
  for(let i=0;i<NP;i++){
    let x = pp[i*3] + (vx + (snowing ? Math.sin(pp[i*3+1]*0.2 + i)*10 : 0))*dt, y = pp[i*3+1] + vy*dt; const z = pp[i*3+2];
    if(y < 0 || x < -90){ y = y < 0 ? 110 : y; x = -80 + Math.random()*320; }
    pp[i*3] = x; pp[i*3+1] = y;
    if(raining){ const j = i*6; r[j] = x; r[j+1] = y; r[j+2] = z; r[j+3] = x - vx*0.03; r[j+4] = y - vy*0.03; r[j+5] = z; }
    else { const j = i*3; s[j] = x; s[j+1] = y; s[j+2] = z; }
  }
  (raining ? rainGeo : snowGeo).attributes.position.needsUpdate = true;
}
const obstacles = [];
function add(kind, x){
  const o = kind === 'cone' ? makeCone() : kind === 'hurdle' ? makeHurdle() : kind === 'gate' ? makeGate() : makeBall();
  const ob = kind === 'cone'   ? { w:2.6, y0:0, y1:9.6, extra:0 }
           : kind === 'hurdle' ? { w:1.0, y0:0, y1:16.2, extra:0 }
           : kind === 'gate'   ? { w:1.8, y0:18.0, y1:40, extra:0 }
           :                     { w:2.9, y0:19.4, y1:26, extra:34, fly:22.6 };
  Object.assign(ob, { kind, o, x });
  o.position.set(x, ob.fly || 0, 0); scene.add(o); obstacles.push(ob); return ob;
}
function spawn(){
  const r = Math.random();
  if(r < 0.42 || g.score < 25){ const n = 1 + Math.floor(Math.random()*Math.min(3, 1 + g.score/140));
    for(let i=0;i<n;i++) add('cone', SPAWN_X + i*8.2); }                       // jump
  else if(r < 0.64) add(g.score < 60 ? 'gate' : 'hurdle', SPAWN_X);          // jump (hurdle) …
  else if(r < 0.86 || g.score < 130) add('gate', SPAWN_X);                    // … or fold down and go under
  else add('ball', SPAWN_X + 10);                                             // duck
  g.gap = Math.max(58, g.speed*(0.95 + Math.random()*1.05));
}
const UNDER = new Set(['gate', 'ball']);             // what you go under; everything else you jump
function clearObstacles(){ for(const ob of obstacles) scene.remove(ob.o); obstacles.length = 0; }
// knocked-over cones fall like dominoes: a falling cone shoves the cone in front of it along the track and tips it
// over when it reaches its body, so no cone ever passes through another. Corners of the base, body foot and tip:
const CONE_BASE = [], CONE_BODY = [];
for(const z of [-4.3, 4.3]) for(const x of [-4.3, 4.3]) CONE_BASE.push([x,0,z], [x,0.7,z]);
for(const [y,r] of [[0.7,3.4],[11.1,0.85]]) CONE_BODY.push([r,y,0], [-r,y,0], [0,y,r], [0,y,-r]);
const CONE_ALL = CONE_BASE.concat(CONE_BODY);
// how far a cone reaches back and forward along the track, as it is tipped (about z, then turned about y)
function coneSpan(ob, pts){ const th = -ob.o.rotation.z, c = Math.cos(th), s = Math.sin(th), cy = Math.cos(ob.o.rotation.y), sy = Math.sin(ob.o.rotation.y);
  let lo = Infinity, hi = -Infinity;
  for(const [x,y,z] of pts){ const v = (x*c + y*s)*cy + z*sy; if(v < lo) lo = v; if(v > hi) hi = v; }
  return [ob.o.position.x + lo, ob.o.position.x + hi]; }
let side = 1;
function knock(ob, vx, vz = 0, yaw = (side = -side)*(0.12 + Math.random()*0.2)){   // each one falls a little to one side
  ob.falling = true; ob.hitAt = 0; ob.vx = vx; ob.vz = vz; ob.o.rotation.order = 'YXZ'; ob.o.rotation.y = yaw; }
const AWAY = 0.72*Math.PI;                             // falling away from the camera, a little back the way Beni goes
function fallStep(c, dt){ c.hitAt += dt; const th = Math.min(1.86, c.hitAt*c.hitAt*26);
  c.o.rotation.z = -th; c.o.position.y = 4.3*Math.sin(th);                  // tips over its front edge and ends on its side, tip on the track
  c.o.position.x += c.vx*dt; c.o.position.z += c.vz*dt; const k = Math.exp(-4*dt); c.vx *= k; c.vz *= k; }   // and slides on
function topple(row, dt){
  for(const c of row) if(c.falling) fallStep(c, dt);
  for(const c of g.away) if(c.falling) fallStep(c, dt);
    else if((c.knockIn -= dt) <= 0) knock(c, 100*Math.cos(AWAY), -100*Math.sin(AWAY), AWAY);
  for(let i=0; i+1<row.length; i++){ const a = row[i], b = row[i+1];
    const front = coneSpan(a, CONE_ALL)[1], deep = front - coneSpan(b, CONE_ALL)[0] - 0.45;   // standing in a row their bases just touch
    if(deep <= 0) continue;
    b.o.position.x += deep;                                                                       // shoved along by its base …
    if(b.falling) b.vx = Math.max(b.vx, a.vx);
    else if(a.falling && coneSpan(a, CONE_BODY)[1] >= front - 0.01){ knock(b, a.vx + 8); a.vx *= 0.5; }   // … and knocked over once the leaning body reaches it
  }
}

// ---- game state --------------------------------------------------------------
let deaths = 0, best = 0; try{ best = +localStorage.getItem('beni-run-best') || 0; }catch(e){}
const g = {};
// one place that puts every part of the game state back: ready (title), run (a fresh run)
function reset(state){
  Object.assign(g, { state, paused:false, speed:state === 'run' ? SPEED0 : 0, boost:1, y:0, vy:0, air:false, duck:false, dead:false,
    running:state === 'run', score:0, gap:95, sinceOver:0, flash:0, cues:0, cued:null, hit:null, row:null, away:null, kx:0, kvx:0, shake:0 });
  $('cue').classList.remove('show'); $('score').style.transform = '';
}
reset('ready');
function saveBest(){ if(g.score > best){ best = Math.floor(g.score); try{ localStorage.setItem('beni-run-best', best); }catch(e){} } }
addEventListener('pagehide', saveBest);                 // a record set on a run that is left half-way still counts
const pad = n => String(Math.floor(n)).padStart(5, '0');
let shown = '';
function hud(){ const now = pad(g.score) + pad(Math.max(best, g.score)); if(now === shown) return; shown = now;    // only when a digit changes
  $('score').textContent = pad(g.score); $('best').textContent = 'HI ' + pad(Math.max(best, g.score)); }
const say = text => { $('live').textContent = text; };  // read out by screen readers; the score itself is not, it changes too often
function message(title, sub){ $('msg').classList.toggle('show', !!title); $('msgTitle').textContent = title || ''; $('msgSub').textContent = sub || ''; }
let noteT;
function weatherNote(name){ const c = $('note'); c.textContent = name; c.classList.add('show'); clearTimeout(noteT); noteT = setTimeout(()=>c.classList.remove('show'), 1800); }
function start(){
  clearObstacles();
  reset('run');
  themeFrom = themeAt = THEME0; themeMix = 1;
  wFrom = wAt = W0; wMix = 1; blendWeather(); paintTheme();
  message(); hud(); say('Running');
  if(duckWanted()) setDuck(true);
}
// Beni is longer than the gaps in a row of cones, so thrown back after jumping part of a row it comes down on the
// cones it jumped: those are knocked over too, away from the camera and out from under it, as it bounces off
const BENI_BOX = new THREE.Box3();
function knockAway(hit){
  g.away = [];
  const row = [];                                      // the jumped part of the hit cone's row, nearest first
  for(let i = obstacles.indexOf(hit) - 1, x = hit.x; i >= 0; i--){ const o = obstacles[i];
    if(o.kind !== 'cone' || x - o.x > 20) break; row.push(o); x = o.x; }
  if(!row.length) return;
  const r = runner.root; BENI_BOX.setFromObject(r);
  const back = r.position.x - BENI_BOX.min.x, front = BENI_BOX.max.x - r.position.x, low = BENI_BOX.min.y - r.position.y;
  let x = g.kx, y = g.y, vx = g.kvx, vy = g.vy;
  for(let t = 0; t < 2; t += 1/120){                    // the flight the loop below will play
    x += vx/120; vx *= Math.exp(-3.5/120); vy = y > 0 || vy > 0 ? vy - GRAVITY/120 : 0; y = Math.max(0, y + vy/120);
    if(vy > 0) continue;                                 // on the way up it is leaving them
    for(const o of row) if(!g.away.includes(o) && x + front > o.x - 4.3 && x - back < o.x + 4.3 && y + low < 12){
      o.knockIn = 0.05 + 0.04*g.away.length; g.away.push(o); }
  }
}
function over(ob){
  g.state = 'over'; g.dead = true; g.running = false; g.sinceOver = 0; $('cue').classList.remove('show');
  // Beni stops where it touched the obstacle (never inside it) and is thrown back with a little bounce
  g.hit = ob; g.kx = Math.min(0, ob.x - ob.w - runner.halfLen); g.kvx = -30 - g.speed*0.35; g.vy = Math.max(g.vy, 0) + 85; g.shake = CALM.matches ? 0 : 1;
  knockAway(ob);
  ob.hitAt = 0; ob.push = 20 + g.speed*0.45;
  if(ob.kind === 'cone'){ g.row = obstacles.filter(o => o.kind === 'cone' && o.x >= ob.x); knock(ob, ob.push); }   // it and the cones in front of it
  feel.chirp('crash');
  saveBest();
  deaths++; hud(); message('Game over', PHONE ? 'Tap to run again' : 'Space or tap to run again');
  say(`Game over. Score ${Math.floor(g.score)}, best ${best}. ${PHONE ? 'Tap' : 'Space or tap'} to run again.`);
}
// paused: by P, by Escape when opened by itself, or when the window loses focus mid-run; any jump goes on
function pause(on){
  if(on === g.paused || (on && g.state !== 'run')) return;
  g.paused = on; jumpHeld = fastHeld = duckKey = false; duckPointers.clear(); fastPointers.clear(); g.duck = false;
  if(on){ message('Paused', PHONE ? 'Tap to go on' : 'Space or tap to go on'); say('Paused'); } else { message(); say('Running'); }
}
// a phone held upright: the game waits (and pauses mid-run) until it is turned sideways
const UPRIGHT = matchMedia('(orientation: portrait) and (pointer: coarse)');
const upright = () => UPRIGHT.matches && !DEMO && !Q.has('ff');
const showUpright = () => document.documentElement.classList.toggle('upright', upright());
UPRIGHT.addEventListener?.('change', showUpright); showUpright();
function jump(){
  if(H && !H.playing) return;                    // still arriving from the model page
  if(upright()) return;
  if(g.paused) return pause(false);
  if(g.state === 'ready') return start();
  if(g.state === 'over'){ if(g.sinceOver > 0.6) start(); return; }
  if(!g.air){ g.vy = JUMP_V; g.air = true; g.duck = false; feel.chirp('hop'); }
}
// duck lasts as long as ↓ or a finger on the lower part is held, through jumps and landings
let duckKey = false; const duckPointers = new Set();
const fastPointers = new Set();                     // fingers held on the middle of the screen: run faster
const duckWanted = () => duckKey || duckPointers.size > 0;
function setDuck(on){
  if(H && !H.playing) on = false;
  if(g.state !== 'run' || g.paused){ g.duck = false; return; }
  if(on && !g.duck && !g.air) feel.chirp('crouch');
  g.duck = on;
}

// ---- input: Space / ↑ / tap = jump (hold for a full jump), ↓ = duck (in the air: drop faster), hold → = run faster ----
// On a touch screen the screen is three bands: tap the top to jump, hold the middle to run faster, hold the bottom to fold.
let jumpHeld = false, fastHeld = false;
addEventListener('keydown', e=>{
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  if(e.key === 'Escape' && H && H.playing){ e.preventDefault(); H.leave(); return; }      // back to the model page
  if(e.key === 'Escape' || e.key === 'p' || e.key === 'P'){ e.preventDefault(); if(!e.repeat) pause(!g.paused); return; }
  if(e.key === 'm' || e.key === 'M'){ if(!e.repeat){ setSound(!feel.T.sound); if(feel.T.sound) feel.wake(); } return; }
  if(['ArrowRight', 'd', 'D'].includes(e.key)){ e.preventDefault(); if(!fastHeld && g.state === 'run') feel.chirp('spin'); fastHeld = true; }   // the wheels' whoo as Beni speeds up
  else if([' ', 'ArrowUp', 'w', 'W'].includes(e.key)){ e.preventDefault(); if(!e.repeat){ jumpHeld = true; jump(); } }
  else if(['ArrowDown', 's', 'S'].includes(e.key)){ e.preventDefault(); duckKey = true; setDuck(true); }
});
addEventListener('keyup', e=>{
  if(['ArrowRight', 'd', 'D'].includes(e.key)) fastHeld = false;
  else if([' ', 'ArrowUp', 'w', 'W'].includes(e.key)) jumpHeld = false;
  else if(['ArrowDown', 's', 'S'].includes(e.key)){ duckKey = false; setDuck(duckWanted()); }
});
// the cue is also a button: press it to jump, or hold it to fold
$('cue').addEventListener('pointerdown', e=>{ e.stopPropagation(); if($('cue').dataset.act === 'fold'){ duckPointers.add(e.pointerId); setDuck(true); } else { jumpHeld = true; jump(); } });
const cvs = renderer.domElement;
const zoneAt = y => y < innerHeight/3 ? 'jump' : y < innerHeight*2/3 ? 'fast' : 'fold';   // the three bands of a touch screen
cvs.addEventListener('pointerdown', e=>{
  const playing = g.state === 'run' && !g.paused && !(H && !H.playing) && !upright();
  if(!playing){ jumpHeld = true; jump(); return; }                             // start, go on, run again: a tap anywhere
  const zone = e.pointerType === 'mouse' ? (e.clientY > innerHeight*0.68 ? 'fold' : 'jump') : zoneAt(e.clientY);   // a mouse: low = fold, the rest = jump
  if(zone === 'fold'){ duckPointers.add(e.pointerId); setDuck(true); }
  else if(zone === 'fast'){ if(!fastPointers.size && !fastHeld) feel.chirp('spin'); fastPointers.add(e.pointerId); }
  else { jumpHeld = true; jump(); }
});
for(const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e=>{ jumpHeld = false; duckPointers.delete(e.pointerId); fastPointers.delete(e.pointerId); setDuck(duckWanted()); });
addEventListener('blur', ()=>{ jumpHeld = fastHeld = duckKey = false; duckPointers.clear(); fastPointers.clear(); g.duck = false; if(!H && !DEMO) pause(true); });
document.addEventListener('visibilitychange', ()=>{ if(document.hidden && !DEMO) pause(true); });
// sound follows the model page's Speaker switch (and its saved choice when the game is opened by itself); M or the button switches it
function setSound(on){ feel.T.sound = on; if(H) H.sound = on; else try{ localStorage.setItem('beni-speaker-on', on ? 'yes' : 'no'); }catch(e){}
  const b = $('sound'); b.textContent = on ? '🔊 Sound on' : '🔇 Sound off'; b.setAttribute('aria-pressed', String(on)); }
{ let on = false; try{ on = localStorage.getItem('beni-speaker-on') === 'yes'; }catch(e){} if(H) on = !!H.sound; setSound(on); }
$('sound').addEventListener('click', ()=>{ setSound(!feel.T.sound); if(feel.T.sound) feel.wake(); });

// plays by itself in ?demo=1
function autopilot(){
  const half = runner.halfLen, next = obstacles.find(o => o.x + o.w > -half);
  let duck = false;
  if(next){
    const dx = next.x - next.w - half;
    if(next.kind === 'ball' || next.kind === 'gate') duck = dx < (g.speed + next.extra)*0.3;
    else if(!g.air && dx < g.speed*0.2) jump();
  }
  jumpHeld = true; setDuck(duck);
}

// ---- loop -----------------------------------------------------------------------
const TITLE = ['Beni Run', PHONE ? 'Tap anywhere to start'                    // the bands on screen say the rest
                                 : 'Space or tap to start  ·  ↑ jump  ·  ↓ duck  ·  hold → to speed up  ·  P pause'];
// on a touch screen, faint guides show the three bands while the game waits (ready or paused) and fade once it runs
let zonesShown = null;
function guides(){ const on = PHONE && !DEMO && (g.state === 'ready' || g.paused) && !(H && !H.playing);
  if(on !== zonesShown){ zonesShown = on; $('zones').classList.toggle('show', on); } }
message(...TITLE); hud();
if(DEMO) start();
// ?ff=N plays N seconds instantly before the first frame (test renders); with ?demo=1 it plays itself
if(Q.has('ff')){ if(g.state !== 'run') start(); let top = 0;
  for(let i=0;i<FF*60;i++){ step(1/60); top = Math.max(top, g.score); }
  console.log('FF ' + JSON.stringify({ score:Math.floor(g.score), top:Math.floor(top), deaths, state:g.state,
    hit:g.hit && { kind:g.hit.kind, tilt:+g.hit.o.rotation.z.toFixed(2), y:+g.hit.o.position.y.toFixed(2), x:+g.hit.o.position.x.toFixed(1) }, beniX:+(g.kx || 0).toFixed(1) })); }
let last = performance.now();
function step(dt){
  let move = 0;                                       // how far the world slides this step
  if(g.state === 'run'){
    if(DEMO) autopilot();
    g.boost += ((fastHeld || fastPointers.size ? BOOST : 1) - g.boost)*Math.min(1, dt*BOOST_RATE);
    g.speed = Math.min(SPEED_MAX, SPEED0 + g.score*SPEED_PER_POINT)*g.boost;
    move = g.speed*dt;
    const before = Math.floor(g.score/100); g.score += move*0.1;
    if(Math.floor(g.score/100) > before){ feel.chirp('score'); if(!CALM.matches) g.flash = 1; }
    const th = (Math.floor(g.score/THEME_EVERY) + THEME0) % THEMES.length;
    if(th !== themeAt){ themeFrom = themeAt; themeAt = th; themeMix = 0; }
    // jump physics: letting go early cuts the jump short; holding duck in the air drops faster
    if(g.air){
      const grav = GRAVITY*(g.duck ? 2.6 : (!jumpHeld && g.vy > 0) ? 2.2 : 1);
      g.vy -= grav*dt; g.y += g.vy*dt;
      if(g.y <= 0){ g.y = 0; g.vy = 0; g.air = false; feel.chirp('land'); if(duckWanted()) setDuck(true); }
    }
    // obstacles
    const lastX = obstacles.length ? obstacles[obstacles.length-1].x : -Infinity;
    if(lastX < SPAWN_X - g.gap) spawn();
    const bottom = g.y + runner.lift(), top = g.y + (g.duck && !g.air ? runner.duckTop : runner.standTop);
    for(const ob of obstacles){
      ob.x -= (g.speed + ob.extra)*dt; ob.o.position.x = ob.x;
      if(ob.kind === 'ball'){ ob.o.rotation.z += dt*9; ob.o.position.y = ob.fly + Math.sin(ob.x*0.08)*0.5; }
      if(Math.abs(ob.x) < ob.w + runner.halfLen && bottom < ob.y1 && top > ob.y0){ over(ob); break; }
    }
  }
  if(g.state === 'run'){
    while(obstacles.length && obstacles[0].x < GONE_X) scene.remove(obstacles.shift().o);
    // a reminder arrow for the first few obstacles of a run
    const ahead = obstacles.find(o => o.x - o.w > runner.halfLen), cue = $('cue');
    if(ahead && ahead !== g.cued && ahead.x < g.speed*0.9 + 20){ g.cued = ahead; g.cues++; }
    const show = g.cues <= 8 && ahead && ahead === g.cued;
    cue.classList.toggle('show', !!show);
    if(show){ const under = UNDER.has(ahead.kind);
      cue.textContent = PHONE ? (under ? '↓  fold: hold the bottom' : '↑  jump: tap the top') : under ? '↓  fold' : '↑  jump'; cue.dataset.act = under ? 'fold' : 'jump'; }
    // the world slides past
    grainTex.offset.x += move/(900/14); crowdTex.offset.x += move/(900/7);
    for(const s of scroll){ s.o.position.x -= move; if(s.o.position.x < -150) s.o.position.x += s.span; }
    hud();
  } else if(g.state === 'over'){
    g.sinceOver += dt;
    g.kx += g.kvx*dt; g.kvx *= Math.exp(-3.5*dt);
    g.vy -= GRAVITY*dt; g.y += g.vy*dt;
    if(g.y <= 0){ g.y = 0; if(g.vy < -60){ g.vy = -g.vy*0.32; feel.chirp('land'); } else g.vy = 0; }
    const ob = g.hit;                                   // what it hit reacts too
    if(ob){ ob.hitAt += dt; const u = ob.hitAt; ob.push *= Math.exp(-4*dt);
      if(ob.kind === 'cone') topple(g.row, dt);
      else if(ob.kind === 'hurdle'){ const th = Math.min(Math.PI/2 - 0.08, u*u*26); ob.o.rotation.z = -th; ob.o.position.x += ob.push*dt;
        ob.o.position.y = 1.5*Math.sin(th); }                                   // tips over its front edge onto the track, away from Beni
      else if(ob.kind === 'gate') ob.o.rotation.z = -0.1*Math.sin(u*34)*Math.exp(-4*u);                                                       // rattles
      else { ob.o.position.x += (50 + ob.push)*dt; ob.o.position.y = Math.max(3.5, ob.o.position.y + (95 - 330*u)*dt); ob.o.rotation.z += dt*14; }   // the ball bounces off
    }
    if(DEMO && g.sinceOver > 1.5) start();
  }
  if(g.state === 'run'){ const w = (Math.floor(g.score/WEATHER_EVERY) + W0) % WEATHERS.length;
    if(w !== wAt){ wFrom = wAt; wAt = w; wMix = 0; weatherNote(WEATHERS[w].name); } }
  const changing = themeMix < 1 || wMix < 1;
  if(themeMix < 1) themeMix = Math.min(1, themeMix + dt/1.6);
  if(wMix < 1){ wMix = Math.min(1, wMix + dt/3); blendWeather(); }
  if(changing) paintTheme();
  fall(dt, g.state === 'run' ? g.speed : 0);
  g.shake = Math.max(0, (g.shake || 0) - dt*3.2);                             // a short camera shake on a crash
  cvs.style.transform = g.shake ? `translate(${Math.sin(g.sinceOver*70)*7*g.shake}px, ${Math.cos(g.sinceOver*55)*5*g.shake}px)` : '';
  if(g.flash > 0){ g.flash = Math.max(0, g.flash - dt*1.6); $('score').style.transform = `scale(${1 + g.flash*0.25})`; }
  runner.update(dt, g);
}
// ---- the move to and from the model page (H is the model page's side of it) ----
let woreColors, woreGloss, wasPlaying = false;
function handoff(){
  const T = timeline(H.p);
  if(H.colors !== woreColors || H.gloss !== woreGloss){ woreColors = H.colors; woreGloss = H.gloss; runner.paint?.(H.colors, H.gloss); }
  if(!!H.sound !== feel.T.sound) setSound(!!H.sound);
  aim(cameraAt(H.start || runnerCamera(camera.aspect), runnerCamera(camera.aspect), H.start ? T.cam : 1));
  veilAmt = T.veil; g.still = !H.playing;
  H.sky = '#' + colour.sky.getHexString();                 // the model page puts the same sky behind its own Beni
  document.body.classList.toggle('arriving', !H.playing);
  if(H.playing && !wasPlaying && g.state === 'ready') message(...TITLE);
  if(!H.playing && wasPlaying){                            // leaving: stop where it is and stand ready for next time
    saveBest(); reset('ready'); jumpHeld = fastHeld = duckKey = false; duckPointers.clear(); fastPointers.clear(); message(); hud();
  }
  if(!H.playing && g.state === 'ready' && T.veil >= 1 && obstacles.length) clearObstacles();   // out of sight behind the veil
  wasPlaying = H.playing;
}
if(H){
  $('back').addEventListener('click', e => { if(e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); H.leave(); });
  document.body.classList.add('arriving'); veilAmt = 1; g.still = true;
  step(0); draw();                                         // one full picture now, so the first frame of the move does not stall
  H.tick = dt => { handoff(); step(dt); draw(); };         // during the move the model page calls this, so both pictures show the same instant
  H.ready = true;
}
(function loop(now=performance.now()){
  requestAnimationFrame(loop);
  const dt = clamp((now-last)/1000, 0, 0.05); last = now;      // the first frame's timestamp can be earlier than `last`
  if(document.hidden) return;
  if(H){ if(!H.playing || H.dir) return; handoff(); }          // parked behind the model page, or the model page is driving
  if(!upright() && !g.paused) step(dt);                       // held upright or paused: the world waits
  guides(); draw(); window.__beniStarted = true;
})();
