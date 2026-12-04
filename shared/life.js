// Beni's personality engine for the viewer: what it feels and what it does when left alone.
//
// This is a JavaScript port of the personality layer in the beni_life scaffold (the Beni repo),
// as it stood on 2026-11-21:
//   microduck/feelings.py   → Feelings and Perception (drives, core affect, named emotion, habituated events)
//   microduck/behaviors.py  → the idle behaviours and reactions, with their utilities and light patterns
//   microduck/leds.py       → hsv / breathe / chase / sparkle / rainbow / mood_hue for the 14 LEDs
//   personality/engine.py   → how the next behaviour is picked (soft-max over utilities) and interrupted
// The numbers are kept the same so the two can be compared side by side.
//
// Left out: talking (needs the conversation layer), dogs, faults and docking.
// Added: body language. The scaffold's behaviours use lights, small drives, jumps and sounds; here
// each one also sets a posture (lean, roll, height, head turn), can lie down and can flip, after
// Mondo's own videos. The robot's joystick message has fields for all of these, so they can be
// carried back into the scaffold later.
//
// The engine talks to a `body` (the viewer supplies one):
//   senses() → { battery_pct, charging, people:[{id,x,closeness,kind}], tilt_deg, velocity_cm_s, motion_available,
//                sound_level }   (sound_level: 0..100 from the microphone, or null when the mic is off)
//   setLeds(frame)  drive(forward, turn)  lookAt(x)  jump()  flip()  playSound(effect)
//   posture({ pitch, roll, height, head })  lie(on)  dock(on)

export const LED_COUNT = 14;
export const MAX_STICK = 160;                 // largest stick offset a behaviour asks for
const FRAME_S = 0.05;                         // light patterns update 20 times a second
const SOUND_HAPPY = 0, SOUND_ALERT = 1;

// ---- LED frames (packed 0xRRGGBBWW, like the robot's protocol) ------------
const unit = x => Math.max(0, Math.min(1, x));
export const rgbw = (r, g, b, w=0) => (((r&255)<<24) | ((g&255)<<16) | ((b&255)<<8) | (w&255)) >>> 0;
function hsv(hDeg, s, v, w=0){
  const h = (((hDeg % 360) + 360) % 360) / 60, i = Math.floor(h), f = h - i; s = unit(s); v = unit(v);
  const p = v*(1-s), q = v*(1-s*f), t = v*(1-s*(1-f));
  const [r, g, b] = [[v,t,p],[q,v,p],[p,v,t],[p,q,v],[t,p,v],[v,p,q]][i % 6];
  return rgbw(r*255|0, g*255|0, b*255|0, unit(w)*255|0);
}
const solid = colour => Array(LED_COUNT).fill(colour);
const OFF = solid(0);
function breathe(h, s, t, period, low, high){
  const phase = (1 - Math.cos(2*Math.PI*t/period)) / 2;
  return solid(hsv(h, s, low + (high-low)*phase));
}
// a bright spot moving around the ring; negative speed runs the other way
function chase(h, s, t, speed, width=2.0, base=0.05){
  const centre = (((t*speed) % LED_COUNT) + LED_COUNT) % LED_COUNT, frame = [];
  for(let i=0;i<LED_COUNT;i++){
    const d = Math.min(Math.abs(i-centre), LED_COUNT - Math.abs(i-centre));
    frame.push(hsv(h, s, base + (1-base)*Math.exp(-(d*d)/(2*width*width))));
  }
  return frame;
}
const sparkle = (rng, h, density, base=0.1) => Array.from({ length:LED_COUNT }, () =>
  rng.random() < density ? hsv(h + rng.uniform(-25, 25), 0.6, 1.0, 0.3) : hsv(h, 0.8, base));
const rainbow = (t, speed=120, v=0.8) => Array.from({ length:LED_COUNT }, (_, i) => hsv(t*speed + i*360/LED_COUNT, 0.9, v));
// blue when upset, teal when neutral, warm amber when happy
function moodHueOf(valence){ const v = Math.max(-1, Math.min(1, valence)); return v < 0 ? 190 - 40*v : 190 - 150*v; }
export const leds = { hsv, solid, OFF, breathe, chase, sparkle, rainbow, moodHue:moodHueOf };

