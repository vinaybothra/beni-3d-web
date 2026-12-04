// The flip's motion curve and the "Flip curve" panel that edits it.
// x = how far through the flip (0..1), y = how far round it has turned (0 = upright, 1 = a full turn).
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const $ = id => document.getElementById(id);

// Points are joined by a smooth curve (Catmull-Rom); the default starts fast, slows in the middle
// and speeds up again. y may go a little past 0 or 1 for a wind-up or an overshoot.
const YMIN = -0.25, YMAX = 1.25;                  // how far past 0 and 1 a point may go
const CURVE_PRESETS = {
  'Fast-slow-fast': [[0,0],[0.25,0.4],[0.5,0.5],[0.75,0.6],[1,1]],
  'Smooth':         [[0,0],[0.5,0.5],[1,1]],
  'Linear':         [[0,0],[1,1]],
};
// pts: the curve's points · secs: time in the air · now: how far through the flip running now (0..1), or -1
export const flip = { pts:CURVE_PRESETS['Fast-slow-fast'].map(p => [...p]), secs:1.0, now:-1 };
// a saved curve is used only if it is a proper one: 2 to 20 points, x from 0 to 1 in order, y in range
try{ const s = JSON.parse(localStorage.getItem('beni-flip-curve')), p = s?.pts;
  const ok = Array.isArray(p) && p.length >= 2 && p.length <= 20 && p.every((q, i) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)
    && q[0] >= 0 && q[0] <= 1 && q[1] >= YMIN && q[1] <= YMAX && (i === 0 || q[0] > p[i-1][0]));
  if(ok){ flip.pts = p; flip.secs = clamp(+s.secs || 1, 0.4, 3); } }catch(e){}
export function flipCurve(u){
  const p = flip.pts, n = p.length; u = clamp(u, 0, 1);
  let i = 0; while(i < n-2 && u > p[i+1][0]) i++;
  const [x0, y0] = p[i], [x1, y1] = p[i+1], h = Math.max(1e-6, x1 - x0), s = clamp((u - x0)/h, 0, 1);
  const slope = k => k <= 0 ? (p[1][1]-p[0][1])/Math.max(1e-6, p[1][0]-p[0][0]) : k >= n-1 ? (p[n-1][1]-p[n-2][1])/Math.max(1e-6, p[n-1][0]-p[n-2][0])
                   : (p[k+1][1]-p[k-1][1])/Math.max(1e-6, p[k+1][0]-p[k-1][0]);
  const m0 = slope(i)*h, m1 = slope(i+1)*h, s2 = s*s, s3 = s2*s;
  return (2*s3-3*s2+1)*y0 + (s3-2*s2+s)*m0 + (-2*s3+3*s2)*y1 + (s3-s2)*m1;
}


// The panel: drag points, click to add one, double-click to remove one; presets and the time in the air.
// onTest: what ▶ Test flip does. Returns draw() (call while a flip runs, so its dot moves) and isOpen().
export function curvePanel({ onTest }){
  const curveCv = $('curveCv'), cx2 = curveCv.getContext('2d');
  const CW = curveCv.width, CH = curveCv.height, PAD = 22;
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
    flip.pts.forEach(([x, y], k) => { cx2.beginPath(); cx2.arc(toX(x), toY(y), 6, 0, 7); cx2.fillStyle = k === dragK ? '#e24a30' : ink; cx2.fill(); });
    if(flip.now >= 0){ cx2.beginPath(); cx2.arc(toX(flip.now), toY(flipCurve(flip.now)), 5, 0, 7); cx2.fillStyle = '#2bd17e'; cx2.fill(); }     // where the flip is right now
  }
  let dragK = -1;
  const saveCurve = () => { try{ localStorage.setItem('beni-flip-curve', JSON.stringify({ pts:flip.pts, secs:flip.secs })); }catch(e){} };
  function nearestPoint(px, py){ let best = -1, bd = 14; flip.pts.forEach(([x, y], k) => { const d = Math.hypot(toX(x)-px, toY(y)-py); if(d < bd){ bd = d; best = k; } }); return best; }
  curveCv.addEventListener('pointerdown', e=>{
    const r = curveCv.getBoundingClientRect(), px = (e.clientX-r.left)*CW/r.width, py = (e.clientY-r.top)*CH/r.height;
    let k = nearestPoint(px, py);
    if(k < 0){                                          // empty space: add a point there
      const x = clamp(fromX(px), 0.02, 0.98); flip.pts.push([x, fromY(py)]); flip.pts.sort((a,b) => a[0]-b[0]); k = flip.pts.findIndex(p => p[0] === x);
    }
    dragK = k; curveCv.setPointerCapture(e.pointerId); drawCurve();
  });
  curveCv.addEventListener('pointermove', e=>{
    if(dragK < 0) return;
    const r = curveCv.getBoundingClientRect(), px = (e.clientX-r.left)*CW/r.width, py = (e.clientY-r.top)*CH/r.height, last = flip.pts.length-1;
    if(dragK === 0 || dragK === last) flip.pts[dragK][1] = fromY(py);                          // the ends stay at the start and end of the flip
    else flip.pts[dragK] = [clamp(fromX(px), flip.pts[dragK-1][0]+0.02, flip.pts[dragK+1][0]-0.02), fromY(py)];
    drawCurve();
  });
  for(const ev of ['pointerup', 'pointercancel']) curveCv.addEventListener(ev, ()=>{ if(dragK < 0) return; dragK = -1; saveCurve(); drawCurve(); });
  curveCv.addEventListener('dblclick', e=>{                // double-click a point to remove it
    const r = curveCv.getBoundingClientRect(), k = nearestPoint((e.clientX-r.left)*CW/r.width, (e.clientY-r.top)*CH/r.height);
    if(k > 0 && k < flip.pts.length-1){ flip.pts.splice(k, 1); saveCurve(); drawCurve(); }
  });
  const presetBox = $('curvePresets');
  for(const [name, pts] of Object.entries(CURVE_PRESETS)){
    const b = document.createElement('button'); b.className = 'mini'; b.textContent = name;
    b.addEventListener('click', ()=>{ flip.pts = pts.map(p => [...p]); saveCurve(); drawCurve(); });
    presetBox.appendChild(b);
  }
  $('curveSecs').value = flip.secs; $('curveSecsVal').textContent = flip.secs.toFixed(1) + ' s';
  $('curveSecs').addEventListener('input', e=>{ flip.secs = +e.target.value; $('curveSecsVal').textContent = flip.secs.toFixed(1) + ' s'; saveCurve(); });
  $('curveTest').addEventListener('click', onTest);
  function showCurve(on){ const p = $('curvePanel'); p.hidden = !on; $('curveBtn').setAttribute('aria-expanded', String(on)); if(on){ ink = null; drawCurve(); } }
  $('curveBtn').addEventListener('click', ()=> showCurve($('curvePanel').hidden));
  $('curveClose').addEventListener('click', ()=>{ showCurve(false); $('curveBtn').focus(); });
  addEventListener('keydown', e=>{ if(e.key === 'Escape' && !$('curvePanel').hidden){ showCurve(false); $('curveBtn').focus(); } });
  addEventListener('themechange', () => { ink = null; if(!$('curvePanel').hidden) drawCurve(); });   // the page's colours changed
  return { draw:drawCurve, isOpen:() => !$('curvePanel').hidden };
}
