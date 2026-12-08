// test/rathe-ring-sync.test.js — the raid's shared ring marks, agent side (bot POST/GET /api/agent/ring-marks).
//
// The guild lead, 2026-12-06, mid-raid on the Rathe Council: "I had target info fail on me and i lost the positions on the mobs
// from the spawn ids and that can't happen" / "we can't lose the attributions of the position, mez or no mez, tags, etc with
// spawn ids". One raider who learns a councilman now tells the raid; a restarted agent gets the raid's marks back in one poll.
//
// Behaviour, not text: the real ring block is sliced out of the agent and run against a stand-in for the bot (_mapSyncRequest)
// and fake timers. Ids are small, like Zeal's; names are invented.
//
// Run: npx vitest run test/rathe-ring-sync.test.js

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readSource, AGENT_INDEX, sliceBlock, stripJs } from './_source-slice.js';

const agent = readSource(AGENT_INDEX);

const NAME = 'A Rathe Councilman';
const ZONE = 'poearthb';
const T0 = Date.UTC(2026, 11, 6, 1, 30, 0);
const S = 1000;
// Home points (server frame): clock 6 = (2051, 340) mezzable; clock 12 = (2051, 475) not; clock 3 = (1984, 408) mezzable.
const HOME6 = { x: 2051, y: 340 }, HOME12 = { x: 2051, y: 475 }, HOME3 = { x: 1984, y: 408 };

let R, H;

function load() {
  H = {
    reqs: [],                       // { method, query, body, endpoint, done }
    allowed: true, guest: false, own: new Set(['corvale']), active: 'Corvale',
    zeal: { Aldenmar: { zone: 222, updatedAt: Date.now() } },
    tags: new Map(),
  };
  const ring = sliceBlock(agent, 'const RING_ENCOUNTERS = [', '\n// ── Live character state → bot');
  const swap = sliceBlock(agent, 'function _mapServerXY(loc) {', '\n}\n');
  const harness = `
    const _zealState = H.zeal;
    const _zealTags = H.tags;
    const _TAG_FRESH_MS = 600000;
    const _mapSync = { targets: { poearthb: { rows: [], pulledAt: 0 } } };
    function _mapNormName(n){ return String(n == null ? '' : n).toLowerCase().replace(/_/g, ' ').trim(); }
    function _mapZoneShort(z){ return Number(z) === 222 ? 'poearthb' : (Number(z) === 71 ? 'airplane' : null); }
    function _mapRaidPosFor(){ return null; }
    function _isMezSpell(n){ return /enthrall|mesmerize|dazzle|entrance/i.test(String(n)); }
    function _isOwnCharacterName(n){ return H.own.has(String(n).toLowerCase()); }
    function _pushOverlay(){ return true; }
    const _targetBuffsByName = new Map();
    function fetchTargetBuffs(){}
    function _relayCacheKey(n, c){ return String(n) + '|' + String(c); }
    function _sanitizeRemoteBuffs(b){ return b; }
    function _mapFetchAllowed(){ return H.allowed; }
    function _mapActiveCharacter(){ return H.active; }
    function _isGuestChar(){ return H.guest; }
    function _mapSyncRequest(method, query, body, done, endpoint){ H.reqs.push({ method, query, body, endpoint, done }); }
    ${swap}
  `;
  // eslint-disable-next-line no-new-func
  return new Function('H', harness + ring + `\nreturn { ringNote, ringInfoFor, ringZoneTick, ringMezLand, ringMezEnd, ringSyncApply, ringSyncPull, ringSyncTick,
    _ringSyncFlush, _ringMezRuns, _ringMem, _ringSync, RING_ENCOUNTERS };`)(H);
}