// ---- feelings ---------------------------------------------------------------
const APPROACH_CLOSENESS = 0.6, TILT_DEG = 25, LOW_BATTERY = 20, LEFT_AFTER_S = 3, HABITUATION_WINDOW_S = 180;
export const EMOJI = { happy:'😊', excited:'🤩', curious:'🧐', calm:'😌', sleepy:'😴', lonely:'🥺', startled:'😲', grumpy:'😾', sad:'😢', scared:'😨' };
// how each event moves the feelings (before habituation)
const EFFECTS = {
  someone_arrived: { valence:0.3, arousal:0.45, social:-0.3, boredom:-0.6 },
  approach:        { arousal:0.2, valence:0.1 },
  everyone_left:   { valence:-0.15, arousal:-0.1 },
  loud_noise:      { arousal:0.5, valence:-0.1, startle:1.0 },
  voice_nearby:    { arousal:0.1, curiosity:0.15 },
  picked_up:       { arousal:0.5, valence:-0.2, startle:1.0 },
  low_battery:     { valence:-0.2, energy:-0.1 },
  charging:        { valence:0.2, arousal:-0.3 },
  unplugged:       { arousal:0.2 },
  praised:         { valence:0.5, arousal:0.3 },
};
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

class Feelings {
  energy = 0.75; fatigue = 0; social = 0.3; curiosity = 0.4; boredom = 0; valence = 0.3; arousal = 0.3; startle = 0;
  recent = {};
  // advance the slow dynamics by dt seconds
  step(dt, senses, active, resting){
    const battery = senses.battery_pct ?? 70, company = senses.people.length > 0;
    // activity tires; rest and charging restore. A full day of play is about 40 minutes.
    if(active) this.fatigue += dt/2400; else if(resting || senses.charging) this.fatigue -= dt/600; else this.fatigue -= dt/3600;
    this.fatigue = clamp(this.fatigue, 0, 1);
    let target = (0.15 + 0.85*battery/100) * (1 - 0.7*this.fatigue);
    if(senses.charging) target = Math.min(target, 0.45);
    this.energy += (target - this.energy) * Math.min(1, dt/20);
    this.social += company ? -dt/120 : dt/1200;
    this.curiosity += company ? dt/600 : dt/240;
    this.boredom += company ? dt/400 : dt/150;
    this.valence += (0.15 - this.valence) * Math.min(1, dt/45);
    this.arousal += (0.2*this.energy - this.arousal) * Math.min(1, dt/12);
    this.startle *= Math.max(0, 1 - dt/1.5);
    this.clampAll();
  }
  // apply an event's effect, damped by how often it happened recently; returns the gain
  feel(event, now){
    const recent = this.recent[event] ??= [];
    while(recent.length && now - recent[0] > HABITUATION_WINDOW_S) recent.shift();
    const gain = 1 / (1 + recent.length); recent.push(now);
    for(const [name, delta] of Object.entries(EFFECTS[event] || {})) this[name] += delta*gain;
    if(event === 'someone_arrived' || event === 'picked_up' || event === 'loud_noise') this.fatigue += 0.01;   // a busy surrounding is tiring too
    this.clampAll(); return gain;
  }
  // the named emotion right now and how strongly (0..1)
  emotion(alone){
    const pos = Math.max(0, this.valence), neg = Math.max(0, -this.valence), tired = 1 - this.energy;
    const scores = {
      startled: this.startle*1.5, sleepy: tired*1.15, excited: this.arousal*pos*1.8,
      happy: pos*(1 - 0.4*this.arousal)*1.1, lonely: this.social*(alone ? 1.2 : 0),
      curious: this.curiosity*0.8*this.energy, grumpy: tired*neg*1.4, sad: neg*0.9, calm: 0.35,
    };
    const label = Object.keys(scores).reduce((a, b) => scores[b] > scores[a] ? b : a);
    return [label, Math.min(1, scores[label])];
  }
  // why Beni should go and rest, or null
  needsBed(senses){
    const battery = senses.battery_pct;
    if(senses.charging) return null;
    if(battery != null && battery < LOW_BATTERY) return 'battery low';
    if(this.energy < 0.2 && this.fatigue > 0.6) return 'tired after a busy day';
    return null;
  }
  clampAll(){
    for(const n of ['energy','fatigue','social','curiosity','boredom','arousal','startle']) this[n] = clamp(this[n], 0, 1);
    this.valence = clamp(this.valence, -1, 1);
  }
}

