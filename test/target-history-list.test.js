// test/target-history-list.test.js — Target Info's history carries each target's spawn id and Rathe ring spot, a past
// card shows them, and a ☰ List view lists the ring one line per target.
//
// The guild lead, 2026-12-04, from a screenshot of Target Info paged back to a Rathe Councilman ("left alive · last seen
// 8m ago"): "target info review (previous targets) doesn't have the spawn id, or tags or the rathe council clock location
// when perusing. We should probably have a list view for targets as well."
//
// Real functions throughout: the agent's frame intake and route payload (a bare require touches no disk), the overlay's
// spawnIdHtml / ringChipHtml / listRowsHtml sliced from mobinfo.html, and its list/card state functions sliced and run
// over a fake document and localStorage. Names are invented. Text assertions strip comments first.
//
// Run: npx vitest run test/target-history-list.test.js

import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, stripJs, sliceBlock, evalBlock } from './_source-slice.js';

const require_ = createRequire(import.meta.url);
const agent = require_('../packages/wolfpack-logsync/index.js');
globalThis.WpTargetInfo = require_(path.join(ROOT, 'apps', 'mimic', 'targetInfoShared.js'));

const html = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'mobinfo.html'), 'utf8');
const js = stripJs(html);

// ── the overlay's own functions ────────────────────────────────────────────────────────────────────────────────────
const escFn = sliceBlock(html, '  function esc(s){', '\n');
const chips = sliceBlock(html, '  function spawnIdHtml(mi){', '\n  }\n') + sliceBlock(html, '  function ringChipHtml(mi){', '\n  }\n');
const listFn = sliceBlock(html, '  function listRowsHtml(', '\n  }\n');
const H = evalBlock(escFn + chips + listFn, ['spawnIdHtml', 'ringChipHtml', 'listRowsHtml']);

// The state functions, with a fake document + localStorage + the collaborators that live elsewhere on the page.
const stateStart = html.indexOf("  var _pg = { key: null");
const stateEnd = html.indexOf("  var pagerEl = document.getElementById('pager');");
if (stateStart < 0 || stateEnd < stateStart) throw new Error('state block not found');
const stateSrc = html.slice(stateStart, stateEnd);
function page({ store = {}, mini = false, piece = false } = {}) {
  const calls = [];
  const pre = `
    var PG_LABEL = { all: 'All', killed: 'Killed', alive: 'Left alive' };
    var _wpQs = { get: function(k){ return k === 'wpsect' && ${piece} ? 'x' : null; } };
    var document = { body: { classList: { add: function(){}, contains: function(c){ return c === 'wp-mini' && ${mini}; } } } };
    var window = { localStorage: { getItem: function(k){ return k in store ? store[k] : null; }, setItem: function(k, v){ store[k] = String(v); } } };
    var _lastMi = { target_name: 'live' };
    function _pgPaint(){ calls.push('paint'); }
    function _renderBody(mi){ calls.push('render:' + (mi && mi.target_name)); }
    function _pgLive(){ calls.push('live'); }
    function _pgPin(k){ calls.push('pin:' + k); }
  `;
  const body = new Function('store', 'calls', pre + stateSrc + '\nreturn { _pg: _pg, _pgListOn: _pgListOn, _pgSetView: _pgSetView, _pgOpenRow: _pgOpenRow };')(store, calls);
  return { ...body, store, calls };
}

// ── the agent ──────────────────────────────────────────────────────────────────────────────────────────────────────
const T0 = 1_790_000_000_000;
const COUNCIL = 'A Rathe Councilman', ZONE = 222;   // Plane of Earth B (poearthb)
// A target frame as Zeal sends it. target_loc is Zeal's {x, y}; the agent swaps it into the server frame (server x = Zeal y).
const home6 = { x: 340, y: 2051, z: 0 };     // server (2051, 340): the 6 o'clock point, mezzable
const home12 = { x: 475, y: 2051, z: 0 };    // server (2051, 475): the 12 o'clock point, not mezzable
const off = { x: 408, y: 2051, z: 0 };       // the ring's middle: on no point, never a guess
const frame = (over = {}) => ({ zone: ZONE, target_name: COUNCIL, target_id: 41, target_hp_pct: 100, target_type: 1, target_level: 59, target_loc: home6, ...over });
const feed = (frames, t = T0, step = 1000) => {
  let prev = {};
  frames.forEach((f, i) => { agent._tgtHistNoteFromState('Aldenmar', prev, f, t + i * step); prev = f; });
};
const entries = () => agent._tgtHistForTest();

