// Random colours for the dice at the end of the colour pies: a new palette built from a colour
// harmony every time, in the same shape as the fixed ones: [body, ears, wheels] plus an optional eye glow.
//
// Colours are chosen in OKLCH (lightness, chroma, hue), where equal steps look equal, then checked for
// contrast so Beni's parts stay easy to tell apart: the ears always stand out from the body, the
// wheels never melt into it, and a palette is never a near-copy of the one Beni is wearing.

const HEX = /^#[0-9a-f]{6}$/i;
// a saved random palette is only trusted if it is exactly 3 or 4 colours like #12ab3f
export const validColors = c => Array.isArray(c) && c.length >= 3 && c.length <= 4 && c.every(x => typeof x === 'string' && HEX.test(x));

// OKLCH → sRGB channels (0..1); null when the colour is outside what a screen can show
function oklchToRgb(L, C, h){
  const a = C*Math.cos(h*Math.PI/180), b = C*Math.sin(h*Math.PI/180);
  const l = (L + 0.3963377774*a + 0.2158037573*b)**3, m = (L - 0.1055613458*a - 0.0638541728*b)**3, s = (L - 0.0894841775*a - 1.2914855480*b)**3;
  const lin = [4.0767416621*l - 3.3077115913*m + 0.2309699292*s, -1.2684380046*l + 2.6097574011*m - 0.3413193965*s, -0.0041960863*l - 0.7034186147*m + 1.7076147010*s];
  if(lin.some(v => v < -1e-4 || v > 1 + 1e-4)) return null;
  return lin.map(v => { v = Math.min(1, Math.max(0, v)); return v <= 0.0031308 ? 12.92*v : 1.055*v**(1/2.4) - 0.055; });
}
// the colour at L and h with as much of chroma C as fits on screen, as #rrggbb
function color(L, C, h){
  for(let c = C; c >= 0; c -= 0.005){ const rgb = oklchToRgb(L, c, h); if(rgb) return '#' + rgb.map(v => Math.round(v*255).toString(16).padStart(2, '0')).join(''); }
  return L > 0.5 ? '#ffffff' : '#000000';
}
const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)/255);
function luminance(hex){ const [r, g, b] = channels(hex).map(v => v <= 0.03928 ? v/12.92 : ((v + 0.055)/1.055)**2.4); return 0.2126*r + 0.7152*g + 0.0722*b; }
const contrast = (x, y) => { const a = luminance(x), b = luminance(y); return (Math.max(a, b) + 0.05)/(Math.min(a, b) + 0.05); };
const apart = (x, y) => Math.hypot(...channels(x).map((v, i) => v - channels(y)[i]));

// prev: the colours Beni wears now (or null). rand: a 0..1 random source.
export function randomPalette(prev = null, rand = Math.random){
  const r = (lo, hi) => lo + rand()*(hi - lo), any = a => a[Math.floor(rand()*a.length)];
  let best = null;
  for(let tries = 0; tries < 80; tries++){
    const hue = r(0, 360), style = any(['light', 'dark', 'bold']);
    // the body: a clean near-white, a deep near-black, or a strong colour
    const bodyL = style === 'light' ? r(0.9, 0.97) : style === 'dark' ? r(0.22, 0.33) : r(0.5, 0.72);
    const body = color(bodyL, style === 'light' ? r(0.01, 0.05) : style === 'dark' ? r(0.02, 0.07) : r(0.12, 0.19), hue);
    // the ears: an accent across the colour wheel (opposite, split-opposite or a third of the way round);
    // on a plain body a neighbouring hue works too, as the lightness already sets them apart
    const turn = any(style === 'bold' ? [180, 150, 210, 120, 240] : [180, 150, 210, 120, 240, 30, -30]);
    const earH = (hue + turn + 360) % 360;
    const ear = style === 'bold' ? (rand() < 0.5 ? color(r(0.93, 0.97), r(0.02, 0.06), earH) : color(r(0.22, 0.3), r(0.04, 0.09), earH))
                                 : color(r(0.6, 0.74), r(0.15, 0.21), earH);
    // the wheels: a quiet grey with a hint of the body's hue, lighter or darker than the body
    const wheelL = style === 'light' ? r(0.4, 0.62) : style === 'dark' ? r(0.52, 0.8) : rand() < 0.5 ? r(0.25, 0.34) : r(0.88, 0.95);
    const wheel = color(wheelL, r(0.008, 0.03), hue);
    const colors = [body, ear, wheel];
    if(rand() < 0.5) colors.push(color(0.95, r(0.04, 0.07), earH));      // sometimes the eyes glow with a tint of the accent
    // readable: ears stand out from the body, wheels are not lost in it, and it is not what Beni already wears
    const ok = contrast(body, ear) >= 2.2 && contrast(body, wheel) >= 1.9 && apart(ear, wheel) > 0.25
            && !(validColors(prev) && apart(body, prev[0]) + apart(ear, prev[1]) < 0.35);
    if(ok) return colors;
    best = colors;
  }
  return best;
}