// turns the stream of senses into events (edges), with a little debouncing
class Perception {
  ids = new Set(); firstSeen = new Map(); announced = new Set(); emptySince = null; announcedAny = false;
  near = false; tilted = false; low = false; charging = null; soundBase = 10; voiceSince = null; loud = false;
  // `deaf` ignores sounds (Beni is making them itself)
  update(s, now, deaf=false){
    const events = [], ids = new Set(s.people.map(p => p.id));
    for(const p of s.people){
      if(!this.firstSeen.has(p.id)) this.firstSeen.set(p.id, now);
      if(!this.announced.has(p.id) && now - this.firstSeen.get(p.id) > 0.4){ this.announced.add(p.id); events.push('someone_arrived'); }
    }
    for(const gone of this.ids) if(!ids.has(gone)){ this.firstSeen.delete(gone); this.announced.delete(gone); }
    if(ids.size) this.emptySince = null;
    else if(this.ids.size || this.emptySince !== null){
      this.emptySince ??= now;
      if(now - this.emptySince > LEFT_AFTER_S && this.announcedAny){ events.push('everyone_left'); this.announcedAny = false; this.emptySince = null; }
    }
    if(events.includes('someone_arrived')) this.announcedAny = true;
    this.ids = ids;
    const closest = Math.max(0, ...s.people.map(p => p.closeness)), near = closest > APPROACH_CLOSENESS;
    if(near && !this.near && Math.abs(s.velocity_cm_s) < 10) events.push('approach');
    this.near = near;
    if(s.sound_level != null && !deaf){
      const level = s.sound_level;
      const loud = level > Math.max(70, this.soundBase + 25);
      if(loud && !this.loud) events.push('loud_noise');                 // once as the noise starts, not ten times a second while it lasts
      this.loud = loud ? true : level < Math.max(60, this.soundBase + 15) ? false : this.loud;   // quiet again (with a margin): ready for the next one
      if(level >= 35 && level <= 75 && s.people.length){
        this.voiceSince ??= now;
        if(now - this.voiceSince > 1.0){ events.push('voice_nearby'); this.voiceSince = now + 20; }    // at most every ~20 s
      } else if(this.voiceSince && this.voiceSince < now) this.voiceSince = null;
      this.soundBase += (Math.min(level, 60) - this.soundBase)*0.05;
    }
    const tilted = s.tilt_deg > TILT_DEG;
    if(tilted && !this.tilted) events.push('picked_up');
    this.tilted = tilted;
    if(s.battery_pct != null){ const low = s.battery_pct < LOW_BATTERY; if(low && !this.low) events.push('low_battery'); this.low = low; }
    if(this.charging !== null && s.charging !== this.charging) events.push(s.charging ? 'charging' : 'unplugged');
    this.charging = s.charging;
    return events;
  }
}

// ---- behaviours ---------------------------------------------------------------
// Each run() is a generator: the engine steps it every frame with the time that passed.
// frame(t) gives the lights, motion(t) the stick offsets [forward, turn], pose(t) the posture.
function* animate(act, duration, frame, motion, pose){
  let t = 0, since = FRAME_S;
  try{
    while(t < duration){
      if(since >= FRAME_S){ since = 0; act.leds(frame(t)); }
      if(motion){ const m = motion(t); if(m) act.drive(m[0], m[1]); }
      if(pose) act.posture(pose(t));
      const dt = yield; t += dt; since += dt;
    }
  } finally { if(motion) act.stop(); }
}
const hue = f => moodHueOf(f.valence);
const bump = k => Math.sin(Math.PI*clamp(k, 0, 1));

const Rest = { name:'rest', interruptible:true,                       // a slow glow in the colour of the mood
  utility: () => 1.0,
  *run(act){ const f = act.feel, period = 5 - 3*f.arousal, look = act.rng.uniform(-0.5, 0.5);
    yield* animate(act, act.rng.uniform(4, 7), t => breathe(hue(f), 0.7, t, period, 0.08, 0.25 + 0.5*f.energy), null,
      t => ({ height:0.18*Math.sin(2*Math.PI*t/period), head:look*bump(t/5) })); } };

