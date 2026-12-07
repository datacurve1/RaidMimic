// Renders Target Info's history: a past Rathe Councilman card (#id + clock chip) and the ☰ List view. The REAL mobinfo.html in
// Chromium, fed by a stand-in agent that answers /api/state and /api/target-history from fixtures.mjs (invented names only).
//
//   node scripts/raidmimic-shots/shoot-thist.mjs <out-dir>
//
// Writes thist-card.png and thist-list.png. Same environment as shoot.mjs (PLAYWRIGHT_MODULE_DIR, CHROMIUM).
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

const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/api/state' || u.pathname === '/api/timers') return json(F.targetGuardian());
  if (u.pathname === '/api/target-history') {
    const key = u.searchParams.get('key');
    const out = { rev: 'r1', max: 50, targets: F.TARGET_HISTORY };
    if (key) out.mi = F.targetPast(key);
    return json(out);
  }
  if (u.pathname === '/api/npc-interact') return json({ loading: true });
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

async function open() {
  const page = await browser.newPage({ viewport: { width: 640, height: 420 }, deviceScaleFactor: 2, timezoneId: 'America/New_York' });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.addInitScript(({ port, T, css }) => {
    Date.now = () => T;
    window.mimic = new Proxy({}, { get: (t, k) => (k === 'getAgentPort' ? () => Promise.resolve(port) : () => Promise.resolve(null)) });
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  }, { port: PORT, T: F.T, css: BACKDROP });
  await page.goto(`http://127.0.0.1:${PORT}/mobinfo.html`);
  await page.waitForTimeout(2200);
  return page;
}
async function shoot(page, name) {
  const box = await page.evaluate(() => { const r = document.getElementById('wrap').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.screenshot({ path: path.join(OUT, name), clip: { x: 0, y: 0, width: Math.ceil(box.x + box.w + 22), height: Math.ceil(box.y + box.h + 22) } });
  console.log(name, 'ok');
}

// (a) paged back one target: the newest past one is the 6 o'clock councilman, seen 8m ago.
{
  const p = await open();
  await p.click('#pgPrev');
  await p.waitForTimeout(1500);
  await shoot(p, 'thist-card.png');
  await p.close();
}
// (b) the list.
{
  const p = await open();
  await p.click('#pgView');
  await p.waitForTimeout(800);
  await shoot(p, 'thist-list.png');
  await p.close();
}
await browser.close();
srv.close();
