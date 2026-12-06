// test/local-recap.test.js — the dashboard's first page: GET /api/local/recap and /api/local/nights.
//
// The pure helpers (_recapFrom, _nightsFrom) are eval'd out of the agent's source and fed plain record arrays, so no
// files are needed; a second group runs the real route against a temp local store. Names are invented; the bosses
// are real Planes of Power mobs. Times are built with LOCAL constructors, because the page speaks the player's local
// dates. The rule under test that matters most: a "first kill" or a record is claimed only when the stores reach at
// least 60 days before it. Run: npx vitest run test/local-recap.test.js

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readSource, sliceBlock, stripJs, evalBlock, AGENT_INDEX } from './_source-slice.js';

const require = createRequire(import.meta.url);
const agent = require('../packages/wolfpack-logsync/index.js');
const src = readSource(AGENT_INDEX);
const { _recapFrom, _nightsFrom } = evalBlock(sliceBlock(src, '// ── Recap: the dashboard\'s first page', '// ── end recap helpers ──'), ['_recapFrom', '_nightsFrom']);

const L = (y, mo, d, h = 20, mi = 30) => new Date(y, mo - 1, d, h, mi, 0).getTime();   // local time
const NOW = L(2026, 12, 2, 12, 0);                                                      // Wed Dec 2 2026, noon
const MIN = 60_000;
const COIRNAV = 'Coirnav the Avatar of Water', XEGONY = 'Xegony the Queen of Air', AGNARR = 'Agnarr the Storm Lord', RALLOS = 'Rallos Zek';

function fight(boss, zone, start, o = {}) {
  const character = o.character || 'Halric';
  const dps = o.dps == null ? 150 : o.dps;
  return {
    v: 1, id: character.toLowerCase() + '|' + start + '|' + boss.toLowerCase(), character, boss, zone, start, end: start + 5 * MIN, durationS: 300,
    killed: o.killed !== false, catalogBoss: true, named: true,
    players: [{ name: character, dmg: dps * 300, hits: 100, dps }, { name: 'Aldenmar', dmg: 40000, hits: 90, dps: 133 }],
    deaths: [],
  };
}
function session(start, end, zones, character = 'Halric') {
  return { v: 1, id: character + start, character, start, end, open: false, zones: zones.map(z => ({ zone: z, from: start, to: end })) };
}
const own = (at, character = 'Halric') => ({ v: 1, name: character, killer: 'a mob', at, zone: 'Plane of Water', character, own: true });
const drop = (at, item, o = {}) => ({ v: 1, who: o.who || 'Halric', item, at, zone: 'Plane of Water', character: 'Halric', self: o.self !== false });

// The history: a September kill of Coirnav (91 days of cover), then November's raid nights.
function history() {
  const sep = L(2026, 9, 2, 21, 0);
  const sun = L(2026, 11, 29, 20, 30), wed = L(2026, 11, 25, 20, 30), thu = L(2026, 11, 26, 21, 0), tue = L(2026, 11, 24, 21, 0);
  return {
    fights: [
      fight(COIRNAV, 'Plane of Water', sep, { dps: 200 }),
      fight(COIRNAV, 'Plane of Water', sun + 10 * MIN, { dps: 262 }),
      fight(XEGONY, 'Plane of Air', sun + 60 * MIN, { dps: 120, killed: false }),
      fight(XEGONY, 'Plane of Air', sun + 100 * MIN, { dps: 180 }),
      fight(RALLOS, 'Plane of Tactics', wed + 10 * MIN, { dps: 150, killed: false }),
      fight(AGNARR, 'Bastion of Thunder', thu, { dps: 210 }),
      fight(XEGONY, 'Plane of Air', tue, { dps: 90, killed: false }),         // a Tuesday: not a raid night
      fight(COIRNAV, 'Plane of Water', sun + 20 * MIN, { dps: 999, character: 'Brackwyn' }),   // kept out of stats below
    ],
    sessions: [session(sun, sun + 150 * MIN, ['Plane of Water', 'Plane of Air']), session(wed, wed + 90 * MIN, ['Plane of Tactics'])],
    deaths: [own(wed + 11 * MIN), own(wed + 12 * MIN), own(wed + 13 * MIN), own(sun + 12 * MIN), { v: 1, name: 'Corvale', at: sun + 12 * MIN, character: 'Halric', own: false }],
    loot: [drop(sun + 15 * MIN, 'Globe of Pure Air'), drop(sun + 105 * MIN, 'Earring of Embedded Coral'), drop(sun + 16 * MIN, 'Cloth Cap', { self: false, who: 'Corvale' })],
    visits: [{ v: 1, character: 'Halric', zone: 'Plane of Water', from: sun, to: sun + 60 * MIN }],
    flags: [{ character: 'Halric', flag_key: 'bastion_of_thunder', earned_at: new Date(thu + 30 * MIN).toISOString(), source: 'popflags' }],
    myFights: [],
  };
}
const OPTS = { now: NOW, days: 30, excluded: (c) => String(c).toLowerCase() === 'brackwyn' };