beforeEach(() => agent._tgtHistResetForTest());

describe('the agent keeps the spawn id and the ring spot of every remembered target', () => {
  it('a councilman standing on a home point: its id, its clock and its mez answer', () => {
    feed([frame(), frame({ target_hp_pct: 70 })]);
    const e = entries()[0];
    expect(e.id).toBe(41);
    expect(e.ring).toMatchObject({ clock: 6, mez: true, src: 'home' });
    const p = agent._targetHistoryPayload('');
    expect(p.targets[0]).toMatchObject({ target_id: 41, name: COUNCIL, lvl: 59, ring: { clock: 6, mez: true, src: 'home' } });
    expect(p.targets[0].ch).toBeUndefined();   // the character stays local
  });

  it('a mob that is not in a ring: target_id and null ring; no id (0): target_id null', () => {
    feed([frame({ target_name: 'a gnoll warlord', zone: 54, target_id: 101, target_loc: home6 })]);
    feed([frame({ target_name: 'a cave bat', zone: 54, target_id: 0, target_loc: null })], T0 + 5000);
    const t = agent._targetHistoryPayload('').targets;
    const gnoll = t.find(x => x.name === 'a gnoll warlord'), bat = t.find(x => x.name === 'a cave bat');
    expect(gnoll).toMatchObject({ target_id: 101, ring: null });
    expect(bat).toMatchObject({ target_id: null, ring: null });
  });

  it('the past card (mi) carries the same field names as a live card, and never a mez countdown', () => {
    feed([frame({ target_id: 44, target_loc: home12 })]);
    const e = entries()[0];
    const mi = agent._targetHistoryPayload('', e.key).mi;
    expect(mi.target_id).toBe(44);
    expect(mi.target_ring).toMatchObject({ clock: 12, mez: false, src: 'home' });
    expect(mi.target_ring.mez_run).toBeUndefined();
    expect(mi.past).toBeTruthy();
  });

  it('seen off its point after being seen at home, it keeps the home answer (src id); a position guess never replaces it', () => {
    feed([frame({ target_id: 52 }), frame({ target_id: 52, target_loc: { x: 330, y: 2080, z: 0 } })]);
    expect(entries()[0].ring).toMatchObject({ clock: 6, mez: true });
    expect(entries()[0].ring.src).toMatch(/home|id/);
  });

  it('only a position guess is stored as one (src pos, mez unknown), and a better reading later replaces it', () => {
    feed([frame({ target_id: 37, target_loc: { x: 300, y: 2200, z: 0 } })]);
    expect(entries()[0].ring.src).toBe('pos');
    expect(entries()[0].ring.mez).toBe(null);
    feed([frame({ target_id: 37, target_loc: home6 })], T0 + 5000);
    expect(entries()[0].ring).toMatchObject({ clock: 6, mez: true, src: 'home' });
  });

  it('a ring change moves the revision, so the overlay re-reads the list', () => {
    feed([frame({ target_id: 61, target_loc: off })]);
    const before = agent._targetHistoryPayload('').rev;
    feed([frame({ target_id: 61, target_loc: home6 })], T0 + 2000);
    expect(agent._targetHistoryPayload('').rev).not.toBe(before);
  });
});