const posts = () => H.reqs.filter(r => r.method === 'POST');
const gets = () => H.reqs.filter(r => r.method === 'GET');
const answer = (req, status, body) => req.done(null, status, Buffer.from(JSON.stringify(body || {})));
const tick = (ms) => vi.advanceTimersByTimeAsync(ms);
// a Zeal character in the ring zone that was heard from just now (the agent's 5 s tick)
const zealTick = () => { H.zeal.Aldenmar.updatedAt = Date.now(); return R.ringSyncTick(Date.now()); };

beforeEach(() => { vi.useFakeTimers({ now: T0 }); R = load(); R.ringZoneTick(ZONE); });
afterEach(() => { vi.useRealTimers(); });

describe('what goes up', () => {
  it('learning a home point posts one mark, 2 s later, with the clock, the mez answer and who saw it', async () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    expect(posts()).toHaveLength(0);
    await tick(1900);
    expect(posts()).toHaveLength(0);
    await tick(200);
    expect(posts()).toHaveLength(1);
    const p = posts()[0];
    expect(p.endpoint).toBe('/ring-marks');
    expect(p.body.zone).toBe(ZONE);
    expect(p.body.marks).toEqual([{ id: 41, clock: 6, mez: true, seen_at: T0 + 2000, by: 'Corvale' }]);
  });

  it('several learned inside the window ride ONE post, and a later change waits until 2 s after that post', async () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    R.ringNote(ZONE, NAME, 37, HOME12);
    R.ringNote(ZONE, NAME, 44, HOME3);
    await tick(2100);
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body.marks.map(m => [m.id, m.clock, m.mez])).toEqual([[41, 6, true], [37, 12, false], [44, 3, true]]);
    answer(posts()[0], 200);
    R.ringNote(ZONE, NAME, 52, { x: 2018, y: 352 });   // clock 5
    await tick(1500);
    expect(posts()).toHaveLength(1);                    // not closer than 2 s after the last one went out
    await tick(1500);
    expect(posts()).toHaveLength(2);
    expect(posts()[1].body.marks.map(m => m.id)).toEqual([52]);
  });

  it('a mob that stays on its point is not re-sent at every poll, only refreshed once a minute', async () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    await tick(2100);
    answer(posts()[0], 200);
    for (let i = 0; i < 50; i++) { R.ringNote(ZONE, NAME, 41, HOME6); await tick(250); }   // 12 s at the map's 4 Hz
    expect(posts()).toHaveLength(1);
    await tick(60 * S);
    R.ringNote(ZONE, NAME, 41, HOME6);
    await tick(2100);
    expect(posts()).toHaveLength(2);
  });

  it('carries the position while it is fresh, and the tag the raid put on that id', async () => {
    H.tags.set(41, { text: 'Aldenmar-Tank', mob: 'a rathe councilman', mobDisplay: NAME, tsMs: Date.now() });
    R.ringInfoFor(ZONE, NAME, 41, { x: 2051.04, y: 340.06 }, Date.now());
    await tick(2100);
    const m = posts()[0].body.marks[0];
    expect(m).toMatchObject({ id: 41, clock: 6, mez: true, x: 2051, y: 340.1, tag: 'Aldenmar-Tank' });
  });

  it('leaves out a tag that has gone stale or belongs to another mob, and a position that is old', async () => {
    H.tags.set(41, { text: 'Old', mob: 'a rathe councilman', mobDisplay: NAME, tsMs: Date.now() - 11 * 60 * S });
    H.tags.set(37, { text: 'Wrong', mob: 'a thought horror', mobDisplay: 'A Thought Horror', tsMs: Date.now() });
    R.ringInfoFor(ZONE, NAME, 41, HOME6, Date.now() - 60 * S);   // seen a minute ago
    R.ringNote(ZONE, NAME, 37, HOME12);
    await tick(2100);
    const ms = posts()[0].body.marks;
    expect(ms.find(m => m.id === 41).tag).toBeUndefined();
    expect(ms.find(m => m.id === 37).tag).toBeUndefined();
    expect(ms.find(m => m.id === 41).x).toBeUndefined();
  });

  it('an own mez landing posts the run; the end of the run posts mez_until pulled back to the break', async () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    await tick(2100);
    answer(posts()[0], 200);
    expect(posts()[0].body.marks[0]).toMatchObject({ id: 41, mez_since: T0, mez_until: T0 + 480 * S });
    await tick(100 * S);
    const endAt = Date.now();
    R.ringMezEnd(41, endAt);
    await tick(2100);
    expect(posts()).toHaveLength(2);
    expect(posts()[1].body.marks[0]).toMatchObject({ id: 41, mez_since: T0, mez_until: endAt });
  });

  it('a mez landing by another raider (a relayed row) is not this machine\'s to post', async () => {
    R.ringMezLand(NAME, 41, 'Nyssara', T0, T0 + 480 * S);
    await tick(5 * S);
    expect(posts()).toHaveLength(0);
    expect(R._ringMezRuns.get(41).by).toBe('Nyssara');   // but the local run is still there
  });

  it('local mode, a stand-down, a guest and a zone that is not a ring zone send nothing', async () => {
    H.allowed = false;
    R.ringNote(ZONE, NAME, 41, HOME6);
    await tick(5 * S);
    expect(posts()).toHaveLength(0);
    H.allowed = true; H.guest = true;
    R.ringNote(ZONE, NAME, 37, HOME12);
    await tick(5 * S);
    expect(posts()).toHaveLength(0);
    H.guest = false;
    R.ringNote(ZONE, NAME, 44, HOME3);
    R.ringZoneTick('airplane');
    await tick(5 * S);
    expect(posts()).toHaveLength(0);
  });

  it('a restored memory that was never sent goes up on the first sight of it', async () => {
    R._ringMem.m.set(41, { clock: 6, mez: true });   // what RING_STATE_FILE put back after a restart
    R.ringNote(ZONE, NAME, 41, HOME6);
    await tick(2100);
    expect(posts()).toHaveLength(1);
  });
});

