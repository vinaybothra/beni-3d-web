// Beni (Mondo Robotics), the realistic version: detailed parts (parts/beni-parts.bin) on a jointed rig,
// with built-in shapes from code as the fallback.
// Sizes and joint positions come from the official robot description (reference/open-beni_beni.mjcf.xml);
// shapes come from photos of a real unit (reference/own-beni_photo-*.jpg) and Mondo's product images.
// Shared by the viewer (beni3d.js) and the game (game.js).
//
// Units: 1 = 1 cm. The robot faces +Z, up is +Y, its left side is +X.
// root (on the floor) → base (hip axis) → head (yaw → tilt → ears), two legs (hip → knee → wheel).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOGO_SVG } from '../shared/logos.js';

// what this version's scene looks like around the robot (read by the shared page script)
export const SCENE = { rim:{ color:0xffffff, intensity:0.6 } };   // plain white, as bright as v1's blue one

export const DIM = {
  L1: 7.0,          // hip → knee
  L2: 7.5,          // knee → wheel axle
  REACH_MIN: 3.2,   // hip → axle with the knee fully bent (real knee limit)
  REACH_MAX: 13.4,  // …and fully stretched
  HIP_X: 4.8,       // hip joints sit this far either side of the centre
  TRACK: 9.59,      // wheel centres sit this far either side of the centre
  WHEEL_R: 4.10,    // to the tops of the tread blocks
  AXLE_H: 4.10,     // wheel axle above the floor
  STAND_H: 10.95,   // hip axis above the floor when standing
  STAND_Z: -1.31,   // wheel axle sits this far behind the hip axis when standing
  BELLY_H: 4.0,     // hip axis height with the body resting on the floor
  HEIGHT: 23.4, WIDTH: 20.3, LENGTH: 15.1,
  LEDS: 14,         // RGBW LEDs: seven behind each eye
};

