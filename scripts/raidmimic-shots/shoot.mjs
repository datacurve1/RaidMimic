// Renders the raidmimic landing captures: the REAL Mimic overlay pages (apps/mimic/*.html) in Chromium, fed by a
// stand-in agent that answers their /api/* routes from fixtures.mjs (invented player names only).
//
//   node scripts/raidmimic-shots/shoot.mjs <out-dir>
//
// Needs Playwright (PLAYWRIGHT_MODULE_DIR, default /opt/node-tools/node_modules) and a Chromium binary
// (CHROMIUM, default /opt/pw-browsers/chromium). Writes <name>.png at 2x; web/public/raidmimic/shots holds the
// WebP conversions (`convert <name>.png -quality 80 <name>.webp`). The backdrop is a plain dark gradient, not game art.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as F from './fixtures.mjs';
import * as MAP from './map-fixture.mjs';

const require = createRequire((process.env.PLAYWRIGHT_MODULE_DIR || '/opt/node-tools/node_modules') + '/');
const { chromium } = require('playwright');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIMIC = path.resolve(HERE, '../../apps/mimic');
const OUT = process.argv[2] || path.join(HERE, 'out');
fs.mkdirSync(OUT, { recursive: true });

// What the stand-in agent answers right now (swapped per capture).
let STATE = {};
let NPC = null;
let STATE_THREAT = null;
let MAPSTATE = null;
let ME = null;
let EXT = null;
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/api/state' && STATE_THREAT && String(req.headers.referer || '').includes('threatmeter')) return json(STATE_THREAT);
  if (u.pathname === '/api/command-center' || u.pathname === '/api/state' || u.pathname === '/api/timers') return json(STATE);
  if (u.pathname === '/api/map-state') return json(MAPSTATE || {});
  if (u.pathname === '/api/me') return json(ME || {});
  if (u.pathname === '/api/extended-target') return json(EXT || { targets: [] });
  if (u.pathname === '/api/target-history')return json({ targets: [], rev: 'x' });
  if (u.pathname === '/api/npc-interact') return json(NPC || { loading: true });
  if (u.pathname === '/__compose') {
    const frames = JSON.parse(u.searchParams.get('f'));
    // col=1 stacks the frames one under the other (the Map over Target Info); the default lays them side by side.
    const col = u.searchParams.get('col') === '1';
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end('<!doctype html><body style="margin:0">' + frames.map(([src, w, h]) =>
      `<iframe src="${src}" style="border:0;width:${w}px;height:${h}px;background:transparent;${col ? 'display:block;margin-bottom:10px' : 'vertical-align:middle;margin-right:12px'}"></iframe>`).join('') + '</body>');
  }
  const f = path.join(MIMIC, u.pathname.replace(/^\/+/, ''));
  if (f.startsWith(MIMIC) && fs.existsSync(f) && fs.statSync(f).isFile()) {
    res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' });
    // The Map names its walls "Wolf Pack" when the agent holds no map file of the player's own. These walls are EQEmu's, and the
    // agent has no label for that layer, so the capture is served with the label reworded (the repo's map.html is untouched).
    if (u.pathname === '/map.html') return res.end(fs.readFileSync(f, 'utf8').replace("return 'walls: Wolf Pack';", "return 'walls: EQEmu (generated)';"));
    return res.end(fs.readFileSync(f));
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const PORT = srv.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });

// A dark, in-game-like ground: a few soft pools of colour on a near-black field. No game art.
const BACKDROP = `
  html{padding:22px;box-sizing:border-box;
    background:
      radial-gradient(ellipse 60% 45% at 18% 12%, rgba(86,112,74,.38), transparent 70%),
      radial-gradient(ellipse 55% 50% at 88% 30%, rgba(70,60,104,.34), transparent 70%),
      radial-gradient(ellipse 70% 40% at 40% 100%, rgba(120,84,50,.30), transparent 70%),
      linear-gradient(165deg,#0c1210,#151c17 48%,#0a0e14) !important;}
  body{background:transparent !important}`;

