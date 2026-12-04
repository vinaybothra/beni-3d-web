// Beni (Mondo Robotics), the cute version: every part is built in code, nothing to download.
// Sizes and joint positions come from the official robot description (reference/open-beni_beni.mjcf.xml);
// shapes come from photos of a real unit (reference/own-beni_photo-*.jpg) and Mondo's product images.
// Shared by the viewer (beni3d.js) and the game (game.js).
//
// Units: 1 = 1 cm. The robot faces +Z, up is +Y, its left side is +X.
// root (on the floor) → base (hip axis) → head (yaw → tilt → ears), two legs (hip → knee → wheel).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LOGO_SVG } from '../shared/logos.js';

// what this version's scene looks like around the robot (read by the shared page script)
export const SCENE = { rim:{ color:0x8fa8ff, intensity:0.9 } };   // a cool back light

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
  HEIGHT: 24.3, WIDTH: 21.7, LENGTH: 15.1,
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
// points around a rectangle with its corners cut off at 45° (c along each side), every corner then rounded by r
function chRing(w, h, c, r, k){
  c = Math.min(c, w/2-0.02, h/2-0.02);
  const V = [[w/2,h/2-c],[w/2-c,h/2],[-(w/2-c),h/2],[-w/2,h/2-c],[-w/2,-(h/2-c)],[-(w/2-c),-h/2],[w/2-c,-h/2],[w/2,-(h/2-c)]], pts = [];
  V.forEach((v, i) => {
    const a = V[(i+7)%8], b = V[(i+1)%8], la = Math.hypot(a[0]-v[0], a[1]-v[1]), lb = Math.hypot(b[0]-v[0], b[1]-v[1]);
    const u1 = [(a[0]-v[0])/la, (a[1]-v[1])/la], u2 = [(b[0]-v[0])/lb, (b[1]-v[1])/lb];
    const half = Math.acos(u1[0]*u2[0] + u1[1]*u2[1])/2, rr = Math.min(r, 0.49*Math.min(la, lb)*Math.tan(half));
    const t = rr/Math.tan(half), bis = [u1[0]+u2[0], u1[1]+u2[1]], lbis = Math.hypot(...bis), d = rr/Math.sin(half);
    const cx = v[0] + bis[0]/lbis*d, cy = v[1] + bis[1]/lbis*d;
    const p1 = [v[0]+u1[0]*t, v[1]+u1[1]*t], p2 = [v[0]+u2[0]*t, v[1]+u2[1]*t];
    let a1 = Math.atan2(p1[1]-cy, p1[0]-cx), a2 = Math.atan2(p2[1]-cy, p2[0]-cx); while(a2 < a1) a2 += 2*Math.PI;
    for(let j=0;j<=k;j++){ const q = a1 + (a2-a1)*j/k; pts.push([cx + rr*Math.cos(q), cy + rr*Math.sin(q)]); }
  });
  return pts;
}
// Skin stretched over rounded-rectangle sections placed along Z (p must increase).
// Each section: { p, w, h, r, ox, oy, cut, c }. `cut` flattens everything below that height, which
// turns a full shell into a cap. With `c` (on every section) the corners are cut off at 45° first.
function loft(secs, k=8){
  const rings = secs.map(s => s.c ? chRing(s.w, s.h, s.c, s.r, k) : rrRing(s.w, s.h, s.r, k));
  const N = rings[0].length, pos = [], uv = [], idx = [];
  secs.forEach((s, i) => rings[i].forEach(([x,y], j)=>{
    y += s.oy||0; if(s.cut !== undefined) y = Math.max(y, s.cut);
    pos.push(x+(s.ox||0), y, s.p); uv.push(4*Math.abs(j/N-0.5), s.p*0.25);
  }));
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
    glass: new THREE.MeshPhysicalMaterial({ color:0x040507, roughness:0.06, metalness:0.3, clearcoat:1, clearcoatRoughness:0.05, envMapIntensity:1.4 }),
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
  for(const s of [1,-1]){
    const g = group(base, s*2.4, -1.55, 6.775); g.rotation.y = s*0.12;         // follows the curve of the front corner
    const plug = new THREE.CylinderGeometry(0.74, 0.74, 0.5, 40); plug.rotateX(TO_Z); mesh(g, plug, mats.dark, 0, 0, -0.28);
    mesh(g, new THREE.CircleGeometry(0.72, 40), mats.glass, 0, 0, 0.012);
    mesh(g, new THREE.RingGeometry(0.3, 0.37, 32), mats.ring, 0, 0, 0.04);
    mesh(g, new THREE.CircleGeometry(0.05, 12), new THREE.MeshBasicMaterial({ color:0x7f93bd }), -0.14, 0.14, 0.06);
  }
  // battery pack at the back: a soft, well-rounded block standing out from the back of the front block
  mesh(base, new RoundedBoxGeometry(5.8, 7.0, 4.0, 6, 1.1), mats.body, 0, -0.35, -4.9);
  // hip flanges on the body sides, a couple of screws
  for(const s of [1,-1]){
    const fl = lathe([[0,0],[2.95,0],[2.95,0.32],[2.8,0.5],[0,0.5]]); fl.rotateZ(-s*Math.PI/2);
    mesh(base, fl, mats.body, s*3.7, 0, 0);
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
    mesh(tilt, wall, wallMat, s*EX, TY, 0).castShadow = false;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const lens = mesh(tilt, new THREE.CircleGeometry(LENS_R, 64), new THREE.MeshBasicMaterial({ map:tex, toneMapped:false }), s*EX, TY, LENS_Z);
    lens.castShadow = false;
    const haloMat = new THREE.SpriteMaterial({ map:radialTexture([[0,'rgba(255,255,255,0.9)'],[0.35,'rgba(255,255,255,0.35)'],[1,'rgba(255,255,255,0)']]),
      blending:THREE.AdditiveBlending, depthWrite:false, depthTest:false, transparent:true, opacity:0.5 });   // no depth test: a billboard would cut through the lens
    const halo = new THREE.Sprite(haloMat); halo.scale.set(7,7,1); halo.position.set(s*EX, TY, 5.05); tilt.add(halo);
    rig.eyes.push({ lens, halo, haloMat, wallMat, tex, ctx:canvas.getContext('2d') });
    screw(tilt, s*6.13, TY-0.3, -0.9);
  }
  // camera between the eyes: its own little housing, dark glass, lens rings
  { const cam = group(tilt, 0, TY-0.3, FACE_Z);
    mesh(cam, new RoundedBoxGeometry(2.3, 2.4, 1.3, 3, 0.3), mats.body, 0, 0, 0);
    mesh(cam, new THREE.ShapeGeometry(rrShape(1.8, 1.8, 0.22), 8), mats.glass, 0, 0, 0.655);
    mesh(cam, new THREE.RingGeometry(0.4, 0.56, 40), mats.ring, 0, -0.05, 0.66);
    mesh(cam, new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ color:0x05070c }), 0, -0.05, 0.661);
    mesh(cam, new THREE.CircleGeometry(0.075, 16), new THREE.MeshBasicMaterial({ color:0xdfe8ff }), 0.2, 0.22, 0.663);
  }
  // ears: thick rubbery paddles with chamfered edges, thinning towards the tip, hinged on the sides of the
  // rear deck 1.5 up from their lower end and leaning slightly back; long enough to show above the head from the front
  rig.ears = [];
  rig.EAR_REST = -0.25;
  for(const s of [1,-1]){
    const boss = new THREE.CylinderGeometry(0.8, 0.8, 0.7, 24); boss.rotateZ(Math.PI/2);
    mesh(tilt, boss, mats.body, s*4.4, TY-0.2, -3.5);
    const ear = group(tilt, s*5.265, TY-0.2, -3.5); ear.rotation.x = rig.EAR_REST;
    const g = new THREE.ExtrudeGeometry(rrShape(1.7, 7.2, 0.2),
      { depth:0.55, bevelEnabled:true, bevelThickness:0.24, bevelSize:0.4, bevelSegments:1, curveSegments:8 });
    g.translate(0, 2.5, -0.275); g.rotateY(Math.PI/2);          // 8.0 long, 2.5 wide
    const p = g.attributes.position, inner = -s*0.515;         // 1.03 thick at the hinge, thinning to about half at the tip
    for(let i=0;i<p.count;i++){ const f = 1 - 0.45*THREE.MathUtils.smoothstep(p.getY(i), 0.3, 6.4); p.setX(i, inner + (p.getX(i) - inner)*f); }
    g.computeVertexNormals(); mesh(ear, g, mats.ear);
    const cap = new THREE.CylinderGeometry(0.5, 0.5, 0.1, 32); cap.rotateZ(Math.PI/2);
    mesh(ear, cap, mats.ear, s*0.53, 0, 0);
    const slot = mesh(ear, new THREE.BoxGeometry(0.03, 0.12, 0.8), mats.slot, s*0.585, 0, 0); slot.rotation.x = 0.5;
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
  rig.setFinish = gloss => {
    for(const m of [mats.body, mats.ear]){ m.roughness = gloss ? 0.3 : (m === mats.ear ? 0.7 : 0.56); m.clearcoat = gloss ? 0.5 : 0; m.clearcoatRoughness = 0.25; m.bumpScale = gloss ? 0.12 : 0.35; }
  };

  rig.stance();
  return rig;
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