// ---- geometry helpers ---------------------------------------------------
function rrShape(w, h, r){
  const s = new THREE.Shape(), x = -w/2, y = -h/2;
  s.moveTo(x+r, y); s.lineTo(x+w-r, y); s.absarc(x+w-r, y+r, r, -Math.PI/2, 0);
  s.lineTo(x+w, y+h-r); s.absarc(x+w-r, y+h-r, r, 0, Math.PI/2);
  s.lineTo(x+r, y+h); s.absarc(x+r, y+h-r, r, Math.PI/2, Math.PI);
  s.lineTo(x, y+r); s.absarc(x+r, y+r, r, Math.PI, Math.PI*1.5);
  return s;
}
// points around a rounded rectangle, counter-clockwise
function rrRing(w, h, r, k){
  r = Math.min(r, w/2, h/2);
  const cx = [w/2-r, -(w/2-r), -(w/2-r), w/2-r], cy = [h/2-r, h/2-r, -(h/2-r), -(h/2-r)], pts = [];
  for(let c=0;c<4;c++) for(let i=0;i<=k;i++){
    const a = c*Math.PI/2 + (i/k)*Math.PI/2; pts.push([cx[c]+r*Math.cos(a), cy[c]+r*Math.sin(a)]);
  }
  return pts;
}
// Skin stretched over rounded-rectangle sections placed along Z (p must increase).
// Each section: { p, w, h, r, ox, oy, cut }. `cut` flattens everything below that height, which
// turns a full shell into a cap (used for the hood on top of the head).
function loft(secs, k=8){
  const N = 4*(k+1), pos = [], uv = [], idx = [];
  for(const s of secs) rrRing(s.w, s.h, s.r, k).forEach(([x,y], j)=>{
    y += s.oy||0; if(s.cut !== undefined) y = Math.max(y, s.cut);
    pos.push(x+(s.ox||0), y, s.p); uv.push(4*Math.abs(j/N-0.5), s.p*0.25);
  });
  for(let i=0;i<secs.length-1;i++) for(let j=0;j<N;j++){
    const a = i*N+j, b = i*N+(j+1)%N, c = a+N, d = b+N; idx.push(a,b,c, b,d,c);
  }
  const L = secs.length-1, c0 = pos.length/3, c1 = c0+1, mid = s => Math.max(s.oy||0, s.cut ?? -1e9);
  pos.push(secs[0].ox||0, mid(secs[0]), secs[0].p, secs[L].ox||0, mid(secs[L]), secs[L].p); uv.push(0,0, 0,0);
  for(let j=0;j<N;j++) idx.push(c0,(j+1)%N,j, c1,L*N+j,L*N+(j+1)%N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// extra sections that round a loft off beyond section s (dir = +1 or -1 along Z), ordered outward
function roundOff(s, R, dir, n=7){
  const out = [];
  for(let i=1;i<=n;i++){ const t = i/n*Math.PI/2, ins = R*(1-Math.cos(t));
    out.push({ ...s, p:s.p+dir*R*Math.sin(t), w:s.w-2*ins, h:s.h-2*ins, r:Math.max(0.02, s.r-ins) }); }
  return out;
}
// side outline of a leg link: a circle R1 at (0,0) and a circle R2 at (d,0) joined by tangents
function linkShape(d, R1, R2){
  const a = Math.PI/2 - Math.asin((R1-R2)/d), s = new THREE.Shape();
  s.absarc(0, 0, R1, a, 2*Math.PI-a, false);
  s.absarc(d, 0, R2, -a, a, false);
  s.closePath(); return s;
}
// lathe around Y from [radius, height] pairs.
// Profiles must run bottom → top, outer wall first, or every face ends up inside-out
// (run them top → bottom on purpose for the inside of a cup or funnel).
const lathe = (pts, seg=64) => new THREE.LatheGeometry(pts.map(([r,y])=>new THREE.Vector2(r,y)), seg);
const TO_Z = Math.PI/2;      // rotateX(TO_Z): a lathe's +Y axis becomes +Z (forward)

// ---- textures -----------------------------------------------------------
function grainTexture(){        // fine moulded-plastic grain (used as a bump map)
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), d = x.createImageData(256,256);
  for(let i=0;i<d.data.length;i+=4){ const v = 112+Math.random()*32|0; d.data[i]=d.data[i+1]=d.data[i+2]=v; d.data[i+3]=255; }
  x.putImageData(d,0,0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4,4); return t;
}
function radialTexture(stops, size=256){
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size/2,size/2,0, size/2,size/2,size/2);
  stops.forEach(([o,col])=>g.addColorStop(o,col)); x.fillStyle = g; x.fillRect(0,0,size,size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function labelTexture(draw, w, h){
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---- the robot ----------------------------------------------------------
export function createBeni(){
  const grain = grainTexture();
  const plastic = (color, o={}) => new THREE.MeshPhysicalMaterial({ color, roughness:0.56, metalness:0,
    bumpMap:grain, bumpScale:0.35, envMapIntensity:0.6, ...o });
  const mats = {
    body:  plastic(0xf1f1ee),
    ear:   plastic(0xe24a30, { roughness:0.7 }),
    slot:  new THREE.MeshStandardMaterial({ color:0x7a2010, roughness:0.6 }),
    tyre:  new THREE.MeshStandardMaterial({ color:0xacaeb1, roughness:0.9 }),
    stud:  new THREE.MeshStandardMaterial({ color:0xacaeb1, roughness:0.9, flatShading:true }),
    hub:   new THREE.MeshStandardMaterial({ color:0xc3c5c9, roughness:0.66 }),
    dark:  new THREE.MeshStandardMaterial({ color:0x17181b, roughness:0.45 }),
    glass: new THREE.MeshPhongMaterial({ color:0x05060a, specular:0x3a3f4a, shininess:90 }),   // a glint from the lights only, no mirrored room: dark from every angle
    ring:  new THREE.MeshStandardMaterial({ color:0x2b2e35, roughness:0.3, metalness:0.5 }),
    metal: new THREE.MeshStandardMaterial({ color:0xd0d3d8, roughness:0.26, metalness:0.92 }),
    screw: new THREE.MeshStandardMaterial({ color:0x9da1a8, roughness:0.4, metalness:0.6 }),
  };
  const rig = { mats, onUpdate:null };
  const mesh = (parent, geo, mat, x=0, y=0, z=0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x,y,z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  const group = (parent, x=0, y=0, z=0) => { const g = new THREE.Group(); g.position.set(x,y,z); parent.add(g); return g; };
  const screw = (parent, x, y, z, axis='x', r=0.13) => {       // small recessed screw head
    const g = new THREE.CylinderGeometry(r, r, 0.05, 16);
    if(axis === 'x') g.rotateZ(Math.PI/2); else if(axis === 'z') g.rotateX(Math.PI/2);
    return mesh(parent, g, mats.screw, x, y, z);
  };

  const root = rig.root = new THREE.Group();
  const base = rig.base = group(root, 0, DIM.STAND_H, 0);

  // ---- body ---------------------------------------------------------------------------------
  // front block, lofted bottom → top so the upper front can lean back
  { const sec = (y, w, d, zc, r) => ({ p:y, w, h:d, oy:-zc, r });
    const core = [ sec(-2.75, 7.86, 10.1, 1.75, 1.75), sec(-0.75, 7.86, 10.1, 1.75, 1.75),
                   sec(0.3, 7.82, 9.9, 1.65, 1.75), sec(2.75, 7.7, 9.3, 1.35, 1.75) ];
    const g = loft([...roundOff(core[0], 1.15, -1).reverse(), ...core, ...roundOff(core[3], 1.12, 1)]);
    g.rotateX(-Math.PI/2);                       // loft axis → up; ring "height" → depth
    mesh(base, g, mats.body);
  }
  // obstacle sensors low on the front: dark lenses set flush with the shell (nothing sticks out)
  rig.sensors = [];
  for(const s of [1,-1]){
    const g = group(base, s*2.4, -1.55, 6.775); g.rotation.y = s*0.12;         // follows the curve of the front corner
    rig.sensors.push(g);
    const plug = new THREE.CylinderGeometry(0.74, 0.74, 0.5, 40); plug.rotateX(TO_Z); mesh(g, plug, mats.dark, 0, 0, -0.28);
    mesh(g, new THREE.CircleGeometry(0.72, 40), mats.glass, 0, 0, 0.012);
    mesh(g, new THREE.RingGeometry(0.3, 0.37, 32), mats.ring, 0, 0, 0.04);
    mesh(g, new THREE.CircleGeometry(0.05, 12), new THREE.MeshBasicMaterial({ color:0x7f93bd }), -0.14, 0.14, 0.06);
  }
  // rear block behind the hips, tapering towards the back
  { const rear = { p:-7.2, w:4.9, h:5.0, oy:0.3, r:1.25 }, front = { p:-2.4, w:6.9, h:6.4, oy:0.2, r:1.5 };
    mesh(base, loft([...roundOff(rear, 1.05, -1).reverse(), rear, front]), mats.body);
  }
  // hip flanges on the body sides, feet, a couple of screws
  for(const s of [1,-1]){
    const fl = lathe([[0,0],[2.95,0],[2.95,0.32],[2.8,0.5],[0,0.5]]); fl.rotateZ(-s*Math.PI/2);
    mesh(base, fl, mats.body, s*3.7, 0, 0);
    for(const z of [4.7,-1.6]) mesh(base, new THREE.CylinderGeometry(0.38,0.32,0.3,20), mats.body, s*2.3, -3.98, z);
    screw(base, s*3.95, -2.55, 3.4); screw(base, s*3.95, 2.2, 3.4);
  }
  // brand badge on the upper front, at the robot's left (as on the real unit), printed from the real wordmark SVG
  { const c = document.createElement('canvas'); c.width = 512; c.height = 144;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const x = c.getContext('2d'); let img = null;
    rig.paintBadge = (color='#d9382a') => {
      x.clearRect(0,0,512,144); x.fillStyle = color; x.beginPath(); x.roundRect(4,4,504,136,68); x.fill();
      if(img){                                   // wordmark in white: tint an off-screen copy
        const t = document.createElement('canvas'); t.width = 400; t.height = 85;
        const tx = t.getContext('2d'); tx.drawImage(img, 0, 0, 400, 85);
        tx.globalCompositeOperation = 'source-in'; tx.fillStyle = '#ffffff'; tx.fillRect(0,0,400,85);
        x.drawImage(t, 56, 30);
      }
      tex.needsUpdate = true; rig.onUpdate?.();
    };
    const im = new Image(); im.onload = () => { img = im; rig.paintBadge(rig.badgeColor); };
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(LOGO_SVG.mondo);
    rig.paintBadge();
    const b = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.44),
      new THREE.MeshBasicMaterial({ map:tex, transparent:true, depthWrite:false, toneMapped:false }));
    b.position.set(1.7, 1.35, 6.37); b.rotation.x = -0.24; base.add(b); rig.badge = b;
  }
  // low pedestal under the head
  mesh(base, lathe([[0,0],[2.6,0],[2.6,0.4],[0,0.4]]), mats.body, 0, 3.78, 0);

  // ---- head: yaw → tilt → goggle housing, eye bezels, camera, rear deck, ears -------------------
  const headYaw = rig.headYaw = group(base, 0, 3.69, 0);
  mesh(headYaw, lathe([[0,0],[2.75,0],[2.9,0.12],[2.9,0.72],[2.78,0.85],[0,0.85]]), mats.body, 0, 0.42, 0);   // neck disc
  const tilt = rig.headTilt = group(headYaw, 0, 0.9, 0);
  const TY = 2.61, EX = 3.6;                    // eye centre height and half spacing
  const FACE_Z = 4.2, LENS_Z = 4.52, LENS_R = 2.05;
  // main housing: one rounded shell across both eyes (nearly a stadium at the front)
  { const a = { p:-1.6, w:11.9, h:4.7, r:1.7, oy:TY-0.05 }, b = { p:1.5, w:12.1, h:4.9, r:2.2, oy:TY }, c = { p:FACE_Z, w:12.2, h:5.0, r:2.45, oy:TY };
    const g = loft([...roundOff(a, 0.6, -1).reverse(), a, b, c, ...roundOff(c, 0.22, 1, 3)], 10), p = g.attributes.position;
    for(let i=0;i<p.count;i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i);      // the shallow dip in the top between the eyes
      if(y > TY+1.4) p.setY(i, y - 0.32*Math.exp(-(x*x)/(1.7*1.7))*THREE.MathUtils.smoothstep(z, -1.5, 3)); }
    g.computeVertexNormals(); mesh(tilt, g, mats.body);
  }
  // rear deck: lower and narrower, between the ears
  { const rear = { p:-5.2, w:8.4, h:3.9, oy:TY-0.35, r:0.9 }, front = { p:-1.6, w:8.8, h:3.9, oy:TY-0.35, r:0.9 };
    mesh(tilt, loft([...roundOff(rear, 0.6, -1).reverse(), rear, front]), mats.body);
    mesh(tilt, new THREE.CircleGeometry(0.11, 16).rotateX(-Math.PI/2), mats.dark, 0, TY+1.605, -3.4);
  }
  // eyes: thick bezel rings standing proud of the face, the lit lens sunk into each
  rig.eyes = [];
  for(const s of [1,-1]){
    const bez = lathe([[2.5,3.4],[2.5,4.78],[2.42,4.93],[2.28,5.0],[2.14,4.97]], 72); bez.rotateX(TO_Z);
    mesh(tilt, bez, mats.body, s*EX, TY, 0);
    const wallMat = new THREE.MeshBasicMaterial({ color:0x555a66 });          // inside of the bezel: catches the eye's light
    const wall = lathe([[2.14,4.97],[LENS_R,4.86],[LENS_R,LENS_Z-0.02]], 72); wall.rotateX(TO_Z);
    const wallMesh = mesh(tilt, wall, wallMat, s*EX, TY, 0); wallMesh.castShadow = false;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const lens = mesh(tilt, new THREE.CircleGeometry(LENS_R, 64), new THREE.MeshBasicMaterial({ map:tex, toneMapped:false }), s*EX, TY, LENS_Z);
    lens.castShadow = false;
    const haloMat = new THREE.SpriteMaterial({ map:radialTexture([[0,'rgba(255,255,255,0.9)'],[0.35,'rgba(255,255,255,0.35)'],[1,'rgba(255,255,255,0)']]),
      blending:THREE.AdditiveBlending, depthWrite:false, depthTest:false, transparent:true, opacity:0.5 });   // no depth test: a billboard would cut through the lens
    const halo = new THREE.Sprite(haloMat); halo.scale.set(7,7,1); halo.position.set(s*EX, TY, 5.05); tilt.add(halo);
    rig.eyes.push({ lens, halo, haloMat, wallMat, wall:wallMesh, tex, ctx:canvas.getContext('2d') });
    screw(tilt, s*6.13, TY-0.3, -0.9);
  }
  // camera between the eyes: its own little housing, dark glass, lens rings
  { const cam = rig.camera = group(tilt, 0, TY-0.3, FACE_Z);
    mesh(cam, new RoundedBoxGeometry(2.3, 2.4, 1.3, 3, 0.3), mats.body, 0, 0, 0);
    mesh(cam, new THREE.ShapeGeometry(rrShape(1.8, 1.8, 0.22), 8), mats.glass, 0, 0, 0.655);
    mesh(cam, new THREE.RingGeometry(0.4, 0.56, 40), mats.ring, 0, -0.05, 0.66);
    mesh(cam, new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ color:0x05070c }), 0, -0.05, 0.661);
    mesh(cam, new THREE.CircleGeometry(0.075, 16), new THREE.MeshBasicMaterial({ color:0xdfe8ff }), 0.2, 0.22, 0.663);
  }
  // ears: thick rubbery paddles hinged on the sides of the rear deck, leaning back; coin-slot screw at the hinge
  rig.ears = [];
  rig.EAR_REST = -0.55;
  for(const s of [1,-1]){
    const boss = new THREE.CylinderGeometry(0.8, 0.8, 0.7, 24); boss.rotateZ(Math.PI/2);
    mesh(tilt, boss, mats.body, s*4.4, TY-0.2, -3.5);
    const ear = group(tilt, s*5.05, TY-0.2, -3.5); ear.rotation.x = rig.EAR_REST;
    const g = new THREE.ExtrudeGeometry(rrShape(2.7, 7.2, 0.4),
      { depth:0.9, bevelEnabled:true, bevelThickness:0.2, bevelSize:0.2, bevelSegments:4, curveSegments:10 });
    g.translate(0.35, 2.4, -0.45); g.rotateY(Math.PI/2);        // hinge 1.4 from the lower end, towards the front edge
    mesh(ear, g, mats.ear);
    const cap = new THREE.CylinderGeometry(0.5, 0.5, 0.1, 32); cap.rotateZ(Math.PI/2);
    mesh(ear, cap, mats.ear, s*0.66, 0, 0);
    const slot = mesh(ear, new THREE.BoxGeometry(0.03, 0.12, 0.8), mats.slot, s*0.715, 0, 0); slot.rotation.x = 0.5;
    rig.ears.push(ear);
  }

  // ---- legs: hip → thigh → knee → shank → wheel -----------------------------------------------
  rig.legs = [];
  const mapShank = new THREE.Matrix4().set(0,0,1,0, -1,0,0,0, 0,-1,0,0, 0,0,0,1);   // outline along -Y, thickness along X
  const warnTex = labelTexture((x, w, h) => {                    // "watch your finger" label near the knee
    x.fillStyle = '#d9382a'; x.textBaseline = 'middle'; x.font = `800 ${h*0.3}px -apple-system, Helvetica, Arial, sans-serif`;
    x.fillText('!', w*0.04, h*0.3); x.font = `700 ${h*0.25}px -apple-system, Helvetica, Arial, sans-serif`;
    x.fillText('Watch', w*0.14, h*0.2); x.fillText('your', w*0.14, h*0.5); x.fillText('finger', w*0.14, h*0.8);
    x.strokeStyle = '#d9382a'; x.lineWidth = h*0.05; x.strokeRect(w*0.64, h*0.22, w*0.26, h*0.5);
    x.beginPath(); x.moveTo(w*0.6, h*0.86); x.lineTo(w*0.94, h*0.86); x.stroke();
  }, 256, 128);
  for(const s of [1,-1]){
    const hip = group(base, s*DIM.HIP_X, 0, 0);
    const bossG = new THREE.CylinderGeometry(2.3, 2.3, 1.9, 56); bossG.rotateZ(Math.PI/2); mesh(hip, bossG, mats.body);
    // thigh beam: slim at the hip, bulky at the knee (the knee motor lives there), chamfered edges
    const tg = new THREE.ExtrudeGeometry(linkShape(DIM.L1, 1.4, 2.05),
      { depth:1.8, bevelEnabled:true, bevelThickness:0.55, bevelSize:0.55, bevelSegments:2, curveSegments:28 });
    tg.rotateY(Math.PI/2); tg.translate(s > 0 ? 1.45 : -3.25, 0, 0);
    mesh(hip, tg, mats.body);
    // metal knee cap with a dimple, service panel and screw near the hip, warning label on top
    const kc = lathe([[0,0],[0.74,0],[0.74,0.08],[0.66,0.15],[0.2,0.15],[0.12,0.1],[0,0.1]], 36); kc.rotateZ(-s*Math.PI/2);
    mesh(hip, kc, mats.metal, s*3.8, 0, -DIM.L1);
    const pg = new THREE.ExtrudeGeometry(rrShape(2.1, 1.5, 0.35), { depth:0.05, bevelEnabled:true, bevelThickness:0.03, bevelSize:0.03, bevelSegments:2, curveSegments:8 });
    pg.rotateY(s*Math.PI/2); mesh(hip, pg, mats.body, s*3.8, 0, -1.4);
    screw(hip, s*3.9, 0, -2.1);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), new THREE.MeshBasicMaterial({ map:warnTex, transparent:true, depthWrite:false, toneMapped:false }));
    lab.rotation.set(-Math.PI/2 - 0.093, 0, s*Math.PI/2); lab.position.set(s*2.35, 2.56, -6.1); hip.add(lab);

    const knee = group(hip, s*2.4, 0, -DIM.L1);
    const sg = new THREE.ExtrudeGeometry(linkShape(DIM.L2, 0.5, 1.5),
      { depth:0.5, bevelEnabled:true, bevelThickness:0.25, bevelSize:0.25, bevelSegments:4, curveSegments:20 });
    sg.applyMatrix4(mapShank); sg.translate(s > 0 ? -0.05 : -0.45, 0, 0);
    mesh(knee, sg, mats.hub);
    // hub motor: a smooth drum reaching 1.95 in from the wheel's inner face, with a 45° chamfer at its end
    const drum = lathe([[0,0],[2.56,0],[2.56,1.0],[2.48,1.08],[1.66,1.9],[1.5,1.95],[0,1.95]], 64); drum.rotateZ(s*Math.PI/2);
    mesh(knee, drum, mats.hub, s*1.12, -DIM.L2, 0);

    const wheel = group(knee, s*1.12, -DIM.L2, 0);
    buildWheel(wheel, s, mats, mesh);
    rig.legs.push({ hip, knee, wheel, side:s });
  }

  // names for picking: which part of the robot a mesh belongs to
  const tag = (o, part) => o.traverse(c => { c.userData.part = part; });
  tag(base, 'body'); tag(headYaw, 'head'); rig.ears.forEach(e => tag(e, 'ear'));
  rig.legs.forEach(l => { tag(l.hip, 'leg'); tag(l.wheel, 'wheel'); });

  // ---- pose ---------------------------------------------------------------
  // Put one leg's wheel axle at (z, y) relative to the hip, in the body's own frame. The knee stays
  // behind, and the reach is held inside what the real knee can do. `swing` then turns the whole
  // folded leg about the hip (how the wheels come up beside the body when Beni lies down).
  rig.leg = (i, z, y, swing=0) => {
    const { L1, L2 } = DIM, leg = rig.legs[i];
    let d = Math.hypot(z, y) || 1e-6; const lim = Math.min(DIM.REACH_MAX, Math.max(DIM.REACH_MIN, d));
    if(d !== lim){ z *= lim/d; y *= lim/d; d = lim; }
    const th = Math.atan2(y, z) - Math.acos((L1*L1 + d*d - L2*L2)/(2*L1*d));     // thigh direction
    const a = th + Math.PI;                                                       // thigh angle below horizontal, towards the rear
    const sz = z - L1*Math.cos(th), sy = y - L1*Math.sin(th);
    const b = Math.atan2(sz, -sy) - a;                                            // knee angle
    leg.hip.rotation.x = -(a - swing); leg.knee.rotation.x = -b;
  };
  // Whole-body stance: hip height h, pitch (positive = nose down), roll (positive = leaning to its
  // left), and where each wheel sits (z behind/ahead of the hip, lift above the floor).
  // The wheels stay on the floor unless lifted or swung.
  rig.stance = ({ h=DIM.STAND_H, pitch=0, roll=0, zL=DIM.STAND_Z, zR=DIM.STAND_Z, liftL=0, liftR=0, swing=0 } = {}) => {
    base.position.y = h; base.rotation.set(pitch, 0, roll);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    [[zL, liftL, 1], [zR, liftR, -1]].forEach(([Z, lift, side], i) => {
      const Y = DIM.AXLE_H + lift - h;                    // where the axle must be, relative to the hip axis centre, in the world
      const A = Y*cp + Z*sp;                              // …turned into the pitched and rolled body's frame
      rig.leg(i, -Y*sp + Z*cp, (A - side*DIM.TRACK*sr)/cr, swing);
    });
  };
  rig.spin = (left, right=left) => { rig.legs[0].wheel.rotation.x = left; rig.legs[1].wheel.rotation.x = right; };

  // ---- eyes: 14 RGBW LEDs, seven in a ring behind each lens ------------------------------------
  // LEDs 0–6 are the left eye, 7–13 the right, each ring running clockwise from the top.
  const UNLIT = [0.015, 0.016, 0.02];             // an unlit lens reads black
  let frame = null, eyesDirty = true;
  rig.eyeLevel = 1; rig.glow = [1,1,1];
  const unpack = c => { const w = c & 255;              // packed 0xRRGGBBWW → [r,g,b] 0..1 with white mixed in
    return [(c>>>24)&255, (c>>>16)&255, (c>>>8)&255].map(v => Math.min(255, v+w)/255); };
  rig.setLeds = f => {                                  // null = plain glow colour; anything but a full frame counts as null
    const next = Array.isArray(f) && f.length >= rig.eyes.length*7 ? f.map(c => Array.isArray(c) ? c : unpack(+c || 0)) : null;
    if(next === null && frame === null) return; frame = next; eyesDirty = true; };
  rig.setEyes = k => { k = Math.min(1, Math.max(0, +k || 0)); if(k !== rig.eyeLevel){ rig.eyeLevel = k; eyesDirty = true; } };   // 1 = fully lit, 0 = off (blink)
  const css = (c, a) => `rgba(${c.map(v => Math.round(255*Math.min(1, Math.max(0, v)))).join(',')},${a})`;
  function paintEyes(){
    eyesDirty = false;
    const S = 128, R = S*0.27, k = rig.eyeLevel;
    rig.eyes.forEach((e, ei) => {
      const x = e.ctx, avg = [0,0,0];
      x.globalCompositeOperation = 'source-over'; x.fillStyle = css(UNLIT, 1); x.fillRect(0,0,S,S);
      x.globalCompositeOperation = 'lighter';
      for(let i=0;i<7;i++){
        const c = (frame ? frame[ei*7+i] : rig.glow).map(v => Math.pow(v*k, 0.6));   // LEDs read brighter than their numbers
        c.forEach((v,j) => avg[j] += v/7);
        const a = -Math.PI/2 + i*2*Math.PI/7, px = S/2 + Math.cos(a)*R, py = S/2 + Math.sin(a)*R;
        const g = x.createRadialGradient(px, py, 0, px, py, S*0.52);
        g.addColorStop(0, css(c, 0.44)); g.addColorStop(0.5, css(c, 0.2)); g.addColorStop(1, css(c, 0));
        x.fillStyle = g; x.fillRect(0,0,S,S);
      }
      // the diffuser shows a cooler, violet ring towards its edge
      x.globalCompositeOperation = 'multiply';
      const v = x.createRadialGradient(S/2,S/2,0, S/2,S/2,S/2);
      v.addColorStop(0,'#ffffff'); v.addColorStop(0.7,'#ffffff'); v.addColorStop(0.9,'#c2c0ff'); v.addColorStop(1,'#8f8ce6');
      x.fillStyle = v; x.fillRect(0,0,S,S);
      e.tex.needsUpdate = true;
      e.haloMat.color.setRGB(avg[0], avg[1], avg[2]); e.bright = Math.max(avg[0], avg[1], avg[2]);
      e.wallMat.color.setRGB(0.03 + 0.8*avg[0]*0.76, 0.03 + 0.8*avg[1]*0.75, 0.04 + 0.85*avg[2]);
    });
  }
  // call once per drawn frame: repaints the eyes if they changed; the glow only shows from the front
  const fwd = new THREE.Vector3(), toCam = new THREE.Vector3(), wp = new THREE.Vector3();
  rig.update = camera => {
    if(eyesDirty) paintEyes();
    tilt.getWorldDirection(fwd); tilt.getWorldPosition(wp); toCam.copy(camera.position).sub(wp).normalize();
    const facing = Math.max(0, fwd.dot(toCam))**1.5;
    for(const e of rig.eyes) e.haloMat.opacity = 0.42 * facing * (e.bright ?? 1);
  };
  // colours: body shell, ears (+ badge), wheels, eye glow
  rig.setColors = ({ body, ear, wheel, glow='#ffffff' }) => {
    mats.body.color.set(body); mats.ear.color.set(ear);
    mats.slot.color.set(ear).multiplyScalar(0.45);
    mats.tyre.color.set(wheel); mats.stud.color.set(wheel);
    mats.hub.color.set(wheel).lerp(new THREE.Color(0xffffff), 0.22);
    const g = new THREE.Color(glow); rig.glow = [g.r, g.g, g.b].map(v => Math.pow(v, 1/2.2)); eyesDirty = true;
    rig.badgeColor = '#' + new THREE.Color(ear).getHexString(); rig.paintBadge(rig.badgeColor);
  };
  // the four battery lights on the back: lit while awake, one per quarter of charge; the next one pulses while charging
  rig.battery = []; let batteryShown = -1;
  rig.setBattery = (pct, charging, t=0) => {
    if(!rig.battery.length) return false;
    const n = pct > 0 ? Math.min(4, Math.ceil(pct/25)) : 0, pulse = charging && n < 4 ? 0.5 + 0.5*Math.sin(t*4) : 0;
    const low = n <= 1 && pct < 15, key = n*10 + Math.round(pulse*8) + (low ? 100 : 0); if(key === batteryShown) return false; batteryShown = key;
    rig.battery.forEach((m, i) => { const k = i < n ? 1 : i === n ? pulse : 0;
      m.material.color.copy(BATTERY_OFF).lerp(low ? BATTERY_LOW : BATTERY_ON, k); });
    return true;
  };
  rig.setFinish = gloss => {
    for(const m of [mats.body, mats.ear]){ m.roughness = gloss ? 0.3 : (m === mats.ear ? 0.7 : 0.56); m.clearcoat = gloss ? 0.5 : 0; m.clearcoatRoughness = 0.25; m.bumpScale = gloss ? 0.12 : 0.35; }
  };

  rig.stance();
  rig.realShape = loadRealShape(rig, mats).catch(e => { console.warn('detailed parts not used:', e.message); return false; });
  return rig;
}