async function open(file, { w, h = 1800, query = '', freeze = true, ls = {} }) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, timezoneId: 'America/New_York' });
  page.on('pageerror', (e) => console.log('PAGEERROR', file, e.message));
  await page.addInitScript(({ port, T, freeze, ls, css }) => {
    if (freeze) Date.now = () => T;
    window.mimic = new Proxy({}, { get: (t, k) => (k === 'getAgentPort' ? () => Promise.resolve(port) : () => Promise.resolve(null)) });
    try { for (const k in ls) localStorage.setItem(k, ls[k]); } catch (e) {}
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = window.top === window ? css : 'html{background:transparent !important;padding:0 !important}'; document.head.appendChild(s); });
  }, { port: PORT, T: F.T, freeze, ls, css: BACKDROP });
  await page.goto(`http://127.0.0.1:${PORT}/${file}${query}`);
  await page.waitForTimeout(1600);
  return page;
}

// Screenshot the overlay's #wrap plus the backdrop margin around it.
async function shootWrap(page, name, { pad = 22, minW = 0 } = {}) {
  const box = await page.evaluate(() => { const r = document.getElementById('wrap').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const width = Math.max(minW, Math.ceil(box.x + box.w + pad));
  await page.screenshot({ path: path.join(OUT, name + '.png'), clip: { x: 0, y: 0, width, height: Math.ceil(box.y + box.h + pad) } });
  await page.close();
  console.log(name, 'ok');
}

// Command Center
STATE = F.commandCenter();
{
  // Cure, rez and deaths collapsed; every hailed name shown (the "+N more" toggle opened).
  const p = await open('command.html', { w: 480, ls: { wp_cmd_collapsed: JSON.stringify({ cures: true, needsrez: true, deathrecaps: true }) } });
  await p.click('[data-hail-more$="|hailed"]');
  await p.waitForTimeout(500);
  await shootWrap(p, 'cc');
}

// Rolls: the same overlay, first set expanded
STATE = F.rollsState();
{
  const p = await open('command.html', { w: 480 });
  await p.click('.rollMore');
  await p.waitForTimeout(500);
  await shootWrap(p, 'rolls');
}

// Target Info, Stats tab
STATE = F.targetStats();
await shootWrap(await open('mobinfo.html', { w: 604 }), 'target-stats');

// Target Info, F/Q/V tab, quest sub-tab, third answer opened
STATE = F.targetQuest(); NPC = F.npcInteract();
{
  const p = await open('mobinfo.html', { w: 604 });
  await p.click('#tabFactions');
  await p.waitForTimeout(2200);
  const toggles = await p.$$('.qtoggle');
  if (toggles[2]) await toggles[2].click();
  await p.waitForTimeout(700);
  await shootWrap(p, 'target-quest');
}

// DPS: the bar meter beside the table meter, composed on one backdrop. The two overlays read the same
// /api/state route, so the stand-in answers the bar meter (by Referer) from its own fixture.
STATE = F.dps(); STATE_THREAT = F.threat();
{
  const hOf = async (file, w, sel) => {
    const p = await open(file, { w });
    const h = await p.evaluate((q) => document.querySelector(q).getBoundingClientRect().height, sel);
    await p.close();
    return Math.ceil(h + 12);
  };
  const ha = await hOf('threatmeter.html', 330, '#wrap');
  const hb = await hOf('overlay.html', 470, '.hud');
  const p = await open('__compose?f=' + encodeURIComponent(JSON.stringify([['/threatmeter.html', 330, ha], ['/overlay.html', 470, hb]])), { w: 900, h: Math.max(ha, hb) + 60 });
  await p.screenshot({ path: path.join(OUT, 'dps.png'), clip: { x: 0, y: 0, width: 330 + 470 + 12 + 44, height: Math.max(ha, hb) + 44 } });
  await p.close();
}
STATE_THREAT = null;

// Death timeline strip
{
  STATE = F.timeline(Date.now());
  const p = await open('triggers.html', { w: 760, h: 460, freeze: false });
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(OUT, 'timeline.png'), clip: { x: 0, y: 196, width: 760, height: 264 } });
  await p.close();
}