// ── the overlay: a past card ───────────────────────────────────────────────────────────────────────────────────────
describe('a past card shows the #id and the clock chip, and no mez countdown', () => {
  it('the agent\'s past mi, run through the real chip functions', () => {
    feed([frame({ target_id: 41 })]);
    const mi = agent._targetHistoryPayload('', entries()[0].key).mi;
    expect(H.spawnIdHtml(mi)).toContain('>#41</span>');
    const chip = H.ringChipHtml(mi);
    expect(chip).toContain('6 o\'clock · MEZ OK');
    expect(chip).not.toContain('mezt');
  });

  it('the name line draws the countdown chip only for a live card', () => {
    expect(js).toMatch(/ringChipHtml\(mi\)\+\(mi\.past \? '' : ringMezHtml\(mi\.target_ring\)\)/);
  });

  it('a position-only chip on a past card says where it STOOD', () => {
    const t = H.ringChipHtml({ target_ring: { clock: 3, mez: null, src: 'pos', tip: '' }, past: { key: 'k' } });
    expect(t).toContain('Where it stood when last seen');
    expect(H.ringChipHtml({ target_ring: { clock: 3, mez: null, src: 'pos', tip: '' } })).toContain('Where it stands now');
  });
});

// ── the overlay: the list ──────────────────────────────────────────────────────────────────────────────────────────
const MIN = 60_000, NOW = T0 + 60 * MIN;
const ring = () => [
  { key: 'live', name: 'a gnoll warlord', target_id: 52, lvl: 14, lastMs: NOW, minHp: 100, killedMs: null, ring: null },
  { key: 'c6', name: COUNCIL, target_id: 41, lvl: 59, lastMs: NOW - 8 * MIN, minHp: 100, killedMs: null, ring: { clock: 6, mez: true, src: 'home', tip: 'tip' } },
  { key: 'c12', name: COUNCIL, target_id: 44, lvl: 59, lastMs: NOW - 9 * MIN, minHp: 0, killedMs: NOW - 3 * MIN, ring: { clock: 12, mez: false, src: 'home', tip: 'tip' } },
  { key: 'bat', name: 'a vampire bat with a very long name that must end in an ellipsis', target_id: null, lastMs: NOW - 30 * MIN, minHp: 54, killedMs: null, ring: null },
];

