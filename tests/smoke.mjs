// Smoke test: serves the site, opens the pages of both versions (v2/ the realistic Beni, v1/ the cute one)
// in headless Chromium and checks that they load, draw, live and play without a single error in the console.
//
//   npm ci && npx playwright install chromium
//   npm test
//
// Screenshots of every page go to test-results/ so a failing run can be looked at.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'test-results');
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.bin':'application/octet-stream' };

// A plain static server. /api/life answers "no brain here", the same as the hosted site.
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if(path === '/api/life'){ res.writeHead(200, { 'content-type':'application/json' }); res.end('{"ok":false}'); return; }
  const file = normalize(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
  if(!file.startsWith(ROOT)){ res.writeHead(403); res.end(); return; }
  try{ const body = await readFile(file); res.writeHead(200, { 'content-type':TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); }
  catch{ res.writeHead(404); res.end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${server.address().port}/`;
await mkdir(OUT, { recursive:true });

// WebGL in a headless browser without a GPU: software rendering
const browser = await chromium.launch({ args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = [];

// One page per address. Building the 3D scene is the slow part in software rendering, so the model
// page is opened once and its checks run on it in turn.
async function open(url, phone=false){
  // a small window: every pixel is drawn by the CPU here (phone: a touch screen on its side)
  const page = await browser.newPage(phone ? { viewport:{ width:640, height:360 }, isMobile:true, hasTouch:true } : { viewport:{ width:640, height:400 } });
  const errors = [], logs = [], responses = [];
  page.on('response', r => responses.push([new URL(r.url()).pathname, r.status()]));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if(m.type() === 'warning'){ errors.push('warning: ' + m.text()); return; }      // warnings fail the test too (a bad parts file only warns)
    if(m.type() !== 'error'){ logs.push(m.text()); return; }
    // feel.js looks for an optional return.mp3 / .wav / .m4a clip; a 404 for it is expected
    if(/\/return\.(mp3|wav|m4a)$/.test(m.location().url || '')) return;
    errors.push(`${m.text()} ${m.location().url || ''}`.trim());
  });
  await page.goto(BASE + url);
  return { page, errors, logs, responses };
}
async function check(name, tab, fn){
  const t0 = Date.now(), seen = tab.errors.length;
  try{
    await fn(tab.page, tab.logs);
    const fresh = tab.errors.slice(seen);
    if(fresh.length) throw new Error('errors in the page:\n    ' + fresh.join('\n    '));
    results.push([true, name, '', Date.now() - t0]);
  }catch(e){ results.push([false, name, e.message, Date.now() - t0]); }
  await tab.page.screenshot({ path:join(OUT, name.replace(/\W+/g, '-').toLowerCase() + '.png') }).catch(() => {});
}
const logged = async (logs, prefix) => {
  for(let i = 0; i < 300 && !logs.some(l => l.startsWith(prefix)); i++) await new Promise(ok => setTimeout(ok, 100));
  const line = logs.find(l => l.startsWith(prefix));
  if(!line) throw new Error(`no "${prefix}" line in the console`);
  return JSON.parse(line.slice(prefix.length));
};
const expect = (ok, what) => { if(!ok) throw new Error(what); };

// the top address sends visitors on to the latest version
const top = await open('?theme=light');
await check('Top page opens the latest version', top, async page => {
  await page.waitForURL(/\/v2\/\?theme=light$/, { timeout:10000 });
});
await top.page.close();

for(const v of ['v2', 'v1']){
  // the model page: loads, switches theme, opens the instructions, then moves into the game (last, as it leaves the page)
  const model = await open(`${v}/index.html?theme=light`);
  await check(`${v}: model page loads and draws`, model, async page => {
    await page.locator('body > canvas').waitFor();
    expect(await page.evaluate(() => !!document.querySelector('body > canvas').getContext('webgl2')), 'the canvas has no WebGL context');
    for(const id of ['play', 'alive', 'engine', 'gloss', 'speaker', 'mic', 'hintBtn', 'version']) await page.locator('#' + id).waitFor({ state:'attached' });
    await page.waitForTimeout(500);
  });
  if(v === 'v2') await check('v2: detailed parts load', model, async page => {
    for(let i = 0; i < 150 && !model.responses.some(([p]) => p.endsWith('/v2/parts/beni-parts.bin')); i++) await page.waitForTimeout(100);
    const r = model.responses.find(([p]) => p.endsWith('/v2/parts/beni-parts.bin'));
    expect(r && r[1] === 200, 'the parts file was not fetched: ' + JSON.stringify(r));
    await page.waitForTimeout(1500);                                    // parsed and fitted; a refused file would warn by now
  });
  await check(`${v}: flip curve panel opens, tests a flip and closes`, model, async page => {
    await page.locator('#curveBtn').click();
    await page.locator('#curvePanel').waitFor({ state:'visible' });
    expect(await page.locator('#curveBtn').getAttribute('aria-expanded') === 'true', 'the button does not say the panel is open');
    await page.locator('#curveTest').click(); await page.waitForTimeout(1500);
    await page.keyboard.press('Escape');
    await page.locator('#curvePanel').waitFor({ state:'hidden' });
  });
  await check(`${v}: one colour picker: white, black, the palettes and the dice`, model, async page => {
    expect(await page.evaluate(() => document.documentElement.dataset.theme) === 'light', '?theme=light did not open white Beni');
    const pies = page.locator('#palettes .swatch');
    expect(await pies.first().getAttribute('aria-pressed') === 'true', 'white Beni is not the first colour and the one picked');
    await pies.nth(1).click();
    expect(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'black Beni did not turn the page light');
    expect(await page.evaluate(() => localStorage.getItem('beni-colours')) === '1', 'the picked colours were not saved');
    const dice = page.locator('#palettes .dice'), worn = () => page.evaluate(() => JSON.stringify(window.__beniRun.colors));
    await dice.click(); const first = await worn();
    await dice.click(); const second = await worn();
    expect(first !== second, 'the dice did not mix new colours');
    expect(await dice.getAttribute('aria-pressed') === 'true', 'the dice does not say it is picked');
    expect(await page.evaluate(() => localStorage.getItem('beni-colours')) === 'random', 'the random colours were not saved');
    await page.goto(`${BASE}${v}/index.html`); await page.waitForFunction(() => window.__beniStarted, null, { timeout:20000 });   // a later visit
    expect(await worn() === second && await dice.getAttribute('aria-pressed') === 'true', 'the random colours were not kept for the next visit');
  });
  await check(`${v}: gloss, speaker and mic are icon toggles in the bottom bar`, model, async page => {
    for(const id of ['gloss', 'speaker']){
      const b = page.locator('#dockR #' + id);
      expect(await b.getAttribute('aria-pressed') === 'false' && !(await b.textContent()).trim(), `#${id} is not an icon toggle that starts off`);
      await b.click();
      expect(await b.getAttribute('aria-pressed') === 'true', `#${id} did not switch on`);
      await b.click();
    }
    expect(await page.locator('#dockR #mic').getAttribute('aria-label') === 'Microphone', 'the mic has no name');
  });
  await check(`${v}: a tapped wheel drives Beni and brings it back`, model, async page => {
    if(await page.locator('#engine').textContent() !== '✧ Personality off') await page.locator('#engine').click();   // only the tap moves Beni
    await page.waitForTimeout(1500);                                     // any jump or posture the engine started settles first
    const pose = () => page.evaluate(() => window.__beniTest.pose());
    let from, mid;
    for(let i = 0; i < 3; i++){                                          // a tap during a jump only turns the wheel over: try again
      const at = await page.evaluate(() => window.__beniTest.wheel(0)); from = await pose();
      expect(at, 'no point on screen lands on the left wheel');
      await page.mouse.click(at.x, at.y); await page.waitForTimeout(900);
      mid = await pose();
      if(Math.hypot(mid.x - from.x, mid.z - from.z) > 2) break;
      await page.waitForTimeout(1200);
    }
    expect(Math.hypot(mid.x - from.x, mid.z - from.z) > 2 && mid.th < from.th - 0.05, 'tapping the left wheel did not drive Beni forward and round to its right: ' + JSON.stringify([from, mid]));
    await page.waitForFunction(f => { const p = window.__beniTest.pose(); return Math.hypot(p.x - f.x, p.z - f.z) < 0.3; }, from, { timeout:30000 });   // software drawing is slow: give the drive time to finish
    await page.locator('#engine').click();
  });
  await check(`${v}: instructions open and close`, model, async page => {
    expect(!(await page.locator('#hint').isVisible()), 'the instructions show before they are asked for');
    await page.locator('#hintBtn').click();
    await page.locator('#hint').waitFor({ state:'visible' });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('hintBtn').getAttribute('aria-expanded') === 'false');
    const other = v === 'v2' ? '../v1/' : '../v2/';
    expect(await page.locator('#version').getAttribute('href') === other, 'the version switch points to the wrong place');
  });
  await check(`${v}: play runner moves into the game`, model, async page => {
    await page.locator('#play').click();
    await page.frameLocator('#runner').locator('#score').waitFor({ timeout:15000 });
    await page.waitForTimeout(1000);
  });
  await model.page.close();

  const life = await open(`${v}/index.html?seed=1&ff=120`);
  await check(`${v}: personality engine lives by itself`, life, async (page, logs) => {
    const did = await logged(logs, 'LIFE ');
    expect(Array.isArray(did.did) && did.did.length > 0, 'Beni did nothing in two minutes: ' + JSON.stringify(did));
  });
  await life.page.close();

  const demo = await open(`${v}/game.html?demo=1&ff=60`);
  await check(`${v}: Beni Run plays itself`, demo, async (page, logs) => {
    const run = await logged(logs, 'FF ');
    expect(run.top > 0, 'no score after a minute of play: ' + JSON.stringify(run));
  });
  await demo.page.close();

  const game = await open(`${v}/game.html`);
  await check(`${v}: Beni Run starts on Space, speeds up on →, scores and pauses on P`, game, async page => {
    await page.locator('canvas').waitFor();
    await page.waitForTimeout(500);
    await page.keyboard.press('Space');
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300); await page.keyboard.up('ArrowRight');
    await page.waitForFunction(() => +document.getElementById('score').textContent > 0, null, { timeout:15000 });
    await page.keyboard.press('p');
    expect(await page.locator('#msgTitle').textContent() === 'Paused', 'P did not pause the game');
    const held = await page.locator('#score').textContent(); await page.waitForTimeout(600);
    expect(await page.locator('#score').textContent() === held, 'the score kept going while paused');
    await page.keyboard.press('Space');
    await page.waitForFunction(s => document.getElementById('score').textContent !== s, held, { timeout:5000 });
  });
  await game.page.close();

  const touch = await open(`${v}/game.html`, true);
  await check(`${v}: Beni Run on a touch screen shows its three bands and starts on a tap`, touch, async page => {
    await page.locator('canvas').waitFor(); await page.waitForTimeout(500);
    expect(await page.locator('#zones').evaluate(z => z.classList.contains('show')), 'the touch bands are not shown on the ready screen');
    expect(await page.locator('#msgSub').textContent() === 'Tap anywhere to start', 'the ready screen does not speak touch');
    await page.touchscreen.tap(320, 60);
    await page.waitForFunction(() => +document.getElementById('score').textContent > 0, null, { timeout:15000 });
    expect(!(await page.locator('#zones').evaluate(z => z.classList.contains('show'))), 'the touch bands stay up while running');
  });
  await touch.page.close();
}

await browser.close();
server.close();

for(const [ok, name, why, ms] of results) console.log(`${ok ? '✓' : '✗'} ${name} (${(ms/1000).toFixed(1)} s)${ok ? '' : '\n  ' + why}`);
const failed = results.filter(r => !r[0]).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