// Map: the whole overlay (the map pane and the Timers list), against a stand-in /api/map-state for Plane of Nightmares.
// Walls are EQEmu-generated (map-walls-ponightmare.json), never Brewall's.
MAPSTATE = MAP.mapState();
{
  const p = await open('map.html', { w: 1000, h: 590, ls: MAP.MAP_LS });
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(OUT, 'map.png'), clip: { x: 0, y: 0, width: 1000, height: 590 } });
  await p.close();
  console.log('map ok');
}

// ─── The second set: the raid on Bertoxxulous in Plane of Disease (fixtures.mjs, map-fixture.mjs) ──────────────────────────

// Map, zoomed in on the building's floor plan: raiders as facing slices, the boss and his target, spawn rings, the toolbar.
MAPSTATE = MAP.raidMapState();
// The pages' clock is frozen at T, and the Map refreshes its top-left coordinates only when 200 ms have passed since the last
// time it did (its first pass is before any data has arrived). Moving every frame's clock on by half a second lets that one
// refresh happen; nothing else on the page is timed from it.
const tickClock = async (page) => {
  for (const f of page.frames()) await f.evaluate(() => { const t = Date.now() + 500; Date.now = () => t; }).catch(() => {});
  await page.waitForTimeout(500);
};
{
  const p = await open('map.html', { w: 1000, h: 600, ls: MAP.RAID_MAP_LS });
  await p.waitForTimeout(800);
  await tickClock(p);
  await p.screenshot({ path: path.join(OUT, 'map-raid.png'), clip: { x: 0, y: 0, width: 1000, height: 600 } });
  await p.close();
  console.log('map-raid ok');
}

// Target Info with the observed debuffs, on its own.
STATE = F.targetDebuffs();
await shootWrap(await open('mobinfo.html', { w: 604 }), 'target-debuffs');

// Extended Target, Raid scope: the Air bosses and their two Servants.
EXT = F.extTarget();
// (The page's first poll goes out before it knows the port, so it takes the second one, 2 s on.)
{
  const p = await open('extarget.html', { w: 580 });
  await p.waitForTimeout(2200);
  await shootWrap(p, 'ext-target');
}

// Extended Target folded to its mini rows. The page's own mini rules are in the page; the shared ones (hide the header, thin bars)
// live in preload.js, which the stand-in does not run, so they are read from it here.
EXT = F.extTargetMini();
{
  const pre = fs.readFileSync(path.join(MIMIC, 'preload.js'), 'utf8');
  const css = new Function(pre.slice(pre.indexOf('const _WP_MINI_CSS ='), pre.indexOf('// `fold` is true')) + '; return _WP_MINI_CSS;')();
  const p = await open('extarget.html', { w: 520 });
  await p.waitForTimeout(2200);
  await p.addStyleTag({ content: css });
  await p.evaluate(() => { document.body.classList.add('wp-mini'); window.dispatchEvent(new Event('wp-mini-change')); });
  await p.waitForTimeout(500);
  await shootWrap(p, 'ext-target-mini');
}

// The Map with Target Info stacked under it, one column: the Map's target is the mob the card describes. Both read their own
// route of the stand-in, so the two iframes need nothing more than their sizes (measured the way the DPS pair is).
{
  const W = 720;
  const hA = 500;
  const p0 = await open('mobinfo.html', { w: W });
  const hB = Math.ceil(await p0.evaluate(() => document.getElementById('wrap').getBoundingClientRect().height) + 12);
  await p0.close();
  const p = await open('__compose?col=1&f=' + encodeURIComponent(JSON.stringify([['/map.html', W, hA], ['/mobinfo.html', W, hB]])), { w: W + 60, h: hA + hB + 80, ls: { ...MAP.RAID_MAP_LS, 'wp-map-scale': '1.05' } });
  await p.waitForTimeout(900);
  await tickClock(p);
  await p.screenshot({ path: path.join(OUT, 'map-target.png'), clip: { x: 0, y: 0, width: W + 44, height: hA + hB + 10 + 44 } });
  await p.close();
  console.log('map-target ok');
}

