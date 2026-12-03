// Smoke test: serves the site, opens both pages in headless Chromium and checks that they load,
// draw, live and play without a single error in the console.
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
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png' };

// A plain static server. /api/life answers "no brain here", the same as the hosted site.
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if(path === '/api/life'){ res.writeHead(200, { 'content-type':'application/json' }); res.end('{"ok":false}'); return; }
  const file = normalize(join(ROOT, path === '/' ? 'index.html' : path));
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

async function check(name, fn){
  const page = await browser.newPage({ viewport:{ width:1280, height:800 } });
  const errors = [], logs = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if(m.type() !== 'error'){ logs.push(m.text()); return; }
    // feel.js looks for an optional return.mp3 / .wav / .m4a clip; a 404 for it is expected
    if(/\/return\.(mp3|wav|m4a)$/.test(m.location().url || '')) return;
    errors.push(`${m.text()} ${m.location().url || ''}`.trim());
  });
  try{
    await fn(page, logs);
    if(errors.length) throw new Error('errors in the page:\n    ' + errors.join('\n    '));
    results.push([true, name]);
  }catch(e){ results.push([false, name, e.message]); }
  await page.screenshot({ path:join(OUT, name.replace(/\W+/g, '-').toLowerCase() + '.png') }).catch(() => {});
  await page.close();
}
const logged = async (logs, prefix) => {
  for(let i = 0; i < 300 && !logs.some(l => l.startsWith(prefix)); i++) await new Promise(ok => setTimeout(ok, 100));
  const line = logs.find(l => l.startsWith(prefix));
  if(!line) throw new Error(`no "${prefix}" line in the console`);
  return JSON.parse(line.slice(prefix.length));
};
const expect = (ok, what) => { if(!ok) throw new Error(what); };

await check('Model page loads and draws', async page => {
  await page.goto(BASE + 'index.html');
  await page.locator('body > canvas').waitFor();
  expect(await page.evaluate(() => !!document.querySelector('body > canvas').getContext('webgl2')), 'the canvas has no WebGL context');
  for(const id of ['play', 'alive', 'engine', 'speaker', 'mic', 'theme']) await page.locator('#' + id).waitFor();
  await page.waitForTimeout(1500);
});

await check('Personality engine lives by itself', async (page, logs) => {
  await page.goto(BASE + 'index.html?seed=1&ff=120');
  const life = await logged(logs, 'LIFE ');
  expect(Array.isArray(life.did) && life.did.length > 0, 'Beni did nothing in two minutes: ' + JSON.stringify(life));
});

await check('Theme switch changes Beni', async page => {
  await page.goto(BASE + 'index.html?theme=light');
  const before = await page.locator('#theme').textContent();
  await page.locator('#theme').click();
  expect(await page.locator('#theme').textContent() !== before, 'the theme button did not change');
  expect(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'the page did not switch to black Beni');
});

await check('Beni Run plays itself', async (page, logs) => {
  await page.goto(BASE + 'game.html?demo=1&ff=60');
  const run = await logged(logs, 'FF ');
  expect(run.top > 0, 'no score after a minute of play: ' + JSON.stringify(run));
});

await check('Beni Run starts on Space and scores', async page => {
  await page.goto(BASE + 'game.html');
  await page.locator('canvas').waitFor();
  await page.waitForTimeout(500);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => +document.getElementById('score').textContent > 0, null, { timeout:15000 });
});

await check('Play runner moves into the game', async page => {
  await page.goto(BASE + 'index.html');
  await page.locator('#play').click();
  const game = page.frameLocator('#runner');
  await game.locator('#score').waitFor({ timeout:15000 });
  await page.waitForTimeout(2500);
});

await browser.close();
server.close();

for(const [ok, name, why] of results) console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '\n  ' + why}`);
const failed = results.filter(r => !r[0]).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
