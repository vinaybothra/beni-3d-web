// Beni's hearing for the built-in engine: how loud the room is, from the Mac's microphone.
// Only a loudness number (0..100) ever leaves this file; nothing is recorded or sent anywhere.
// Off until start() is called, and stop() releases the microphone again.

let stream = null, ctx = null, analyser = null, buf = null;
let starting = null, gen = 0, ended = null;        // one request at a time; gen tells a late answer it is no longer wanted

export function start(){
  if(analyser) return Promise.resolve();
  if(starting) return starting;                      // asked twice while the browser is still asking: the same answer
  if(!navigator.mediaDevices?.getUserMedia) return Promise.reject(Object.assign(new Error('no microphone here'), { name:'NotFoundError' }));
  const mine = ++gen;
  starting = (async () => {
    const s = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:false, autoGainControl:false } });
    if(mine !== gen){ s.getTracks().forEach(t => t.stop()); throw Object.assign(new Error('switched off while asking'), { name:'AbortError' }); }
    stream = s;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if(ctx.state === 'suspended') ctx.resume();
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    buf = new Float32Array(analyser.fftSize);
    for(const t of stream.getAudioTracks()) t.addEventListener('ended', () => ended?.());   // unplugged, or permission taken back
  })().finally(() => { starting = null; });
  return starting;
}
export function stop(){
  gen++;
  stream?.getTracks().forEach(t => t.stop()); ctx?.close();
  stream = ctx = analyser = buf = null;
}
// called when the microphone goes away by itself
export function onEnd(fn){ ended = fn; }
// 0 = silence, about 15 a quiet room, 50–65 someone talking, 80+ a clap; null when the mic is off
export function level(){
  if(!analyser) return null;
  analyser.getFloatTimeDomainData(buf);
  let sum = 0; for(const v of buf) sum += v*v;
  const db = 20*Math.log10(Math.sqrt(sum/buf.length) + 1e-6);
  return Math.round(Math.max(0, Math.min(100, (db + 60)/60*100)));
}