describe('_recapFrom: empty and basic counts', () => {
  it('empty stores say there is no history', () => {
    const r = _recapFrom({}, { now: NOW, days: 30 });
    expect(r).toMatchObject({ hasHistory: false, coverageFrom: null, kills: 0, bosses: 0, zones: 0, nights: 0, nightsWithKill: 0, best: null, highlights: [], character: null });
    expect(r.loot).toEqual({ count: 0, fromBosses: 0, items: [] });
    expect(r.deaths).toEqual({ count: 0, most: null });
  });

  it('counts kills, bosses, zones, best DPS, loot and deaths in the window', () => {
    const r = _recapFrom(history(), OPTS);
    expect(r.hasHistory).toBe(true);
    expect(r.character).toBe('Halric');
    expect(r.kills).toBe(3);                        // Coirnav, Xegony, Agnarr (September's is outside 30 days)
    expect(r.bosses).toBe(3);
    expect(r.zones).toBe(4);                        // Water, Air, Tactics, Bastion of Thunder
    expect(r.best).toMatchObject({ dps: 262, boss: COIRNAV });
    expect(r.loot.count).toBe(2);                   // only own drops
    expect(r.loot.fromBosses).toBe(2);
    expect(r.loot.items[0]).toBe('Earring of Embedded Coral');
    expect(r.deaths.count).toBe(4);
    expect(r.deaths.most).toEqual({ boss: RALLOS, count: 3 });
    expect(r.coverageFrom).toBe(L(2026, 9, 2, 21, 0));
  });

  it('a character kept out of stats is ignored everywhere', () => {
    const r = _recapFrom(history(), OPTS);
    expect(r.best.dps).toBe(262);                   // not Brackwyn's 999
    const all = _recapFrom(history(), { now: NOW, days: 30 });
    expect(all.best.dps).toBe(999);
    const nights = _nightsFrom(history(), OPTS).nights;
    expect(nights.find(n => n.date === '2026-11-29').topDps).toBe(262);
  });

  it('days bounds the window: 3 days keeps only Sunday, 1 day has no history, junk falls back to 30', () => {
    expect(_recapFrom(history(), { ...OPTS, days: 3 })).toMatchObject({ days: 3, kills: 2, nights: 1 });
    expect(_recapFrom(history(), { ...OPTS, days: 1 }).hasHistory).toBe(false);
    expect(_recapFrom(history(), { ...OPTS, days: 99999 }).days).toBe(400);
    expect(_recapFrom(history(), { ...OPTS, days: 0 }).days).toBe(30);
    expect(_recapFrom(history(), { ...OPTS, days: 'x' }).days).toBe(30);
    expect(_recapFrom(history(), { ...OPTS, days: 400 }).kills).toBe(4);   // September's kill is in a 400-day window
  });
});

describe('nights', () => {
  it('groups by raid session, counts a wipe, and puts two bosses in one night; newest first', () => {
    const { nights } = _nightsFrom(history(), OPTS);
    expect(nights.map(n => n.date)).toEqual(['2026-11-29', '2026-11-26', '2026-11-25']);   // Tuesday is not a night
    const sun = nights[0];
    expect(sun).toMatchObject({ dow: 'Sun', start: L(2026, 11, 29, 20, 30), topDps: 262, deaths: 1 });
    expect(sun.zones).toEqual(['Plane of Water', 'Plane of Air']);
    expect(sun.bosses.map(b => b.name)).toEqual([COIRNAV, XEGONY]);
    expect(sun.bosses[1]).toMatchObject({ killed: true, wipes: 1, dps: 180, zone: 'Plane of Air' });
    expect(sun.loot).toEqual(['Globe of Pure Air', 'Earring of Embedded Coral']);
    const wed = nights[2];
    expect(wed).toMatchObject({ dow: 'Wed', deaths: 3 });
    expect(wed.bosses).toEqual([expect.objectContaining({ name: RALLOS, killed: false, wipes: 1 })]);   // a wipe night still counts
  });

  it('a Thursday evening boss fight with no raid session is a night of its own', () => {
    const thu = _nightsFrom(history(), OPTS).nights.find(n => n.date === '2026-11-26');
    expect(thu).toMatchObject({ dow: 'Thu', topDps: 210 });
    expect(thu.bosses[0]).toMatchObject({ name: AGNARR, killed: true });
  });

  it('counts nights and nights with a kill in the recap', () => {
    const r = _recapFrom(history(), OPTS);
    expect(r.nights).toBe(3);
    expect(r.nightsWithKill).toBe(2);               // the Wednesday was a wipe
  });

  it('caps at 40 nights', () => {
    const sessions = [];
    for (let i = 0; i < 60; i++) sessions.push(session(L(2026, 11, 1, 20, 30) + i * 3600_000 * 4, L(2026, 11, 1, 21, 30) + i * 3600_000 * 4, ['Plane of Fire']));
    expect(_nightsFrom({ sessions }, { now: NOW, days: 60 }).nights.length).toBe(40);
  });
});