const WatchPerson = { name:'watch', interruptible:true,               // someone is here: keep looking at them, attentive and bright
  utility: (f, s) => s.people.length ? 2.0 + 1.5*f.social : 0,
  *run(act){ const h = hue(act.feel), side = act.rng.choice([-1, 1]), dur = act.rng.uniform(4, 7);
    yield* animate(act, dur, t => breathe(h, 0.5, t, 2.5, 0.3, 0.8), () => (act.lookAtNearest(), null),
      t => ({ height:0.7, roll:side*0.1*bump((t-1.2)/1.6), pitch:0.05*bump((t-1.2)/1.6) })); } };

const Doze = { name:'doze', interruptible:true, resting:true,         // fold down and sleep; a noise or a visitor wakes it
  utility: (f, s) => s.people.length && f.energy > 0.3 ? 0.1 : 3.0*(1-f.energy)**2 + (s.charging ? 1.5 : 0),
  *run(act){ act.lie(true);
    try{ yield* animate(act, act.rng.uniform(8, 14), t => breathe(230, 0.8, t, 7.0, 0.02, 0.12)); }
    finally{ act.lie(false); } } };

const LookAround = { name:'look_around', interruptible:true, active:true,   // curious: peer down, a glance one way, a pause, a glance the other
  utility: f => (0.8*f.arousal + 1.2*f.curiosity) * f.energy,
  *run(act){ const h = hue(act.feel), first = act.rng.choice([-1, 1]);
    if(act.rng.random() < 0.6) yield* animate(act, 1.3, t => chase(h, 0.6, t, 6), null, t => ({ pitch:0.26*bump(t/1.3), height:-1.6*bump(t/1.3), head:first*0.3*bump(t/1.3) }));
    for(const d of [first, -first]){
      yield* animate(act, 0.8, t => chase(h, 0.6, t, 10*d), t => [0, Math.trunc(120*d*Math.sin(Math.PI*t/0.8))], t => ({ head:-d*0.75*clamp(t/0.5, 0, 1), height:0.5 }));
      yield* animate(act, act.rng.uniform(0.6, 1.2), () => chase(h, 0.6, 0, 0), null, () => ({ head:-d*0.75, height:0.5, roll:-d*0.05 }));
    }
    act.feel.curiosity *= 0.5; } };

const Wiggle = { name:'wiggle', interruptible:true, active:true,     // happy: a side-to-side shimmy with sparkles
  utility: (f, s) => Math.max(0, f.valence - 0.3) * 2.0 * f.energy * (s.people.length ? 1.5 : 0.6),
  *run(act){ const h = hue(act.feel);
    yield* animate(act, 1.6, () => sparkle(act.rng, h, 0.35), t => [0, Math.floor(t/0.2) % 2 === 0 ? 140 : -140],
      t => ({ roll:(Math.floor(t/0.2) % 2 === 0 ? 0.1 : -0.1), height:0.4 }));
    act.feel.boredom *= 0.7; } };

const PlayBow = { name:'play', interruptible:true, active:true,      // inviting play: dip forward and back, then a little hop
  utility: (f, s) => !s.people.length || f.energy < 0.45 ? 0 : Math.max(0, f.valence) * f.arousal * 2.5,
  *run(act){ act.sound(SOUND_HAPPY);
    yield* animate(act, 1.2, t => rainbow(t, 200), t => [t % 0.6 < 0.3 ? 110 : -110, 0], t => ({ pitch:0.3*bump(t/0.9), height:-2.4*bump(t/0.9) }));
    act.jump();
    yield* animate(act, 0.9, t => rainbow(t, 300)); } };

const Zoomies = { name:'zoomies', interruptible:true, active:true,   // too much joy: quick spins, and a flip when really excited
  utility: (f, s) => f.energy < 0.6 || !s.motion_available ? 0 : f.arousal * Math.max(0, f.valence) * 1.8,
  *run(act){ const d = act.rng.choice([-1, 1]);
    yield* animate(act, 2.0, t => rainbow(t, 400), () => [60, 150*d], () => ({ roll:-d*0.07 }));
    if(act.feel.arousal > 0.55 && act.rng.random() < 0.6 && act.flip()) yield* animate(act, 1.3, t => rainbow(t, 500));
    act.feel.fatigue += 0.03; } };

