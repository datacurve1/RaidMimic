// test/dashboard-first-page.test.js — the agent dashboard's first page: "Your last 30 days" recap (A), the month
// reveal (B) and the raid-night timeline (C), fed by GET /api/local/recap and /api/local/nights.
//
// The render functions are RUN against fixture JSON (sliced out of the shipped dashboard.html, not copied), so a
// rename or a deleted function fails loud. Names in the fixtures are invented (Halric); bosses are real mechanics.
// Text assertions run on comment-stripped source only (stripJs).
//
// Run: npx vitest run test/dashboard-first-page.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sliceBlock, stripJs } from './_source-slice.js';

const raw = fs.readFileSync(path.join(ROOT, 'packages', 'wolfpack-logsync', 'dashboard.html'), 'utf8');
const BLOCK = sliceBlock(raw, '// ── 🐺 First page:', '// ── /First page ──');

const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NAMES = ['_wpFp', 'wpFpRecapHtml', 'wpFpNightsHtml', 'wpFpRevealHtml', 'wpFpRevealDue', 'wpFpSteps', 'wpFpApply', 'wpFpStart', 'wpFpNotNow',
  'wpFpSkipped', 'wpFpSeen', 'wpFpRevealClose', 'wpFpPoll', 'wpFpRepaint'];