describe('first kills and records need 60 days of cover', () => {
  it('with September on file, Xegony and Agnarr are first kills and Coirnav 262 beats the 200', () => {
    const r = _recapFrom(history(), OPTS);
    const fk = r.highlights.filter(h => h.kind === 'first_kill');
    expect(fk.map(h => h.boss).sort()).toEqual([AGNARR, XEGONY].sort());
    expect(fk.find(h => h.boss === XEGONY)).toMatchObject({ zone: 'Plane of Air', wipesBefore: 2 });   // the Sunday wipe and Tuesday's
    expect(r.highlights.find(h => h.kind === 'first_kill' && h.boss === COIRNAV)).toBeUndefined();     // killed in September already
    expect(r.highlights.find(h => h.kind === 'best')).toMatchObject({ boss: COIRNAV, dps: 262, record: true });
    expect(r.highlights.length).toBeLessThanOrEqual(4);
    expect(r.highlights.map(h => h.at)).toEqual(r.highlights.map(h => h.at).sort((a, b) => b - a));
    const sun = _nightsFrom(history(), OPTS).nights.find(n => n.date === '2026-11-29');
    expect(sun.bosses[0]).toMatchObject({ firstKill: false, best: true });
    expect(sun.bosses[1]).toMatchObject({ firstKill: true, best: false });
  });

  it('without that history there are no first_kill highlights and nothing is a record', () => {
    const h = history();
    h.fights = h.fights.filter(f => f.start > L(2026, 11, 1));
    const r = _recapFrom(h, OPTS);
    expect(r.coverageFrom).toBeGreaterThan(L(2026, 11, 1));
    expect(r.highlights.filter(x => x.kind === 'first_kill')).toEqual([]);
    expect(r.highlights.find(x => x.kind === 'best').record).toBe(false);
    const sun = _nightsFrom(h, OPTS).nights.find(n => n.date === '2026-11-29');
    expect(sun.bosses.every(b => !b.firstKill && !b.best)).toBe(true);
  });

  it('cover is measured from the earliest record of ANY kind, and 59 days is not enough while 61 is', () => {
    const h = history();
    h.fights = h.fights.filter(f => f.start > L(2026, 11, 1));
    const thu = L(2026, 11, 26, 21, 0);
    h.visits = [{ v: 1, character: 'Halric', zone: 'Plane of Fire', from: thu - 59 * 86400_000, to: thu - 59 * 86400_000 + MIN }];
    // 59 days before Agnarr: no claim for it (Xegony, three days later, is already 62 days covered)
    expect(_nightsFrom(h, OPTS).nights.find(n => n.date === '2026-11-26').bosses[0]).toMatchObject({ name: AGNARR, firstKill: false });
    h.visits = [{ v: 1, character: 'Halric', zone: 'Plane of Fire', from: thu - 61 * 86400_000, to: thu - 61 * 86400_000 + MIN }];
    const thuNight = _nightsFrom(h, OPTS).nights.find(n => n.date === '2026-11-26');
    expect(thuNight.bosses[0]).toMatchObject({ name: AGNARR, firstKill: true });
    expect(_recapFrom(h, OPTS).highlights.some(x => x.kind === 'first_kill')).toBe(true);
  });

  it('a flag earned in the window is a highlight', () => {
    const r = _recapFrom(history(), { ...OPTS, days: 30 });
    expect(r.highlights.find(x => x.kind === 'flag')).toMatchObject({ flag: 'bastion_of_thunder' });
  });
});

describe('own-fights file', () => {
  it('feeds DPS history and coverage, and a store fight hides its twin (the kill and night counts of a fight only this file holds: test/qol-trust-numbers.test.js)', () => {
    const sun = L(2026, 11, 29, 20, 30);
    const row = (boss, startMs, dps) => ({ t: new Date(startMs).toISOString(), end: new Date(startMs + 5 * MIN).toISOString(), mob: boss, zone: 'Plane of Water', char: 'Halric', dmg: dps * 300, dur: 300, dps, boss: true });
    const r = _recapFrom({
      fights: [fight(COIRNAV, 'Plane of Water', sun, { dps: 262 })],
      myFights: [row(COIRNAV, sun + 5000, 262), row(COIRNAV, L(2026, 9, 2, 21, 0), 200)],
    }, OPTS);
    expect(r.kills).toBe(1);
    expect(r.nights).toBe(1);
    expect(r.coverageFrom).toBe(L(2026, 9, 2, 21, 0));
    expect(r.highlights.find(h => h.kind === 'best')).toMatchObject({ dps: 262, record: true });
  });
});