const Fidget = { name:'fidget', interruptible:true,                   // bored: restless twinkles and a small shuffle
  utility: f => 1.6*f.boredom,
  *run(act){ const h = act.rng.uniform(0, 360), shuffle = act.rng.choice([-80, 80]), side = act.rng.choice([-1, 1]);
    yield* animate(act, act.rng.uniform(2, 3), t => sparkle(act.rng, h + 40*t, 0.15, 0.05), t => [t < 0.4 ? shuffle : 0, 0],
      t => ({ roll:side*0.08*Math.sin(t*3), head:side*0.35*Math.sin(t*1.7) }));
    act.feel.boredom *= 0.6; } };

const Lonely = { name:'lonely', interruptible:true,                   // nobody around for a long time: a soft blue search and a little whine
  utility: (f, s) => !s.people.length && f.social > 0.55 ? 2.2*f.social : 0,
  *run(act){ act.sound(SOUND_ALERT);
    yield* animate(act, 4.0, t => chase(225, 0.8, t, 3, 1.5, 0.02), t => [0, t < 1.0 ? 70 : (t > 2.0 && t < 3.0 ? -70 : 0)],
      t => ({ pitch:0.16, height:-1.2, head:0.6*Math.sin(t*1.4) })); } };

const GoToBed = { name:'go_to_bed', interruptible:false, resting:true,   // tired or low: lie down and recharge
  utility: (f, s) => f.needsBed(s) ? 8.0 : 0,
  *run(act){ act.lie(true); act.dock(true);
    try{ yield* animate(act, 12.0, t => breathe(230, 0.8, t, 6.0, 0.02, 0.15)); }
    finally{ act.dock(false); act.lie(false); } } };

const IDLE = [Rest, WatchPerson, Doze, LookAround, Wiggle, PlayBow, Zoomies, Fidget, Lonely, GoToBed];

// reactions
const Greet = { name:'greet', interruptible:false, active:true,       // someone arrived: turn to them, light up, chirp, hop
  *run(act){ act.lookAtNearest();
    for(let i=0;i<2;i++){
      yield* animate(act, 0.15, () => solid(hsv(40, 0.2, 1.0, 0.6)), () => (act.lookAtNearest(), null), () => ({ height:1.2 }));
      yield* animate(act, 0.12, () => OFF);
    }
    act.sound(SOUND_HAPPY);
    if(!act.jump()) yield* animate(act, 0.8, t => rainbow(t), t => [t < 0.4 ? 100 : -100, 0]);
    yield* animate(act, 1.5, t => rainbow(t, 240), () => (act.lookAtNearest(), null), t => ({ height:0.8, roll:0.09*Math.sin(t*5) })); } };

const Startled = { name:'startled', interruptible:false,              // picked up or tipped: a flicker and an alert sound
  *run(act){ act.sound(SOUND_ALERT);
    yield* animate(act, 1.0, t => solid(hsv(0, Math.floor(t*12) % 2 ? 0.9 : 0.1, 1.0)), null, t => ({ pitch:-0.2*bump(t/0.7), height:1.8*bump(t/0.7) })); } };

const Sigh = { name:'sigh', interruptible:true,                       // everyone left: dim down for a moment
  *run(act){ yield* animate(act, 2.5, t => breathe(220, 0.7, t, 2.5, 0.25*(1 - t/2.5), 0.3), null, t => ({ height:-1.5*bump(t/2.5), pitch:0.1*bump(t/2.5) })); } };

const Stir = { name:'stir', interruptible:true,                       // a noise while dozing: a sleepy flicker that does not wake Beni
  *run(act){ act.lie(true); try{ yield* animate(act, 1.2, t => breathe(230, 0.6, t, 1.2, 0.02, 0.35)); } finally{ act.lie(false); } } };

const Delight = { ...Wiggle, name:'delight', interruptible:false };  // a pat on the head: the happy shimmy, straight away

const REACTIONS = { someone_arrived:Greet, picked_up:Startled, loud_noise:Startled, everyone_left:Sigh, praised:Delight };