function load({ storage = {}, throwStorage = false, fetchImpl, els = {} } = {}) {
  const localStorage = {
    getItem: (k) => { if (throwStorage) throw new Error('blocked'); return k in storage ? storage[k] : null; },
    setItem: (k, v) => { if (throwStorage) throw new Error('blocked'); storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  };
  const document = {
    getElementById: (id) => els[id] || (id === 'dash' ? { classList: { contains: () => true } } : null),
    querySelector: () => null,
    addEventListener: () => {},
    createElement: () => ({ setAttribute() {}, parentNode: null }),
    body: { appendChild: () => {} },
  };
  const morphInto = (el, html) => { if (!el) return false; if (el._wpLastHtml === html) return false; el._wpLastHtml = html; el.innerHTML = html; return true; };
  const fn = new Function('esc', 'document', 'localStorage', 'fetch', 'morphInto', 'wpOpenLocalSite', 'wpRebuildOpen',
    BLOCK + '\nreturn { ' + NAMES.join(', ') + ' };');
  return { api: fn(esc, document, localStorage, fetchImpl || (() => Promise.reject(new Error('no fetch'))), morphInto, () => {}, () => {}), storage };
}

// Local-time ms, so the date labels do not depend on the machine's zone.
const at = (m, d, h = 21, min = 0) => new Date(2025, m - 1, d, h, min).getTime();
const done = { running: false, pct: 100, readingDate: null, found: { kills: 9, nights: 9, loot: 5, deaths: 7 } };
const RECAP = {
  from: at(11, 3, 0), to: at(12, 3, 0), days: 30, character: 'Halric', hasHistory: true, coverageFrom: at(8, 1, 0),
  kills: 9, bosses: 5, zones: 5, nights: 9, nightsWithKill: 8,
  best: { dps: 262, boss: 'Coirnav the Avatar of Water', at: at(11, 15) },
  loot: { count: 5, fromBosses: 5, items: ['Globe of Pure Air', 'Cloak of Flickering Flame', 'Earring of Embedded Coral', 'A', 'B'] },
  deaths: { count: 7, most: { boss: 'Rallos Zek', count: 3 } },
  highlights: [
    { kind: 'best', boss: 'Coirnav the Avatar of Water', dps: 262, at: at(11, 15), record: true },
    { kind: 'first_kill', boss: 'Agnarr the Storm Lord', zone: 'Bastion of Thunder', at: at(11, 19), wipesBefore: 1 },
    { kind: 'flag', flag: 'bastion_of_thunder', at: at(11, 19) },
  ],
  rebuild: done,
};
const night = (date, dow, bosses, extra = {}) => ({ date, dow, start: at(+date.slice(5, 7), +date.slice(8), 20, 30), end: at(+date.slice(5, 7), +date.slice(8), 23, 30),
  zones: [], bosses, topDps: 200, loot: [], deaths: 0, ...extra });
const NIGHTS = {
  nights: [
    night('2025-11-29', 'Sat', [{ name: 'Coirnav the Avatar of Water', zone: 'Plane of Water', killed: true, wipes: 0, dps: 239 }], { topDps: 239 }),
    night('2025-11-22', 'Sat', [{ name: 'Rallos Zek', zone: 'Plane of Tactics', killed: false, wipes: 2, dps: 158 }], { topDps: 158, deaths: 3 }),
    night('2025-11-18', 'Tue', [{ name: 'Xegony the Queen of Air', zone: 'Plane of Air', killed: true, wipes: 0, dps: 251 }], { loot: ['Stormriders Gauntlets', 'X', 'Y'] }),
    night('2025-11-15', 'Sat', [{ name: 'Coirnav the Avatar of Water', zone: 'Plane of Water', killed: true, wipes: 0, dps: 262, firstKill: true, best: true }]),
  ],
  reading: { running: false, date: null },
};

describe('recap card (A)', () => {
  const { api } = load();
  const html = api.wpFpRecapHtml(RECAP, {});

  it('shows the five numbers and what sits under them', () => {
    expect(html).toContain('Your last 30 days');
    expect(html).toMatch(/wp-fp-n"[^>]*>9</);        // kills
    expect(html).toContain('>262<');                  // best DPS
    expect(html).toContain('Coirnav, Nov 15');
    expect(html).toContain('5 bosses');
    expect(html).toContain('8 with a kill');
    expect(html).toContain('3 on Rallos Zek');
    expect(html).toContain('Replay my month');
  });
  it('lists highlights with tags and links into the existing pages', () => {
    expect(html).toContain('NEW BEST');
    expect(html).toContain('FIRST KILL');
    expect(html).toContain('NEW FLAG');
    expect(html).toContain('after 1 wipe');
    expect(html).toContain("wpFpGo('myparses')");
    expect(html).toContain("wpFpGo('parses')");
    expect(html).toContain("wpFpGo('flags')");
  });
  it('says NEW BEST only for a record, titles a raw flag key, and never invents a name', () => {
    expect(html).toContain('NEW BEST');
    expect(html).toContain('Bastion of Thunder, Nov 19');
    expect(html).not.toContain('bastion_of_thunder');
    const soft = api.wpFpRecapHtml({ ...RECAP, highlights: [{ kind: 'best', boss: 'Coirnav the Avatar of Water', dps: 262, at: at(11, 15) }] }, {});
    expect(soft).toContain('BEST THIS MONTH');
    expect(soft).not.toContain('NEW BEST');
    const nameless = api.wpFpRecapHtml({ ...RECAP, character: null }, {});
    expect(nameless).toContain('Your last 30 days');
    expect(api.wpFpRevealHtml({ ...RECAP, character: null }, NIGHTS, 0)).toContain('You had a month.');
  });
  it('shows a dash for an unknown top DPS', () => {
    const out = api.wpFpNightsHtml({ nights: [night('2025-11-29', 'Sat', [{ name: 'Rallos Zek', killed: false, wipes: 1, dps: null }], { topDps: 0 })] }, {});
    expect(out).toMatch(/wp-fp-num"><span class="dim">—<\/span>/);
  });
  it('is byte-identical across two renders of the same data (a poll that changes nothing rewrites nothing)', () => {
    const again = api.wpFpRecapHtml(JSON.parse(JSON.stringify(RECAP)), {});
    expect(again).toBe(html);
    const a = api.wpFpNightsHtml(NIGHTS, {}), b = api.wpFpNightsHtml(JSON.parse(JSON.stringify(NIGHTS)), {});
    expect(b).toBe(a);
  });
  it('tolerates missing fields without throwing', () => {
    expect(() => api.wpFpRecapHtml({ hasHistory: true }, {})).not.toThrow();
    expect(api.wpFpRecapHtml({ hasHistory: true }, {})).toContain('—');
    expect(api.wpFpRecapHtml(null, {})).toBe('');
    expect(api.wpFpNightsHtml(null, {})).toBe('');
    expect(api.wpFpNightsHtml({}, {})).toBe('');
  });
});

describe('empty state', () => {
  it('shows the three buttons when there is no history', () => {
    const { api } = load();
    const html = api.wpFpRecapHtml({ hasHistory: false, rebuild: { running: false } }, {});
    expect(html).toContain('Build my history from my logs');
    expect(html).toContain('Last 30 days');
    expect(html).toContain('Everything');
    expect(html).toContain('Not now');
    expect(html).toContain('wpFpStart(30)');
    expect(html).toContain('wpFpStart(0)');
    expect(html).toContain('wpFpNotNow()');
  });
  it('Not now is remembered and collapses the card to one line, even when storage throws', () => {
    for (const throwStorage of [false, true]) {
      const { api, storage } = load({ throwStorage });
      api._wpFp.recap = { hasHistory: false }; api._wpFp.state = 'ok';
      expect(api.wpFpSkipped()).toBe(false);
      api.wpFpNotNow();
      expect(api.wpFpSkipped()).toBe(true);
      if (!throwStorage) expect(storage['wp:fpSkip']).toBe('1');
      const html = api.wpFpRecapHtml({ hasHistory: false }, { skip: api.wpFpSkipped() });
      expect(html).not.toContain('wpFpStart(30)');
      expect(html).toContain('Build my history');
    }
  });
  it('Last 30 days starts the existing rebuild with a From date; Everything sends none', async () => {
    const calls = [];
    const fetchImpl = (url, opt) => { calls.push({ url, body: opt && opt.body ? JSON.parse(opt.body) : null }); return Promise.resolve({ ok: true, status: 404, json: () => Promise.resolve({}) }); };
    const { api } = load({ fetchImpl });
    await api.wpFpStart(30);
    const start = calls.find((c) => c.url === '/api/local/backfill/start');
    expect(start.body.since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const days = (Date.now() - new Date(start.body.since + 'T00:00:00').getTime()) / 864e5;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(31.1);
    calls.length = 0;
    await api.wpFpStart(0);
    expect(calls.find((c) => c.url === '/api/local/backfill/start').body.since).toBeUndefined();
  });
});

describe('reading state', () => {
  const { api } = load();
  const reading = { ...RECAP, hasHistory: false, rebuild: { running: true, pct: 52, readingDate: '2025-11-18', found: { kills: 5, nights: 5, loot: 4, deaths: 3 } } };
  const html = api.wpFpRecapHtml(reading, {});
  it('shows the date being read, a progress bar and the live counters', () => {
    expect(html).toContain('Reading Nov 18');
    expect(html).toContain('wp-fp-bar');
    expect(html).toContain('>Fights<');               // stored fights, not confirmed kills, until the read ends
    expect(html).not.toContain('Boss kills');
    expect(html).toContain('width:52%');
    expect(html).toMatch(/wp-fp-n"[^>]*>5</);
    expect(html).toContain('>3<');
    expect(html).toContain('wpFpStop()');
    expect(html).not.toContain('wpFpStart(30)');
  });
  it('polls every 3 s only while running, and a 404 shows nothing new', async () => {
    let n = 0;
    const fetchImpl = () => { n++; return Promise.resolve({ status: 404, ok: false, json: () => Promise.resolve(null) }); };
    const els = { wpFirstPage: {} };
    const { api: a2 } = load({ fetchImpl, els });
    await a2.wpFpPoll(true);
    expect(a2._wpFp.state).toBe('none');
    expect(els.wpFirstPage.innerHTML).toBe('');
    const before = n;
    await a2.wpFpPoll(false);          // inside the 30 s idle window: no request
    expect(n).toBe(before);
    a2._wpFp.recap = reading; a2._wpFp.at = Date.now() - 3500;
    await a2.wpFpPoll(false);          // running: due after 3 s
    expect(n).toBeGreaterThan(before);
  });
});

describe('raid-night timeline (C)', () => {
  const { api } = load();
  const html = api.wpFpNightsHtml(NIGHTS, { days: 30 });
  it('lists nights newest first with a time range', () => {
    const order = ['Nov 29', 'Nov 22', 'Nov 18', 'Nov 15'].map((d) => html.indexOf(d));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('8:30–11:30 PM');
  });
  it('marks a wipe with the count, a kill with a tick, and tags first kills and bests', () => {
    expect(html).toContain('wipe 2×');
    expect(html).toContain('Rallos Zek');
    expect(html).toMatch(/wp-fp-bad">✗<\/span> Rallos Zek/);
    expect(html).toMatch(/wp-fp-ok">✓<\/span> Xegony the Queen of Air/);
    expect(html).toContain('FIRST KILL');
    expect(html).toContain('BEST');
    expect(html).toContain('Stormriders Gauntlets, X');
    expect(html).toContain('+1');
  });
  it('renders not-yet-read nights as faded skeleton rows while reading', () => {
    const d = { nights: NIGHTS.nights.slice(0, 2), reading: { running: true, date: '2025-11-20' } };
    const out = api.wpFpNightsHtml(d, { days: 30 });
    expect(out).toContain('wp-fp-sk');
    expect(out).toContain('Thu Nov 20');
    expect(api.wpFpNightsHtml(NIGHTS, {})).not.toContain('wp-fp-sk');
  });
  it('caps at 12 rows with a show-all toggle', () => {
    const many = { nights: Array.from({ length: 20 }, (_, i) => night('2025-11-' + String(i + 1).padStart(2, '0'), 'Sun', [])), reading: { running: false } };
    const capped = api.wpFpNightsHtml(many, {});
    expect((capped.match(/class="wp-fp-night"/g) || []).length).toBe(12);
    expect(capped).toContain('Show all 20 nights');
    const all = api.wpFpNightsHtml(many, { showAll: true });
    expect((all.match(/class="wp-fp-night"/g) || []).length).toBe(20);
    expect(all).toContain('Show fewer');
  });
});

describe('month reveal (B)', () => {
  it('is due only with history, a kill and no seen flag', () => {
    const { api } = load();
    expect(api.wpFpRevealDue(RECAP, false)).toBe(true);
    expect(api.wpFpRevealDue(RECAP, true)).toBe(false);
    expect(api.wpFpRevealDue({ ...RECAP, kills: 0 }, false)).toBe(false);
    expect(api.wpFpRevealDue({ ...RECAP, hasHistory: false }, false)).toBe(false);
  });
  it('opens after a read completes, once; closing sets the seen flag', () => {
    const { api, storage } = load();
    api.wpFpApply({ ...RECAP, rebuild: { running: true, pct: 40, found: {} } }, NIGHTS);
    expect(api._wpFp.revealOpen).toBe(false);
    api.wpFpApply(RECAP, NIGHTS);                       // running, then done
    expect(api._wpFp.revealOpen).toBe(true);
    api.wpFpRevealClose(false);
    expect(api._wpFp.revealOpen).toBe(false);
    expect(storage['wp:fpRevealSeen']).toBe('1');
    api.wpFpApply({ ...RECAP, rebuild: { running: true, found: {} } }, NIGHTS);
    api.wpFpApply(RECAP, NIGHTS);
    expect(api._wpFp.revealOpen).toBe(false);           // seen: never again by itself
  });
  it('does not open on a plain page load of an already-built history', () => {
    const { api } = load();
    api.wpFpApply(RECAP, NIGHTS);
    expect(api._wpFp.revealOpen).toBe(false);
  });
  it('survives storage that throws', () => {
    const { api } = load({ throwStorage: true });
    expect(api.wpFpSeen()).toBe(false);
    api.wpFpRevealClose(false);
    expect(api.wpFpSeen()).toBe(true);
  });
  it('has step dots, Skip, and ends on the summary with "Go to my dashboard"', () => {
    const { api } = load();
    expect(api.wpFpSteps(RECAP)).toEqual(['head', 'best', 'first', 'sum']);
    const first = api.wpFpRevealHtml(RECAP, NIGHTS, 0);
    expect(first).toContain('Halric, you had a month.');
    expect(first).toContain('Skip');
    expect(first).toContain('>Next<');
    expect((first.match(/<i( class="on")?><\/i>/g) || []).length).toBe(4);
    const best = api.wpFpRevealHtml(RECAP, NIGHTS, 1);
    expect(best).toContain('262');
    expect(best).toContain('on Coirnav the Avatar of Water');
    expect(best).toContain('wp-fp-bars');
    const last = api.wpFpRevealHtml(RECAP, NIGHTS, 3);
    expect(last).toContain('Go to my dashboard');
    expect(last).toContain('FIRST KILL Agnarr');
    expect(last).toContain('Globe of Pure Air');
  });
  it('drops steps the data cannot support', () => {
    const { api } = load();
    expect(api.wpFpSteps({ ...RECAP, best: null, highlights: [] })).toEqual(['head', 'sum']);
  });
});

describe('wiring', () => {
  const code = stripJs(raw);
  it('has its own placeholder, section filler and no new network routes', () => {
    expect(code).toContain("h += '<div id=\"wpFirstPage\"></div>';");
    expect(code).toContain("['firstpage', renderFirstPage]");
    const block = stripJs(BLOCK);
    const urls = [...block.matchAll(/'(\/api\/[^'?]+)/g)].map((m) => m[1]).sort();
    expect([...new Set(urls)]).toEqual(['/api/local/backfill/start', '/api/local/backfill/stop', '/api/local/nights', '/api/local/recap']);
  });
});