// ---- the real robot's surfaces --------------------------------------------------------------
// When parts/beni-parts.bin is there, its parts replace the built-in shapes on the same joints, so every
// pose, animation and colour keeps working; without it (or with ?real=0) the built-in shapes stay.
// The file holds one node per part, placed as the robot stands with its wheels under its hips.
const REAL_URL = new URL('./parts/beni-parts.bin', import.meta.url);
const REAL_POINTS = 79005;                           // points in all twelve parts of that file; another file needs the numbers below fitted again
// steel screw heads seated in the recesses on the left side (mirrored on the right): where, how big, and on which part
const REAL_SCREWS = [ { at:[4.64, 19.16, -1.788], r:0.5, hex:0.2, on:'ear' },       // centred in each recess, filling it
                      { at:[8.07, 8.463, -6.071], r:0.45, hex:0.17, on:'thigh' } ];
const REAL_HIP = { floor:3.3, inner:3.45, out:6.1, drum:3.42, socket:3.4 };   // socket floor deep inside, drum from inner to out (from the middle); radii
const REAL_AXLE = { x:6.75, y:4.102, z:0.03, cap:1.95, r:2.573, cone:0.45, len:1.5 };   // each wheel's inner hub: a closed round band from the leg out to the tyre
const REAL_NECK = { r:2.48, bottom:16.0, top:16.97 };   // the collar between body and head (heights from the floor in the standing pose)
const BATTERY_ON = new THREE.Color(0x8dffc8), BATTERY_LOW = new THREE.Color(0xffa040), BATTERY_OFF = new THREE.Color(0x24272d);
const REAL_BATTERY = { xs:[1.5, 0.5, -0.5, -1.5], y:1.613, z:-9.02, w:0.26, h:0.46 };   // the slots on the battery pack, robot's left to right
const REAL_POSE = { h:11.947, z:0.03 };              // hip height and wheel position the file was made in
const REAL_EYE = { x:3.29, y:2.60, z:5.70, scale:0.854 };   // lenses in the head-tilt frame: the eye face is dished, r 1.75 inside a raised lip
const REAL_SENSOR = { x:3.02, y:-1.597, z:7.31, scale:1.1 };   // obstacle sensors: flush discs on the flat front (base frame)
const REAL_CAMERA = { y:1.905, z:5.666, tilt:-0.26 };          // camera window between the eyes, leaning back (head-tilt frame)
const REAL_BADGE = { x:2.19, y:2.168, z:6.885, tilt:-0.918, w:1.12, h:0.85 };   // over the moulded wordmark (1.6 × 0.3) on the sloping upper front
async function loadRealShape(rig, mats){
  // ?real=0 keeps the built-in shapes (quicker on a slow connection, and handy to compare)
  const ask = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('real');
  if(ask === '0') return false;
  const res = await fetch(REAL_URL, { signal:AbortSignal.timeout?.(30000) });
  if(!res.ok) throw new Error(`parts file answered ${res.status}`);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await res.arrayBuffer(), '');
  const [L, R] = rig.legs;
  const where = Object.assign(Object.create(null), { body:[rig.base,'body',mats.body], head:[rig.headTilt,'head',mats.body],
    earL:[rig.ears[0],'ear',mats.ear], earR:[rig.ears[1],'ear',mats.ear],
    thighL:[L.hip,'leg',mats.body], thighR:[R.hip,'leg',mats.body], shankL:[L.knee,'leg',mats.hub], shankR:[R.knee,'leg',mats.hub],
    tyreL:[L.wheel,'wheel',mats.tyre], tyreR:[R.wheel,'wheel',mats.tyre], hubL:[L.wheel,'wheel',mats.hub], hubR:[R.wheel,'wheel',mats.hub] });
  // the fitted numbers above belong to this exact file: every part must be there, with the same number of points
  const found = {}; gltf.scene.traverse(n => { if(n.isMesh && n.name in where) found[n.name] = n.geometry.attributes.position.count; });
  const missing = Object.keys(where).filter(k => !found[k]), points = Object.values(found).reduce((a, b) => a + b, 0);
  if(missing.length) throw new Error('parts file lacks ' + missing.join(', '));
  if(points !== REAL_POINTS) throw new Error(`parts file has ${points} points, expected ${REAL_POINTS}`);
  // stand the rig the way the file was made, so each part can be moved into its joint's frame
  const keep = { yaw:rig.headYaw.rotation.y, tilt:rig.headTilt.rotation.x, ears:rig.ears.map(e => e.rotation.x),
                 spin:rig.legs.map(l => l.wheel.rotation.x) };
  rig.stance({ h:REAL_POSE.h, zL:REAL_POSE.z, zR:REAL_POSE.z });
  rig.headYaw.rotation.y = 0; rig.headTilt.rotation.x = 0; rig.ears.forEach(e => e.rotation.x = rig.EAR_REST); rig.spin(0);
  rig.root.updateMatrixWorld(true);
  const rootInv = rig.root.matrixWorld.clone().invert();
  // the built-in shapes go, except the lit lenses, which move into the real eyes
  const lit = new Set(rig.eyes.flatMap(e => [e.lens, e.halo]));          // the real eye's own lip replaces the lens wall
  const glass = rig.camera.children[1];                                   // looked up before the housing in front of it goes
  rig.sensors.forEach(g => g.traverse(o => lit.add(o))); rig.camera.children.slice(1).forEach(o => lit.add(o)); lit.add(rig.badge);
  const gone = []; rig.root.traverse(o => { if((o.isMesh || o.isSprite) && !lit.has(o)) gone.push(o); });
  const kept = new Set(); rig.root.traverse(o => { if(o.geometry && !gone.includes(o)) kept.add(o.geometry); });
  for(const o of gone){ o.removeFromParent(); if(!kept.has(o.geometry)) o.geometry.dispose(); }   // the materials are shared and stay
  // the small dark and printed details move onto the real surfaces
  rig.sensors.forEach((g, i) => { const s = i ? -1 : 1;
    g.position.set(s*REAL_SENSOR.x, REAL_SENSOR.y, REAL_SENSOR.z); g.rotation.set(0, 0, 0); g.scale.setScalar(REAL_SENSOR.scale); });
  rig.camera.position.set(0, REAL_CAMERA.y, REAL_CAMERA.z); rig.camera.rotation.x = REAL_CAMERA.tilt;
  glass.scale.set(0.92, 0.8, 1);                    // the glass fits the smaller window
  rig.badge.position.set(REAL_BADGE.x, REAL_BADGE.y, REAL_BADGE.z); rig.badge.rotation.set(REAL_BADGE.tilt, 0, 0);
  rig.badge.scale.set(REAL_BADGE.w, REAL_BADGE.h, 1);
  rig.eyes.forEach((e, i) => { const s = i ? -1 : 1;
    e.lens.position.set(s*REAL_EYE.x, REAL_EYE.y, REAL_EYE.z); e.lens.scale.set(REAL_EYE.scale, REAL_EYE.scale, 1);
    e.halo.position.set(s*REAL_EYE.x, REAL_EYE.y, REAL_EYE.z + 0.5); });
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(node => {
    const spot = node.isMesh && where[node.name]; if(!spot) return;
    const [joint, part, mat] = spot;
    const src = node.geometry.attributes.position, pos = new Float32Array(src.count*3);
    for(let i=0;i<src.count;i++){ pos[i*3] = src.getX(i); pos[i*3+1] = src.getY(i); pos[i*3+2] = src.getZ(i); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(node.geometry.index);
    const toJoint = joint.matrixWorld.clone().premultiply(rootInv).invert().multiply(node.matrixWorld);
    g.applyMatrix4(toJoint);
    g = toCreasedNormals(g, THREE.MathUtils.degToRad(35));
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.userData.part = part; m.userData.real = true; joint.add(m);
  });
  rig.legs.forEach((l, i) => { const s = i ? -1 : 1, R = REAL_HIP.drum, L = REAL_HIP.out - REAL_HIP.inner, e = 0.22;
    const prof = [[0.001,0],[R,0],[R,L-e]]; for(let k=1;k<=6;k++){ const a = k/6*Math.PI/2; prof.push([R-e+e*Math.cos(a), L-e+e*Math.sin(a)]); } prof.push([0.001,L]);
    const g = new THREE.LatheGeometry(prof.map(([r,h]) => new THREE.Vector2(r,h)), 96); g.rotateZ(-s*Math.PI/2);
    const drum = new THREE.Mesh(g, mats.body); drum.castShadow = drum.receiveShadow = true; drum.userData.part = 'leg';
    drum.position.set(s*REAL_HIP.inner, REAL_POSE.h, 0).applyMatrix4(l.hip.matrixWorld.clone().premultiply(rootInv).invert()); l.hip.add(drum); });
  // the neck: a plain round collar that turns with the head but does not nod, so no slot opens when the head tilts
  { const y0 = REAL_NECK.bottom - REAL_POSE.h - rig.headYaw.position.y, y1 = REAL_NECK.top - REAL_POSE.h - rig.headYaw.position.y, R = REAL_NECK.r;
    const g = new THREE.LatheGeometry([[0.001,y0],[R,y0],[R,y1],[0.001,y1]].map(([r,h]) => new THREE.Vector2(r,h)), 96);
    const neck = new THREE.Mesh(g, mats.body); neck.castShadow = neck.receiveShadow = true; neck.userData.part = 'head'; rig.headYaw.add(neck); }
  // the inner side of each wheel hub: one clean round band, closed at the leg end, that turns with the tyre
  rig.legs.forEach((l, i) => { const s = i ? -1 : 1, A = REAL_AXLE;
    const g = new THREE.LatheGeometry([[0.001,0],[A.cap,0],[A.r,A.cone],[A.r,A.len]].map(([r,h]) => new THREE.Vector2(r,h)), 96); g.rotateZ(-s*Math.PI/2);
    const band = new THREE.Mesh(g, mats.hub); band.castShadow = band.receiveShadow = true; band.userData.part = 'wheel';
    band.position.set(s*A.x, A.y, A.z).applyMatrix4(l.wheel.matrixWorld.clone().premultiply(rootInv).invert()); l.wheel.add(band); });
  // steel screws, placed while the rig still stands as the file was made
  const steel = new THREE.MeshStandardMaterial({ color:0xdadde2, roughness:0.32, metalness:0.65, envMapIntensity:1.3 });
  for(const sc of REAL_SCREWS) [1, -1].forEach((s, i) => {
    const joint = sc.on === 'ear' ? rig.ears[i] : rig.legs[i].hip, h = 0.07;
    const head = new THREE.Group();
    const cap = new THREE.CylinderGeometry(sc.r*0.92, sc.r, h, 40); cap.rotateZ(-s*Math.PI/2); cap.translate(-s*h/2, 0, 0);
    head.add(new THREE.Mesh(cap, steel));
    const hex = new THREE.CircleGeometry(sc.hex, 6); hex.rotateY(s*Math.PI/2); hex.translate(s*0.002, 0, 0);
    head.add(new THREE.Mesh(hex, mats.dark));
    const toJoint = joint.matrixWorld.clone().premultiply(rootInv).invert();
    head.position.set(s*sc.at[0], sc.at[1], sc.at[2]).applyMatrix4(toJoint);
    head.traverse(o => { o.userData.part = sc.on === 'ear' ? 'ear' : 'leg'; }); joint.add(head);
  });
  rig.headYaw.rotation.y = keep.yaw; rig.headTilt.rotation.x = keep.tilt; rig.ears.forEach((e, i) => e.rotation.x = keep.ears[i]);
  rig.legs.forEach((l, i) => l.wheel.rotation.x = keep.spin[i]);
  for(const m of [mats.body, mats.ear, mats.tyre, mats.hub]){ m.side = THREE.DoubleSide; m.needsUpdate = true; }   // the parts are cut open where they meet
  // battery lights in the four slots on the back, lowest charge first from the robot's right
  rig.battery = REAL_BATTERY.xs.slice().reverse().map(x => { const g = new THREE.ShapeGeometry(rrShape(REAL_BATTERY.w, REAL_BATTERY.h, 0.12), 6); g.rotateY(Math.PI);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color:BATTERY_OFF.clone(), toneMapped:false }));
    m.position.set(x, REAL_BATTERY.y, REAL_BATTERY.z); m.userData.part = 'body'; rig.base.add(m); return m; });
  // each hip, kept simple: a round socket in the body and a plain round drum on the leg turning inside it
  [1, -1].forEach(s => { const d = new THREE.CircleGeometry(REAL_HIP.socket - 0.02, 72); d.rotateY(s*Math.PI/2);
    const floor = new THREE.Mesh(d, mats.body); floor.position.set(s*REAL_HIP.floor, 0, 0); floor.userData.part = 'body'; rig.base.add(floor); });
  hipBlends(rig, mats);
  rig.stance(); rig.real = true; rig.onUpdate?.();
  return true;
}

