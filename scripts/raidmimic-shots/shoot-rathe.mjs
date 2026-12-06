// Renders the Rathe Council ring chips: the REAL mobinfo.html and extarget.html in Chromium, fed by a stand-in agent that
// answers /api/state and /api/extended-target from fixtures.mjs (invented names only).
//
//   node scripts/raidmimic-shots/shoot-rathe.mjs <out-dir>
//
// Writes rathe-targetinfo.png (MEZ, NO MEZ and position-only Target Info, stacked) and rathe-exttarget.png.
// Same environment as shoot.mjs: Playwright (PLAYWRIGHT_MODULE_DIR) and a Chromium binary (CHROMIUM).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as F from './fixtures.mjs';

const require = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node-tools/node_modules') + '/');
const { chromium } = require('playwright');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIMIC = path.resolve(HERE, '../../apps/mimic');
const OUT = process.argv[2] || path.join(HERE, 'out');
fs.mkdirSync(OUT, { recursive: true });
// `node shoot-rathe.mjs <out-dir> mez10` renders the ten-minute mez countdown captures (mez10-*.png) instead of the clock ones.
const MEZ10 = process.argv[3] === 'mez10';
const PFX = MEZ10 ? 'mez10' : 'rathe';

const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/api/state' || u.pathname === '/api/timers') {
    // Each Target Info frame names its state in its own query (?r=mez|nomez|pos); the Referer carries it back here.
    const m = /[?&]r=(mez|nomez|pos)/.exec(String(req.headers.referer || ''));
    return json(MEZ10 ? F.targetRatheMez() : F.targetRathe(m ? m[1] : 'mez'));
  }
  if (u.pathname === '/api/extended-target') return json(MEZ10 ? F.extRatheMez() : F.extRathe());
  if (u.pathname === '/api/target-history') return json({ targets: [], rev: 'x' });
  if (u.pathname === '/api/npc-interact') return json({ loading: true });
  if (u.pathname === '/__compose') {
    const frames = JSON.parse(u.searchParams.get('f'));
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end('<!doctype html><body style="margin:0">' + frames.map(([src, w, h]) =>
      `<iframe src="${src}" style="border:0;width:${w}px;height:${h}px;background:transparent;display:block;margin-bottom:10px"></iframe>`).join('') + '</body>');
  }
  const f = path.join(MIMIC, u.pathname.replace(/^\/+/, ''));
  if (f.startsWith(MIMIC) && fs.existsSync(f) && fs.statSync(f).isFile()) {
    res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' });
    return res.end(fs.readFileSync(f));
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const PORT = srv.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });

const BACKDROP = `
  html{padding:22px;box-sizing:border-box;
    background:
      radial-gradient(ellipse 60% 45% at 18% 12%, rgba(86,112,74,.38), transparent 70%),
      radial-gradient(ellipse 55% 50% at 88% 30%, rgba(70,60,104,.34), transparent 70%),
      linear-gradient(165deg,#0c1210,#151c17 48%,#0a0e14) !important;}
  body{background:transparent !important}`;

async function open(file, { w, h = 900 }) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, timezoneId: 'America/New_York' });
  page.on('pageerror', (e) => console.log('PAGEERROR', file, e.message));
  await page.addInitScript(({ port, T, css }) => {
    Date.now = () => T;
    window.mimic = new Proxy({}, { get: (t, k) => (k === 'getAgentPort' ? () => Promise.resolve(port) : () => Promise.resolve(null)) });
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = window.top === window ? css : 'html{background:transparent !important;padding:0 !important}'; document.head.appendChild(s); });
  }, { port: PORT, T: F.T, css: BACKDROP });
  await page.goto(`http://127.0.0.1:${PORT}/${file}`);
  await page.waitForTimeout(2600);
  return page;
}

// Target Info: three frames, one per state, stacked on one backdrop.
{
  const frames = (MEZ10 ? ['mez'] : ['mez', 'nomez', 'pos']).map((r) => ['/mobinfo.html?r=' + r, 520, 118]);
  const p = await open('__compose?f=' + encodeURIComponent(JSON.stringify(frames)), { w: 570, h: frames.length * 128 + 50 });
  await p.screenshot({ path: path.join(OUT, PFX + '-targetinfo.png') });
  await p.close();
  console.log(PFX + '-targetinfo ok');
}

// Extended Target: the three rows together.
{
  const p = await open('extarget.html', { w: 580 });
  await p.waitForTimeout(2200);
  const box = await p.evaluate(() => { const r = document.getElementById('wrap').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await p.screenshot({ path: path.join(OUT, PFX + '-exttarget.png'), clip: { x: 0, y: 0, width: Math.ceil(box.x + box.w + 22), height: Math.ceil(box.y + box.h + 22) } });
  await p.close();
  console.log(PFX + '-exttarget ok');
}
await browser.close();
srv.close();
