// Sound and "return" feel. Everything is synthesised (no audio files).
// Design notes: sounds are short, dry, quiet and carry information — Beni "talks" in little
// two- or three-note chirps, and mechanical moves (wheels, landing) get a soft noise burst.

// sound: on or off (each page sets it from its Speaker / Sound switch); rot: how quickly Beni glides home
export const T = { sound:true, rot:2.8 };

// ---- audio -------------------------------------------------------------
let ctx = null, noiseBuf = null, armed = false;
function audio(){
  if(!armed) return null;                                  // browsers need a gesture first
  if(!ctx){
    const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return null;
    ctx = new AC();
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
    if(LOCAL) loadClip(ctx, 'return');                     // optional own clip, see below (only on this computer)
  }
  if(ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// the first tap or key allows sound; the sound system itself only starts once sound is switched on
for(const ev of ['pointerdown','keydown']) addEventListener(ev, ()=>{ armed = true; if(T.sound) audio(); }, { once:true, capture:true });
export const wake = () => { armed = true; audio(); };       // call from a click that switches sound on
document.addEventListener('visibilitychange', () => { if(document.hidden) ctx?.suspend(); });   // resumed by the next sound

function noise(c, t, dur, type, f0, q, gain, f1){
  const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); if(f1) f.frequency.exponentialRampToValueAtTime(f1, t+dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t+Math.min(0.02, dur/3));
  g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
  s.connect(f); f.connect(g); g.connect(c.destination); s.start(t); s.stop(t+dur+0.02);
}
// one soft note gliding from f0 to f1
function note(c, t, dur, f0, f1, gain, type='sine'){
  const o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t+dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t+0.012); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t+dur+0.02);
}

// kind: what Beni just did
export function chirp(kind='blink'){
  if(!T.sound) return; const c = audio(); if(!c) return;
  const t = c.currentTime + 0.001;
  switch(kind){
    case 'happy': note(c,t,0.09,880,990,0.07); note(c,t+0.09,0.09,1175,1320,0.07); note(c,t+0.18,0.16,1568,1760,0.06); break;
    case 'ear':   note(c,t,0.05,1400,1700,0.05); note(c,t+0.08,0.05,1700,1400,0.05); break;
    case 'hop':   note(c,t,0.2,420,1250,0.08); noise(c,t,0.07,'bandpass',900,1,0.04); break;
    case 'land':  noise(c,t,0.07,'lowpass',420,0.7,0.2); note(c,t,0.07,150,90,0.12); break;
    case 'spin':  noise(c,t,1.0,'bandpass',500,3,0.05,2400); note(c,t,1.0,160,520,0.025,'triangle'); break;
    case 'crouch':note(c,t,0.16,700,380,0.06); break;
    case 'look':  note(c,t,0.05,1000,1150,0.04); break;
    case 'body':  note(c,t,0.07,620,760,0.06); note(c,t+0.09,0.07,620,760,0.05); break;
    case 'score': note(c,t,0.07,988,988,0.06,'triangle'); note(c,t+0.08,0.14,1319,1319,0.06,'triangle'); break;
    case 'alert': note(c,t,0.11,880,640,0.07); note(c,t+0.13,0.16,620,440,0.07); break;
    case 'flip':  note(c,t,0.3,380,1500,0.08); note(c,t+0.3,0.2,1500,900,0.05); break;
    case 'crash': noise(c,t,0.25,'lowpass',900,0.7,0.3,120); note(c,t,0.3,330,70,0.14,'triangle'); break;
    default:      noise(c,t,0.012,'bandpass',2400,1.5,0.06);
  }
}

// your own clip dropped next to the page (return.mp3 / .wav / .m4a) plays when Beni glides home; it is only
// looked for when the site runs on this computer, so the hosted site never asks for files it does not have
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || /\.(local|localhost|test)$/.test(location.hostname);
const clips = {};
async function loadClip(c, name){
  clips[name] = null;
  for(const ext of ['mp3','wav','m4a']){
    try{ const r = await fetch(name+'.'+ext); if(!r.ok || r.status === 204) continue;
      clips[name] = await c.decodeAudioData(await r.arrayBuffer()); return; }catch(e){}
  }
}
export function whoosh(){
  if(!T.sound) return; const c = audio(); if(!c) return;
  if(clips['return']){ const s = c.createBufferSource(); s.buffer = clips['return']; s.connect(c.destination); s.start(); }
}