// A smooth fillet where each hip drum comes out of the body, so the round hip reads as part of the body.
// The body's side is flat at the front and back of the hip but curves away above and below it, so the
// fillet follows the body: at each angle round the hip it finds the body's surface just outside the drum
// and runs a curve from the drum wall down onto it, meeting both at a tangent. A thin sleeve over the
// drum's exposed wall goes with it. Both sit on the body, round the hip axis, so they stay put while the
// drum turns inside them, and both take their light from the body: at each angle they shade the way the
// body does just beside them (dark where the body is in shadow, bright where it is lit), so no light or
// reflection can pick the hip out as a separate ring.
const HIP_BLEND = { wide:0.45, tall:0.4, sink:0.05, steps:96, rows:9, own:0.15, lip:0.25 };   // own: how much of its own shape the light still follows
function hipBlends(rig, mats){
  const R = REAL_HIP.drum + 0.004, tris = [];          // just outside the drum's wall
  rig.base.children.forEach(o => { if(!o.isMesh || !o.userData.real) return;
    const p = o.geometry.attributes.position, nn = o.geometry.attributes.normal, ix = o.geometry.index, n = ix ? ix.count : p.count;
    for(let k=0;k<n;k+=3){ const id = [0,1,2].map(j => ix ? ix.getX(k+j) : k+j), v = id.map(i => [p.getX(i), p.getY(i), p.getZ(i)]);
      if(v.every(q => Math.abs(q[0]) < 2.5) || v.every(q => Math.hypot(q[1], q[2]) > 6.5)) continue;
      tris.push([...v, id.map(i => [nn.getX(i), nn.getY(i), nn.getZ(i)])]); } });
  // the body's outermost side at (y, z) on side s, looking in along the hip axis, and the way it faces there
  const sideAt = (s, y, z) => { let best = null;
    for(const [a, b, c, nv] of tris){
      if(Math.min(a[1],b[1],c[1]) > y || Math.max(a[1],b[1],c[1]) < y || Math.min(a[2],b[2],c[2]) > z || Math.max(a[2],b[2],c[2]) < z) continue;
      const d = (b[1]-a[1])*(c[2]-a[2]) - (c[1]-a[1])*(b[2]-a[2]); if(Math.abs(d) < 1e-12) continue;
      const u = ((y-a[1])*(c[2]-a[2]) - (c[1]-a[1])*(z-a[2]))/d, w = ((b[1]-a[1])*(z-a[2]) - (y-a[1])*(b[2]-a[2]))/d;
      if(u < 0 || w < 0 || u + w > 1) continue;
      const x = s*(a[0] + u*(b[0]-a[0]) + w*(c[0]-a[0])); if(x <= 0 || (best && x <= best.x)) continue;
      const nb = [0,1,2].map(q => (1-u-w)*nv[0][q] + u*nv[1][q] + w*nv[2][q]);
      if(nb[0]*s < 0) nb.forEach((_, q) => nb[q] = -nb[q]);    // facing out of the body
      best = { x, n:nb }; }
    return best; };
  [1, -1].forEach(s => {
    const B = HIP_BLEND, ring = [];
    for(let k=0;k<B.steps;k++){ const t = Math.PI + k/B.steps*Math.PI*2, cy = Math.sin(t), cz = Math.cos(t);
      // where the body is just outside the drum, which way its surface runs there, and how it faces
      let w = B.wide, hit = null; while(w > 0.08 && !(hit = sideAt(s, cy*(R+w), cz*(R+w)))) w -= 0.07;
      if(!hit || hit.x > REAL_HIP.out - 0.9){ ring.push(null); continue; }
      const x1 = hit.x, h2 = sideAt(s, cy*(R+w+0.06), cz*(R+w+0.06)), slope = !h2 ? -1.5 : Math.max(-3, Math.min(0.5, (h2.x - x1)/0.06));
      const xc = x1 - w*slope, x0 = Math.min(xc + B.tall, REAL_HIP.out - 0.85);   // corner where the two tangents meet; top of the fillet on the drum
      const row = [[R, REAL_HIP.out - B.lip]];                         // the sleeve over the drum's wall
      for(let j=0;j<=B.rows;j++){ const f = j/B.rows, g = 1 - f;     // drum wall → corner → body
        row.push([g*g*R + 2*g*f*R + f*f*(R+w), g*g*x0 + 2*g*f*xc + f*f*(x1 - B.sink)]); }
      row.push([R + w + 0.12, x1 + 0.12*slope - 0.2]);                 // and on, well under the body's skin
      const far = sideAt(s, cy*(R+w+0.35), cz*(R+w+0.35));             // its light, read a little away from the socket's rim
      ring.push({ row, n:(far && Math.abs(far.x - x1) < 0.5 ? far : hit).n }); }
    // an angle with no body near the drum borrows its neighbour's curve
    for(let k=0;k<ring.length;k++) if(!ring[k]){ for(let d=1;d<ring.length;d++){ const n = ring[(k+d)%ring.length] || ring[(k-d+ring.length)%ring.length]; if(n){ ring[k] = n; break; } } }
    if(!ring[0]) return;
    // the body's light direction round the hip, smoothed a little so its small facets do not flicker
    const N = ring.map((_, k) => { const v = new THREE.Vector3();
      for(let d=-2;d<=2;d++) v.add(new THREE.Vector3(...ring[(k+d+ring.length)%ring.length].n)); return v.normalize(); });
    const cols = B.rows + 3, pos = [], idx = [];
    for(let k=0;k<=B.steps;k++){ const t = Math.PI + k/B.steps*Math.PI*2, row = ring[k % B.steps].row;
      for(const [r, x] of row) pos.push(s*x, Math.sin(t)*r, Math.cos(t)*r); }
    for(let k=0;k<B.steps;k++) for(let j=0;j<cols-1;j++){ const a = k*cols + j, b = a + cols; idx.push(...(s > 0 ? [a, b, a+1, b, b+1, a+1] : [a, a+1, b, b, a+1, b+1])); }   // front faces outwards
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const nr = g.attributes.normal, v = new THREE.Vector3();
    for(let i=0;i<nr.count;i++){ const nb = N[Math.floor(i/cols) % B.steps];
      v.set(nr.getX(i), nr.getY(i), nr.getZ(i)).multiplyScalar(B.own).addScaledVector(nb, 1 - B.own).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
    const m = new THREE.Mesh(g, mats.body); m.castShadow = m.receiveShadow = true; m.userData.part = 'body'; rig.base.add(m);
  });
}

// Wheel around the local X axis. s = +1 for the left wheel (the outer face is towards +X).
// Shaped after the real one: Ø 8.2 over the tread, 2.53 wide. A balloon tyre
// with eleven staggered rows of 110 small square blocks, a flat rim lip, a cone dropping into a deep flat
// dish, a short centre boss and three thin fins (at 62°, 212° and 270°) standing up to the rim's height.
function buildWheel(wheel, s, mats, mesh){
  const W = 2.53, out = g => { g.rotateZ(-s*Math.PI/2); return g; };       // lathe height → outwards along the axle
  const side = [[2.62,0.03],[3.05,0.07],[3.2,0.03],[3.4,0],[3.6,0.03],[3.69,0.1],[3.75,0.15],[3.83,0.25],[3.88,0.35],
                [3.91,0.45],[3.94,0.55],[3.96,0.65],[3.98,0.8],[3.99,1.0]];
  const profile = [...side, [4.0,W/2], ...side.slice().reverse().map(([r,a]) => [r, W-a])];
  mesh(wheel, out(lathe(profile, 96)), mats.tyre);
  mesh(wheel, out(lathe([[0,0.05],[2.58,0.05],[2.58,2.3],[0,2.3]], 48)), mats.hub);                              // barrel inside the tyre
  mesh(wheel, out(lathe([[2.63,2.2],[2.63,2.46],[2.56,2.5],[2.47,2.47],[1.86,1.95],[1.8,1.93],[0.5,1.93],
                         [0.44,1.97],[0.42,2.38],[0.36,2.43],[0,2.44]], 72)), mats.hub);                          // rim lip, cone, dish and boss
  // three thin fins from the boss to the cone, as tall as the rim
  const fin = new THREE.Shape([[0.4,1.92],[1.84,1.92],[2.42,2.42],[0.4,2.42]].map(([r,a]) => new THREE.Vector2(s*a, r)));
  for(const deg of [62, 212, 270]){
    const g = new THREE.ExtrudeGeometry(fin, { depth:0.18, bevelEnabled:false }); g.translate(0, 0, -0.09);
    g.rotateX(Math.PI/2 - THREE.MathUtils.degToRad(s > 0 ? deg : 180 - deg));
    mesh(wheel, g, mats.hub);
  }
  // tread: eleven staggered rows of small flat-topped blocks, [distance out from the inner face, tyre radius
  // under the row, lean], the rows on the shoulders leaning over with the tyre
  const half = [[0.14,3.74,-0.75],[0.32,3.865,-0.38],[0.51,3.93,-0.24],[0.76,3.975,-0.1],[1.01,3.99,-0.03]];
  const N = 110, rows = [...half, [W/2,4.0,0], ...half.slice().reverse().map(([a,r,l]) => [W-a, r, -l])];
  const block = new THREE.CylinderGeometry(0.118, 0.13, 0.1, 4, 1); block.rotateY(Math.PI/4); block.scale(1.1, 1, 1);   // 0.2 across the tyre, 0.18 along it
  const studs = new THREE.InstancedMesh(block, mats.stud, N*rows.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const X = new THREE.Vector3(1,0,0), Z = new THREE.Vector3(0,0,1), p = new THREE.Vector3(), one = new THREE.Vector3(1,1,1);
  rows.forEach(([x, r, lean], k) => { for(let j=0;j<N;j++){
    const phi = (j + (k%2 ? 0.5 : 0)) / N * Math.PI*2;
    qa.setFromAxisAngle(X, phi); qb.setFromAxisAngle(Z, -s*lean); q.copy(qa).multiply(qb);
    p.set(s*(x + lean*0.04), (r+0.045)*Math.cos(phi), (r+0.045)*Math.sin(phi));
    studs.setMatrixAt(k*N+j, m.compose(p, q, one));
  }});
  studs.castShadow = studs.receiveShadow = true; wheel.add(studs);
}