// ---- engine ---------------------------------------------------------------------
const PERCEPTION_S = 0.1, TEMPERATURE = 0.5, REPEAT_PENALTY = 0.5, SOUND_DEDUPE_S = 1.2, OWN_SOUND_DEAF_S = 1.5;
function makeRng(seed){                        // small seeded generator (mulberry32)
  let a = seed >>> 0;
  const random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { random, uniform:(lo, hi) => lo + (hi-lo)*random(), choice:list => list[Math.floor(random()*list.length)] };
}

// `rate` speeds up only the slow drift of the feelings (boredom, curiosity, loneliness), so things
// happen on a desk in minutes rather than hours; behaviours themselves always run in real time.
export function createLife(body, { seed=Date.now(), rate=1 } = {}){
  if(!(Number.isFinite(rate) && rate > 0)) rate = 1;
  if(!Number.isFinite(seed)) seed = Date.now();
  const rng = makeRng(seed), feel = new Feelings(), perception = new Perception();
  const life = { feelings:feel, current:null, emotion:['calm', 0.35], history:[], now:0 };
  let gen = null, queued = null, acc = 0, ownSoundAt = -9; const lastSound = {};
  const act = {
    feel, rng,
    get senses(){ return body.senses(); },
    leds: frame => body.setLeds(frame),
    drive: (forward=0, turn=0) => body.drive(clamp(forward, -MAX_STICK, MAX_STICK), clamp(turn, -MAX_STICK, MAX_STICK)),
    stop: () => { body.drive(0, 0); body.posture({}); },
    lookAtNearest(){
      const people = body.senses().people;
      if(!people.length){ body.drive(0, 0); return false; }
      body.lookAt(people.reduce((a, b) => b.closeness > a.closeness ? b : a).x); return true;
    },
    jump: () => body.jump(),
    flip: () => body.flip(),
    posture: p => body.posture(p),
    lie: on => body.lie(on),
    dock: on => body.dock(on),
    // a sound effect; the body may refuse (speaker off), and Beni never counts its own sounds as heard
    sound(effect){ if(life.now - (lastSound[effect] ?? -9) < SOUND_DEDUPE_S) return; lastSound[effect] = life.now;
      if(body.playSound(effect)) ownSoundAt = life.now; },
  };
  function choose(){
    const senses = body.senses();
    const weights = IDLE.map(b => { let u = b.utility(feel, senses); if(b === life.current) u *= REPEAT_PENALTY; return u > 0 ? Math.exp(u/TEMPERATURE) : 0; });
    let r = rng.random() * weights.reduce((a, b) => a + b, 0);
    for(let i=0;i<IDLE.length;i++){ r -= weights[i]; if(r <= 0) return IDLE[i]; }
    return Rest;
  }
  function begin(behaviour){
    life.current = behaviour; gen = behaviour.run(act);
    life.history.push(behaviour.name); if(life.history.length > 60) life.history.shift();
  }
  function interruptWith(reaction){
    if(life.current && gen && !life.current.interruptible) return;
    queued = reaction;
    if(gen){ gen.return(); gen = null; act.stop(); }
  }
  // something happened that the senses cannot show (a pat on the head, for example)
  life.event = name => {
    feel.feel(name, life.now);
    const dozing = life.current === Doze || life.current === GoToBed;
    if(name === 'loud_noise' && dozing) return interruptWith(Stir);            // a noise stirs a dozing Beni, it does not wake it
    if(REACTIONS[name]) interruptWith(REACTIONS[name]);
  };
  life.tick = dt => {
    life.now += dt; acc += dt;
    while(acc >= PERCEPTION_S){
      acc -= PERCEPTION_S;
      const senses = body.senses();
      feel.step(PERCEPTION_S*rate, senses, !!life.current?.active, !!life.current?.resting);
      for(const event of perception.update(senses, life.now, life.now - ownSoundAt < OWN_SOUND_DEAF_S)) life.event(event);
      life.emotion = feel.emotion(senses.people.length === 0);
    }
    if(!gen){ begin(queued || choose()); queued = null; }
    if(gen.next(dt).done){ gen = null; act.stop(); }
  };
  life.stop = () => { if(gen){ gen.return(); gen = null; } act.stop(); life.current = null; };
  return life;
}