describe('the answer to a post', () => {
  it('404 (an older bot): held, and tried again only after 10 minutes', async () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    await tick(2100);
    answer(posts()[0], 404);
    await tick(9 * 60 * S);
    expect(posts()).toHaveLength(1);
    await tick(61 * S);
    expect(posts()).toHaveLength(2);
    expect(posts()[1].body.marks.map(m => m.id)).toEqual([41]);
  });

  it('a bot that did not answer is retried with a doubling wait: 15 s, then 30 s', async () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    await tick(2100);
    posts()[0].done(new Error('timeout'));
    await tick(14 * S);
    expect(posts()).toHaveLength(1);
    await tick(2 * S);
    expect(posts()).toHaveLength(2);
    posts()[1].done(null, 503, Buffer.from('{}'));
    await tick(29 * S);
    expect(posts()).toHaveLength(2);
    await tick(2 * S);
    expect(posts()).toHaveLength(3);
  });

  it('a 4xx that is not 404 or 429 is dropped, not retried forever', async () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    await tick(2100);
    answer(posts()[0], 400);
    await tick(10 * 60 * S);
    expect(posts()).toHaveLength(1);
  });
});

describe('what comes down: zone gating and throttle', () => {
  it('a Zeal character in the ring zone pulls, at most every 15 s', async () => {
    zealTick();
    expect(gets()).toHaveLength(1);
    expect(gets()[0]).toMatchObject({ endpoint: '/ring-marks', query: '?zone=poearthb' });
    answer(gets()[0], 200, { ok: true, marks: [] });
    zealTick();
    expect(gets()).toHaveLength(1);
    await tick(15 * S);
    zealTick();
    expect(gets()).toHaveLength(2);
  });

  it('any other zone, or no recently heard character, asks nothing', async () => {
    H.zeal.Aldenmar.zone = 71;
    expect(R.ringSyncTick(Date.now())).toBeNull();
    H.zeal.Aldenmar.zone = 222;
    await tick(2 * 60 * S);   // the character has not been heard from for a minute
    expect(R.ringSyncTick(Date.now())).toBeNull();
    expect(R.ringSyncPull('airplane', Date.now())).toBe(false);
    expect(gets()).toHaveLength(0);
  });

  it('local mode asks nothing', () => {
    H.allowed = false;
    zealTick();
    expect(gets()).toHaveLength(0);
  });

  it('404 backs the pull off for 10 minutes; a 429 for a minute; a shed answer changes nothing', async () => {
    zealTick();
    answer(gets()[0], 404);
    await tick(20 * S);
    zealTick();
    expect(gets()).toHaveLength(1);
    await tick(10 * 60 * S);
    zealTick();
    expect(gets()).toHaveLength(2);
    answer(gets()[1], 429);
    await tick(30 * S);
    zealTick();
    expect(gets()).toHaveLength(2);
    await tick(31 * S);
    zealTick();
    expect(gets()).toHaveLength(3);
    answer(gets()[2], 200, { ok: true, shed: true, marks: [{ id: 41, clock: 6, mez: true }] });
    expect(R._ringMem.m.size).toBe(0);
  });

  it('an unreadable answer is ignored and the next pull asks again', async () => {
    zealTick();
    gets()[0].done(null, 200, Buffer.from('<html>'));
    await tick(15 * S);
    zealTick();
    expect(gets()).toHaveLength(2);
  });
});