// The HUD, Box view.
ME = F.me();
await shootWrap(await open('me.html', { w: 330, ls: { wpMeStyle: 'a' } }), 'hud-box');

// The HUD, ring view: the same page pinned to the ring (wpMeStyle hud), a monk mid-fight. The page is 400 wide at the ring's own size.
ME = F.meRing();
{
  const p = await open('me.html', { w: 640, h: 640, ls: { wpMeStyle: 'hud' } });
  await p.waitForTimeout(600);
  await p.screenshot({ path: path.join(OUT, 'hud-ring.png'), clip: { x: 0, y: 0, width: 640, height: 640 } });
  await p.close();
  console.log('hud-ring ok');
}

// The ring for a level 65 bard kiting: dirge/FM counts in the mana slot, a total per mob, the dirge's small per-tick hits.
ME = F.meRingBard();
{
  const p = await open('me.html', { w: 640, h: 640, ls: { wpMeStyle: 'hud' } });
  await p.waitForTimeout(600);
  await p.screenshot({ path: path.join(OUT, 'hud-ring-bard.png'), clip: { x: 0, y: 0, width: 640, height: 640 } });
  await p.close();
  console.log('hud-ring-bard ok');
}

// Alerts and timers: three loot auctions, a recast and the server tick, with an enrage callout and its timing-vote row.
// The stand-in has no Mimic status, so the page's own fire() is handed the callout after the first poll.
STATE = F.timerRows();
{
  const p = await open('triggers.html', { w: 900, h: 540 });
  // "Timers start at the top" is the page's own switch (triggerTimersTopDown): auctions first, then the rest in the agent's order.
  await p.evaluate((f) => { document.body.classList.add('timers-topdown'); alertsEnabled = true; fire(f); }, F.ENRAGE_FIRE);
  await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(OUT, 'timer-alert.png'), clip: { x: 0, y: 0, width: 900, height: 540 } });
  await p.close();
  console.log('timer-alert ok');
}

// CH Chain.
STATE = F.chChain();
await shootWrap(await open('chchain.html', { w: 340 }), 'ch-chain');

// Live DPS (bars) beside the DPS table, a full raid a minute in.
STATE = F.dpsRaid(); STATE_THREAT = F.threatRaid();
{
  const hOf = async (file, w, sel) => {
    const p = await open(file, { w });
    const h = await p.evaluate((q) => document.querySelector(q).getBoundingClientRect().height, sel);
    await p.close();
    return Math.ceil(h + 12);
  };
  const ha = await hOf('threatmeter.html', 330, '#wrap');
  const hb = await hOf('overlay.html', 470, '.hud');
  const p = await open('__compose?f=' + encodeURIComponent(JSON.stringify([['/threatmeter.html', 330, ha], ['/overlay.html', 470, hb]])), { w: 900, h: Math.max(ha, hb) + 60 });
  await p.screenshot({ path: path.join(OUT, 'dps-raid.png'), clip: { x: 0, y: 0, width: 330 + 470 + 12 + 44, height: Math.max(ha, hb) + 44 } });
  await p.close();
  console.log('dps-raid ok');
}
STATE_THREAT = null;

// ─── Bard captures: Melody, and the Map with a bard kiting a train (fixtures.mjs `melody`, map-fixture.mjs `kiteMapState`) ───
STATE = F.melody();
await shootWrap(await open('melody.html', { w: 460 }), 'melody');

// The Map: the kite coach needs the bard's positions to arrive over time (one per poll), so the page runs for a while before
// the capture. The stand-in answers each poll with the bard a tenth of a second further round the circle.
MAPSTATE = MAP.kiteMapState();
{
  const p = await open('map.html', { w: 1200, h: 590, ls: MAP.KITE_MAP_LS });
  // The page's clock is frozen, so its chip refresh waits for tickClock below; the positions keep arriving meanwhile.
  await p.waitForTimeout(30000);
  await tickClock(p);
  await p.screenshot({ path: path.join(OUT, 'map-kite.png'), clip: { x: 0, y: 0, width: 1200, height: 590 } });
  await p.close();
  console.log('map-kite ok');
}

await browser.close();
srv.close();