describe('the route, on a real store', () => {
  let dir, store;
  const call = (url, method = 'GET') => {
    const req = { method, url, headers: {} };
    const out = {};
    const res = { writeHead(s, h) { out.status = s; out.headers = h; }, end(b) { out.body = b ? JSON.parse(b) : null; } };
    out.handled = agent._localRecapRoute(req, res);
    return out;
  };
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-recap-'));
    store = agent._localStoreOpen(path.join(dir, 'local'));
    agent._localTrackSetStoreForTest(store);
    agent._rebuildResetForTest();
    agent._setMyFightsForTest([]);
  });
  afterEach(() => {
    agent._localTrackSetStoreForTest(null);
    agent._rebuildResetForTest();
    agent._setMyFightsForTest([]);
    delete process.env.WOLFPACK_EXCLUDED_CHARS;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const seed = () => {
    const h = history();
    for (const f of h.fights) store.put('fight', f.id, f, { ts: f.start });
    for (const s of h.sessions) store.put('raid_session', s.id, s, { ts: s.start });
    for (const x of h.deaths) store.put('death', x.name + '|' + x.at, x, { ts: x.at });
    for (const x of h.loot) store.put('loot', x.who + '|' + x.at + '|' + x.item, x, { ts: x.at });
  };

  it('answers its own paths, GET only', () => {
    expect(call('/api/local/track/nights').handled).toBe(false);
    expect(call('/api/local/recapx').handled).toBe(false);
    expect(call('/api/local/recap', 'POST').status).toBe(405);
    expect(call('/api/local/nights', 'POST').status).toBe(405);
  });

  it('an empty store answers hasHistory false with an idle rebuild block', () => {
    const o = call('/api/local/recap?days=30');
    expect(o.status).toBe(200);
    expect(o.headers['Cache-Control']).toBe('no-store');
    expect(o.body).toMatchObject({ hasHistory: false, rebuild: { running: false, found: { kills: 0, nights: 0, loot: 0, deaths: 0 } } });
    expect(call('/api/local/nights').body).toEqual({ nights: [], reading: { running: false, date: null } });
  });

  it('reads the stores and honours the excluded list', () => {
    seed();
    process.env.WOLFPACK_EXCLUDED_CHARS = 'Brackwyn';
    const direct = agent._recapAnswer('recap', 400, store, NOW);
    expect(direct.kills).toBe(4);
    expect(direct.best.dps).toBe(262);                                        // Brackwyn's 999 is in the store too
    expect(direct.rebuild.running).toBe(false);
  });

  it('caches per store generation: the same call is the same object until a put', () => {
    seed();
    const a = agent._recapAnswer('recap', 30, store, NOW);
    const b = agent._recapAnswer('recap', 30, store, NOW);
    expect(b.kills).toBe(a.kills);
    process.env.WOLFPACK_EXCLUDED_CHARS = 'Brackwyn';
    expect(agent._recapAnswer('recap', 30, store, NOW).best.dps).toBe(262);
    store.put('fight', 'x', fight(AGNARR, 'Bastion of Thunder', NOW - 2 * 86400_000, { dps: 300 }), { ts: NOW - 2 * 86400_000 });
    expect(agent._recapAnswer('recap', 30, store, NOW).best.dps).toBe(300);
  });

  it('a character kept out of stats leaves the answer', () => {
    seed();
    process.env.WOLFPACK_EXCLUDED_CHARS = 'Halric,Brackwyn';
    expect(agent._recapAnswer('recap', 400, store, NOW).hasHistory).toBe(false);
  });
});

describe('wiring, as text with comments stripped', () => {
  const code = stripJs(src);
  const block = stripJs(sliceBlock(src, '// ── Recap: the dashboard\'s first page', 'function _localRecapRoute(req, res) {'));
  it('the recap reads the stores only: no network, no upload queue', () => {
    for (const bad of [/enqueueUpload/, /https?\.request/, /\bfetch\s*\(/, /\bhttps?\b\s*[.(]/, /XMLHttpRequest/, /net\.connect/, /\.send\(/, /_uploadQueue\b/, /\.put\(/]) {
      expect(block).not.toMatch(bad);
    }
  });
  it('the router answers it after the local guard', () => {
    expect(code.indexOf('_localRecapRoute(req, res)) return;')).toBeGreaterThan(code.indexOf('if (_localGuardBlock(req, res)) return;'));
  });
});