describe('the list: one row per target, newest first, with the chips', () => {
  it('rows follow the agent\'s order and carry name, #id, clock chip, level, state and lowest HP', () => {
    const out = H.listRowsHtml(ring(), 'all', 'live', null, NOW);
    const keys = [...out.matchAll(/data-rk="([^"]+)"/g)].map(m => m[1]);
    expect(keys).toEqual(['live', 'c6', 'c12', 'bat']);
    const rows = out.split('<button').slice(1);
    expect(rows[0]).toContain('now');
    expect(rows[1]).toContain('>#41</span>');
    expect(rows[1]).toContain('6 o\'clock · MEZ OK');
    expect(rows[1]).toContain('L59');
    expect(rows[1]).toContain('alive · 8m ago');
    expect(rows[1]).toContain('&#8595;100%');
    expect(rows[2]).toContain('12 o\'clock · NO MEZ');
    expect(rows[2]).toContain('killed · 3m ago');
    expect(rows[3]).not.toContain('class="sid"');   // no id: no chip
    expect(rows[3]).not.toContain('class="ring');
    expect(rows[3]).toContain('&#8595;54%');
  });

  it('no countdown chip in any row, and a plain mob has no ring chip', () => {
    const out = H.listRowsHtml(ring(), 'all', null, null, NOW);
    expect(out).not.toContain('mezt');
  });

  it('works with the All / Killed / Left alive filter', () => {
    const killed = [...H.listRowsHtml(ring(), 'killed', null, null, NOW).matchAll(/data-rk="([^"]+)"/g)].map(m => m[1]);
    const alive = [...H.listRowsHtml(ring(), 'alive', null, null, NOW).matchAll(/data-rk="([^"]+)"/g)].map(m => m[1]);
    expect(killed).toEqual(['c12']);
    expect(alive).toEqual(['live', 'c6', 'bat']);
  });

  it('the open card\'s row is marked, and an empty list says why', () => {
    expect(H.listRowsHtml(ring(), 'all', 'live', 'c6', NOW)).toMatch(/tlrow a on" data-rk="c6"/);
    expect(H.listRowsHtml([], 'all', null, null, NOW)).toContain('no targets yet');
  });

  it('a name is escaped, and the row styles keep one line, an ellipsis and 11px or more', () => {
    const evil = [{ key: 'x', name: '<b>a</b>', lastMs: NOW, killedMs: null, minHp: 50 }];
    expect(H.listRowsHtml(evil, 'all', null, null, NOW)).not.toContain('<b>a</b>');
    const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    expect(css).toMatch(/\.tlrow\{[^}]*white-space:nowrap/);
    expect(css).toMatch(/\.tlrow \.tn\{[^}]*min-width:0[^}]*text-overflow:ellipsis/);
    for (const m of css.matchAll(/\.tl(?:row|list)[^{]*\{[^}]*font-size:(\d+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(11);
  });
});

describe('list mode: the toggle, a row click, and remembering the choice', () => {
  it('a row opens that target\'s card and leaves list mode; the live row goes back to live', () => {
    const p = page({ store: { wpTargetPgView: 'list' } });
    p._pg.liveKey = 'live';
    expect(p._pgListOn()).toBe(true);
    p._pgOpenRow('c6');
    expect(p.calls).toContain('pin:c6');
    expect(p._pg.view).toBe('card');
    expect(p._pgListOn()).toBe(false);
    expect(p.store.wpTargetPgView).toBe('card');
    const q = page({ store: { wpTargetPgView: 'list' } });
    q._pg.liveKey = 'live';
    q._pgOpenRow('live');
    expect(q.calls).toContain('live');
    expect(q.calls.some(c => c.startsWith('pin:'))).toBe(false);
    expect(q._pg.view).toBe('card');
  });

  it('the choice is kept per machine: toggled, then read back by a fresh page', () => {
    const store = {};
    const a = page({ store });
    expect(a._pg.view).toBe('card');
    a._pgSetView('list');
    expect(store.wpTargetPgView).toBe('list');
    const b = page({ store });
    expect(b._pg.view).toBe('list');
    expect(b._pgListOn()).toBe(true);
    b._pgSetView('card');
    expect(page({ store })._pg.view).toBe('card');
  });

  it('a toggle repaints the pager and the body', () => {
    const p = page();
    p._pgSetView('list');
    expect(p.calls).toEqual(['paint', 'render:live']);
  });

  it('mini mode and a cut piece never show the list, whatever was saved', () => {
    expect(page({ store: { wpTargetPgView: 'list' }, mini: true })._pgListOn()).toBe(false);
    expect(page({ store: { wpTargetPgView: 'list' }, piece: true })._pgListOn()).toBe(false);
  });

  it('a storage that throws still works', () => {
    const src = stateSrc;
    const boom = new Function('calls', `
      var PG_LABEL = { all: 'All' }; var _wpQs = { get: function(){ return null; } };
      var document = { body: { classList: { add: function(){}, contains: function(){ return false; } } } };
      var window = { get localStorage(){ throw new Error('blocked'); } };
      var _lastMi = null; function _pgPaint(){} function _renderBody(){} function _pgLive(){} function _pgPin(){}
      ${src}
      _pgSetView('list');
      return _pg.view;`)([]);
    expect(boom).toBe('list');
  });

  it('wiring: the button is in the pager (hidden in mini), a row click calls _pgOpenRow, the body draws the list', () => {
    expect(html).toMatch(/<div id="pager" class="pager wp-mini-hide">[\s\S]*<button id="pgView" class="tab" type="button"/);
    expect(js).toMatch(/pgViewBtn\.addEventListener\('click'/);
    expect(js).toMatch(/t\.closest\('\.tlrow'\)[\s\S]{0,80}_pgOpenRow\(tr\.getAttribute\('data-rk'\)\)/);
    expect(js).toMatch(/if \(_pgListOn\(\)\) \{ _renderList\(\); return; \}/);
    expect(js).toMatch(/\[pgPrevBtn, pgNextBtn, pgFilterBtn, pgViewBtn, pgLiveBtn, tabRecentBtn\]\.forEach/);
  });

  it('rows are <button>s, which the preload arms for the locked-overlay hover handshake', () => {
    expect(H.listRowsHtml(ring(), 'all', null, null, NOW)).toMatch(/<button type="button" class="tlrow /);
  });
});