describe('merging the raid\'s marks (this machine\'s own knowledge wins)', () => {
  const NOW = T0 + 100 * S;

  it('fills an id this machine has never seen: Target Info reads it as remembered by id', () => {
    expect(R.ringInfoFor(ZONE, NAME, 41, null, NOW)).toBeNull();
    expect(R.ringSyncApply(ZONE, [{ id: 41, clock: 6, mez: true }, { id: 37, clock: 12, mez: false }], NOW)).toBe(2);
    expect(R.ringInfoFor(ZONE, NAME, 41, null, NOW)).toMatchObject({ clock: 6, mez: true, src: 'id' });
    expect(R.ringInfoFor(ZONE, NAME, 37, null, NOW)).toMatchObject({ clock: 12, mez: false, src: 'id' });
  });

  it('a home point this machine learned itself is never replaced by the raid\'s answer', () => {
    R.ringNote(ZONE, NAME, 41, HOME6);
    expect(R.ringSyncApply(ZONE, [{ id: 41, clock: 3, mez: false }], NOW)).toBe(0);
    expect(R._ringMem.m.get(41)).toEqual({ clock: 6, mez: true });
  });

  it('adds the raid\'s live mez run when this machine has none, and not an expired or malformed one', () => {
    R.ringSyncApply(ZONE, [
      { id: 41, clock: 6, mez: true, mez_since: NOW - 60 * S, mez_until: NOW + 90 * S, by: 'nyssara' },
      { id: 44, clock: 3, mez: true, mez_since: NOW - 300 * S, mez_until: NOW - 10 * S },
      { id: 52, mez_since: 'x', mez_until: 5 },
    ], NOW);
    expect(R.ringInfoFor(ZONE, NAME, 41, null, NOW).mez_run).toMatchObject({ since: NOW - 60 * S, wipe_s: 600, left_s: 540, by: 'nyssara' });
    expect(R.ringInfoFor(ZONE, NAME, 44, null, NOW).mez_run).toBeUndefined();
    expect(R._ringMezRuns.has(52)).toBe(false);
  });

  it('a live run of this machine\'s own is kept; an ended one gives way to a newer remote run only', () => {
    R.ringMezLand(NAME, 41, 'Corvale', NOW - 120 * S, NOW + 60 * S);
    R.ringSyncApply(ZONE, [{ id: 41, mez_since: NOW - 30 * S, mez_until: NOW + 300 * S }], NOW);
    expect(R._ringMezRuns.get(41).since).toBe(NOW - 120 * S);
    R.ringMezEnd(41, NOW - 20 * S);
    R.ringSyncApply(ZONE, [{ id: 41, mez_since: NOW - 60 * S, mez_until: NOW + 300 * S }], NOW);   // began before the end: the same old run
    expect(R._ringMezRuns.get(41).endedAt).toBe(NOW - 20 * S);
    R.ringSyncApply(ZONE, [{ id: 41, mez_since: NOW - 10 * S, mez_until: NOW + 300 * S }], NOW);   // a fresh run after the end
    expect(R._ringMezRuns.get(41)).toMatchObject({ since: NOW - 10 * S, endedAt: 0 });
  });

  it('a shared run longer than one mez is refused, and a long caster name is cut', () => {
    R.ringSyncApply(ZONE, [{ id: 41, mez_since: NOW - 10 * S, mez_until: 1e15 }], NOW);
    R.ringSyncApply(ZONE, [{ id: 52, mez_since: NOW - 10 * S, mez_until: NOW + 660 * S }], NOW);   // 670 s > 600 s + a minute
    expect(R._ringMezRuns.has(41)).toBe(false);
    expect(R._ringMezRuns.has(52)).toBe(false);
    R.ringSyncApply(ZONE, [{ id: 52, mez_since: NOW - 10 * S, mez_until: NOW + 590 * S, by: 'x'.repeat(5000) }], NOW);
    expect(R._ringMezRuns.get(52).by).toHaveLength(32);
  });

  it('what a pull added is not echoed back to the bot', async () => {
    R.ringSyncApply(ZONE, [{ id: 41, clock: 6, mez: true, mez_since: NOW - 60 * S, mez_until: NOW + 90 * S }], NOW);
    R.ringNote(ZONE, NAME, 41, HOME6);   // the same reading, standing there
    await tick(5 * S);
    expect(posts()).toHaveLength(0);
  });

  it('drops marks for a zone this machine is not in, and ids that are not ids', () => {
    R.ringZoneTick('airplane');
    expect(R.ringSyncApply(ZONE, [{ id: 41, clock: 6, mez: true }], NOW)).toBe(1);   // asking for the ring zone makes it the zone, as any ring call does
    expect(R._ringMem.zone).toBe(ZONE);
    expect(R.ringSyncApply(ZONE, [{ id: 0, clock: 6 }, { id: -3, clock: 6 }, null, { clock: 6 }, { id: 9, clock: 13 }], NOW)).toBe(0);
    expect(R.ringSyncApply(ZONE, 'nope', NOW)).toBe(0);
  });

  it('a restarted agent has everything back from one poll', () => {
    const fresh = load();
    fresh.ringZoneTick(ZONE);
    const marks = [41, 37, 44, 52].map((id, i) => ({ id, clock: [6, 12, 3, 5][i], mez: [true, false, true, true][i] }));
    fresh.ringSyncTick(Date.now());
    answer(H.reqs.find(r => r.method === 'GET'), 200, { ok: true, zone: ZONE, now: Date.now(), marks });
    expect([41, 37, 44, 52].map(id => fresh.ringInfoFor(ZONE, NAME, id, null, Date.now()).clock)).toEqual([6, 12, 3, 5]);
  });
});

describe('wiring in the real agent', () => {
  const src = stripJs(agent);
  it('ticks every 5 s, unref\'d, and only the tick asks', () => {
    expect(src).toMatch(/setInterval\(\(\) => \{ try \{ ringSyncTick\(Date\.now\(\)\); \} catch \{ void 0; \} \}, 5000\)\.unref\(\);/);
  });
  it('speaks only to the bot\'s ring-marks route and never to the Map\'s', () => {
    const block = sliceBlock(src, 'function _ringSyncFlush(now) {', '\nfunction ringSyncApply(');
    expect(block).toMatch(/_mapSyncRequest\('POST', '', \{ zone, marks \}/);
    expect(block).toMatch(/'\/ring-marks'\);/);
  });
});
