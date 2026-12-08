// test/mob-ticks-sync.test.js — each mob's 6-second tick, shared with the raid, agent side (bot POST/GET /api/agent/mob-ticks).
//
// The guild lead, 2026-12-07: "start collecting them now ... key it to both [spawn id and name] ... it gives us a common pulse
// on mobs as well to work together." (DECISIONS §685.) Collection only: nothing on screen changes.
//
// Behaviour, not text: the real learner + sharing block is sliced out of the agent and run against a stand-in for the bot
// (_mapSyncRequest) and fake timers. Ids are small, like Zeal's; names are invented.
//
// Run: npx vitest run test/mob-ticks-sync.test.js

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readSource, AGENT_INDEX, sliceBlock } from './_source-slice.js';

const agent = readSource(AGENT_INDEX);

const ZONE = 'poearthb';
const INST = '10.0.0.1:10443';
const T0 = Date.UTC(2026, 11, 7, 1, 30, 0);
const MIN = 60000;

let M, H;

function load() {
  H = {
    reqs: [], allowed: true, guest: false, active: 'Corvale', inst: INST,
    zeal: { Corvale: { zone: 222, updatedAt: Date.now(), target_id: 41, target_name: 'a brackwyn drone' } },
  };
  const block = sliceBlock(agent, 'const MOB_TICK_MS = 6000;', '// ── end mob tick sharing ──');
  const clear = sliceBlock(agent, 'function _clearNameObservations(nameLower) {', '\n}\n');
  const harness = `
    const _zealState = H.zeal;
    function _normMobName(v) { return String(v || '').trim().replace(/^#/, '').replace(/_/g, ' ').toLowerCase(); }
    function _mapZoneShort(z) { return Number(z) === 222 ? 'poearthb' : (Number(z) === 71 ? 'airplane' : null); }
    function _mapCurrentCopy(zone) { return H.inst ? { zone, token: H.inst, at: Date.now() } : null; }
    function _mapFetchAllowed() { return H.allowed; }
    function _mapActiveCharacter() { return H.active; }
    function _isGuestChar() { return H.guest; }
    function _mapSyncRequest(method, query, body, done, endpoint) { H.reqs.push({ method, query, body, endpoint, done }); }
    const _buffLandingsByTarget = new Map(), _slowsByTarget = new Map(), _slowCalloutState = new Map(), _remoteSlowsByTarget = new Map();
    const _extMobHpHist = new Map(), _extMobResetAt = new Map();
  `;
  // eslint-disable-next-line no-new-func
  return new Function('H', harness + block + '\n' + clear + `\nreturn { _mobTicks, _mobTicksById, _mobTickSync, _noteMobTick, _noteDotTickLine,
    _mobTickFor, _mobTickApplyRemote, _mobTickFlush, mobTickSyncTick, _clearNameObservations };`)(H);
}

const posts = () => H.reqs.filter(r => r.method === 'POST');
const gets = () => H.reqs.filter(r => r.method === 'GET');
const answer = (req, status, body) => req.done(null, status, Buffer.from(JSON.stringify(body || {})));
const tick = (ms) => vi.advanceTimersByTimeAsync(ms);
const NAME = 'a brackwyn drone';
// one observation of NAME landing in the second at `sec`, read half a second later
const seeAt = (name, sec, src = 'dot', hint) => M._noteMobTick(name, sec, sec + 500, src, hint);

beforeEach(() => { vi.useFakeTimers({ now: T0 }); M = load(); });
afterEach(() => { vi.useRealTimers(); });

describe('keyed to both: spawn id and name', () => {
  it('a DoT line on the mob this machine targets is kept under its spawn id AND its name', () => {
    const line = (s) => `[Mon Dec 07 01:30:${String(s).padStart(2, '0')} 2026] A brackwyn drone has taken 50 points of damage from Rot.`;
    const t = Date.now();
    M._noteDotTickLine(line(0), t, t + 400);
    M._noteDotTickLine(line(6), t + 6000, t + 6400);
    expect(M._mobTicks.get(NAME)).toBeTruthy();
    const e = M._mobTicksById.get(ZONE + '|' + INST + '|41');
    expect(e).toMatchObject({ name: NAME, spawn_id: 41, zone: ZONE, inst: INST, src: 'dot' });
    expect(e.half).toBeGreaterThan(0);
  });

  it('no id when the target is another mob: name map only, posted as a name row', async () => {
    H.zeal.Corvale.target_name = 'a different mob';
    seeAt(NAME, T0 - 1000);
    expect(M._mobTicks.has(NAME)).toBe(true);
    expect(M._mobTicksById.size).toBe(0);
    await tick(2100);
    expect(posts()[0].body.ticks).toHaveLength(1);
    expect(posts()[0].body.ticks[0].spawn_id).toBeUndefined();
    expect(posts()[0].body.ticks[0].name).toBe(NAME);
  });

  it('a target id of 0 is "no target", never spawn zero', () => {
    H.zeal.Corvale.target_id = 0;
    seeAt(NAME, T0 - 1000);
    expect(M._mobTicksById.size).toBe(0);
  });

  it('a charm break uses the charm pet id it is given, even with no target on it', () => {
    H.zeal.Corvale.target_name = 'someone else';
    seeAt(NAME, T0 - 1000, 'break', 77);
    expect(M._mobTicksById.get(ZONE + '|' + INST + '|77')).toMatchObject({ spawn_id: 77, name: NAME, src: 'break' });
  });
});

describe('what goes up', () => {
  it('the body carries zone, inst, copy_seen_at and the ticks, 2 s after the first, with the spawn id', async () => {
    seeAt(NAME, T0 - 1000);
    expect(posts()).toHaveLength(0);
    await tick(2100);
    expect(posts()).toHaveLength(1);
    const p = posts()[0];
    expect(p.endpoint).toBe('/mob-ticks');
    expect(p.body.zone).toBe(ZONE);
    expect(p.body.inst).toBe(INST);
    expect(p.body.copy_seen_at).toBe(T0);
    expect(p.body.ticks).toEqual([{ name: NAME, spawn_id: 41, at: expect.any(Number), half: expect.any(Number), n: 1, src: 'dot' }]);
  });

  it('posts are never closer than 10 s: a better tick waits for the window', async () => {
    seeAt(NAME, T0 - 1000);
    await tick(2100);
    answer(posts()[0], 200, { ok: true });
    seeAt(NAME, T0 + 5000);   // same phase, narrows the window: improved
    await tick(3000);
    expect(posts()).toHaveLength(1);
    await tick(7000);
    expect(posts()).toHaveLength(2);
    expect(posts()[1].body.ticks[0].n).toBe(2);
  });

  it('a tick no better than what was posted is not posted again', async () => {
    seeAt(NAME, T0 - 1000);
    await tick(2100);
    answer(posts()[0], 200, { ok: true });
    await tick(11000);
    M._mobTicksById.get(ZONE + '|' + INST + '|41').n;           // unchanged
    // an observation that disagrees with the phase is held as a candidate: half and n stay, so nothing new to say
    seeAt(NAME, T0 + 2000);
    await tick(15000);
    expect(posts()).toHaveLength(1);
  });

  it('at most 100 ticks ride one body; the rest follow 10 s later', async () => {
    for (let i = 1; i <= 130; i++) { H.zeal.Corvale.target_id = i; seeAt(NAME + ' ' + i, T0 - 1000); }
    await tick(2100);
    expect(posts()[0].body.ticks).toHaveLength(100);
    answer(posts()[0], 200, { ok: true });
    await tick(10100);
    expect(posts()).toHaveLength(2);
    expect(posts()[1].body.ticks).toHaveLength(30);
  });

  it('a death posts dead:true for what was held under that name, and forgets it here', async () => {
    seeAt(NAME, T0 - 1000);
    await tick(2100);
    answer(posts()[0], 200, { ok: true });
    M._clearNameObservations(NAME);
    expect(M._mobTicks.has(NAME)).toBe(false);
    expect(M._mobTicksById.size).toBe(0);
    await tick(10100);
    expect(posts()).toHaveLength(2);
    const deads = posts()[1].body.ticks;
    expect(deads).toContainEqual({ name: NAME, spawn_id: 41, dead: true });
    expect(deads.every(t => t.dead === true)).toBe(true);
  });
});

describe('what comes down', () => {
  // updated_at as the bot sends it: epoch ms (a number). The review trial caught the agent parsing only ISO strings.
  const row = (o) => ({ spawn_id: 41, name: NAME, at: T0 - 3000, half: 400, n: 4, src: 'dot', updated_at: T0 - MIN, ...o });

  it('a fresh report of an old boundary is taken: freshness is the report time (epoch ms), not the boundary', () => {
    M._mobTickApplyRemote(ZONE, INST, [row({ at: T0 - 45 * MIN, updated_at: T0 - MIN })], Date.now());
    expect(M._mobTicksById.size).toBe(1);
    M._mobTicksById.clear();
    M._mobTickApplyRemote(ZONE, INST, [row({ at: T0 - 45 * MIN, updated_at: new Date(T0 - MIN).toISOString() })], Date.now());
    expect(M._mobTicksById.size).toBe(1);   // an ISO string is accepted too
  });

  // Remote ticks fill the spawn-id map only: the name map drives today's display (charm pets, buff fades), and a raid
  // tick for one of twelve same-named mobs must not time all of them (phase 1 collects; decision 685).
  const IK = ZONE + '|' + INST + '|41';
  it('fills a mob this machine knows nothing about in the spawn-id map only, as src remote', () => {
    M._mobTickApplyRemote(ZONE, INST, [row()], Date.now());
    expect(M._mobTicksById.get(IK)).toMatchObject({ src: 'remote', spawn_id: 41, name: NAME, half: 400 });
    expect(M._mobTicks.has(NAME)).toBe(false);
    expect(M._mobTickFor(NAME, Date.now())).toBeFalsy();
  });

  it('a row from the future (a bad clock or a hostile row) is never kept', () => {
    const now = Date.now();
    M._mobTickApplyRemote(ZONE, INST, [row({ at: 1e300, updated_at: null })], now);
    M._mobTickApplyRemote(ZONE, INST, [row({ at: now + 10 * MIN, updated_at: null })], now);
    M._mobTickApplyRemote(ZONE, INST, [row({ at: now - 3000, updated_at: now + 10 * MIN })], now);
    expect(M._mobTicksById.size).toBe(0);
    M._mobTickApplyRemote(ZONE, INST, [row({ at: now - 3000, updated_at: now + 30000 })], now);   // a little clock skew is fine
    expect(M._mobTicksById.size).toBe(1);
  });

  it('a name-only remote row is not taken (ambiguous across same-named mobs)', () => {
    M._mobTickApplyRemote(ZONE, INST, [row({ spawn_id: 0 })], Date.now());
    expect(M._mobTicksById.size).toBe(0);
    expect(M._mobTicks.size).toBe(0);
  });

  it('a local spawn-id tick at least as precise wins; a less precise one gives way; the name map stays local', () => {
    seeAt(NAME, T0 - 1000);                       // local half ~250, recorded under id 41 too (it is the target)
    const local = { ...M._mobTicksById.get(IK) };
    expect(local.src).toBe('dot');
    M._mobTickApplyRemote(ZONE, INST, [row({ half: 600 })], Date.now());
    expect(M._mobTicksById.get(IK).src).toBe('dot');
    M._mobTickApplyRemote(ZONE, INST, [row({ half: local.half })], Date.now());   // equal: local still wins
    expect(M._mobTicksById.get(IK).src).toBe('dot');
    M._mobTickApplyRemote(ZONE, INST, [row({ half: 150 })], Date.now());
    expect(M._mobTicksById.get(IK)).toMatchObject({ src: 'remote', half: 150 });
    expect(M._mobTicks.get(NAME).src).toBe('dot');
  });

  it('a local spawn-id tick older than 30 minutes gives way even to a less precise remote one (the copy may have re-phased)', () => {
    M._mobTicksById.set(IK, { at: T0 - 40 * MIN, half: 150, n: 9, seen_at: T0 - 40 * MIN, src: 'dot', cand: null, name: NAME, spawn_id: 41, zone: ZONE, inst: INST });
    M._mobTickApplyRemote(ZONE, INST, [row({ half: 600 })], Date.now());
    expect(M._mobTicksById.get(IK)).toMatchObject({ src: 'remote', half: 600 });
  });

  it('a remote tick older than 30 minutes is ignored', () => {
    M._mobTickApplyRemote(ZONE, INST, [row({ updated_at: new Date(T0 - 31 * MIN).toISOString() })], Date.now());
    expect(M._mobTicks.size).toBe(0);
    expect(M._mobTicksById.size).toBe(0);
  });

  it('what a pull took in is not echoed back; a local tick that sharpens it is', async () => {
    M._mobTickApplyRemote(ZONE, INST, [row({ at: T0 - 750, half: 400 })], Date.now());
    await tick(15000);
    expect(M._mobTickSync.out.size).toBe(0);
    expect(posts()).toHaveLength(0);
    seeAt(NAME, T0 - 1000);   // same phase, ±250 against the raid's ±400: this one IS news
    await tick(2100);
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body.ticks[0]).toMatchObject({ spawn_id: 41, half: 250 });
  });

  it('pulls every 30 s only while engaged in a zone, with zone and inst in the query', async () => {
    expect(M.mobTickSyncTick(Date.now())).toBe(ZONE);
    expect(gets()).toHaveLength(1);
    expect(gets()[0].query).toBe('?zone=' + ZONE + '&inst=' + encodeURIComponent(INST));
    answer(gets()[0], 200, { ok: true, ticks: [row()] });
    await tick(10);
    expect(M._mobTicksById.size).toBe(1);
    await tick(20000);
    H.zeal.Corvale.updatedAt = Date.now();
    M.mobTickSyncTick(Date.now());
    expect(gets()).toHaveLength(1);
    await tick(11000);
    H.zeal.Corvale.updatedAt = Date.now();
    M.mobTickSyncTick(Date.now());
    expect(gets()).toHaveLength(2);
  });

  it('no target and no tick learned here: no request at all', () => {
    H.zeal.Corvale.target_name = '';
    expect(M.mobTickSyncTick(Date.now())).toBeNull();
    expect(H.reqs).toHaveLength(0);
  });
});

describe('quiet backoff and gates', () => {
  it('404 leaves the bot alone for 10 minutes, for posts and pulls', async () => {
    seeAt(NAME, T0 - 1000);
    await tick(2100);
    answer(posts()[0], 404);
    await tick(0);
    seeAt(NAME, T0 + 5000);
    await tick(9 * MIN);
    H.zeal.Corvale.updatedAt = Date.now();
    expect(posts()).toHaveLength(1);
    expect(M.mobTickSyncTick(Date.now())).toBe(ZONE);
    expect(gets()).toHaveLength(0);
    await tick(70000);
    expect(posts()).toHaveLength(2);
  });

  it('429 waits a minute and sends the same ticks again', async () => {
    seeAt(NAME, T0 - 1000);
    await tick(2100);
    answer(posts()[0], 429);
    await tick(50000);
    expect(posts()).toHaveLength(1);
    await tick(15000);
    expect(posts()).toHaveLength(2);
    expect(posts()[1].body.ticks).toEqual(posts()[0].body.ticks);
  });

  it('a network error retries at 15 s, then 30 s', async () => {
    seeAt(NAME, T0 - 1000);
    await tick(2100);
    posts()[0].done(new Error('x'));
    await tick(14000);
    expect(posts()).toHaveLength(1);
    await tick(2000);
    expect(posts()).toHaveLength(2);
    posts()[1].done(new Error('x'));
    await tick(29000);
    expect(posts()).toHaveLength(2);
    await tick(2000);
    expect(posts()).toHaveLength(3);
  });

  it('another 4xx is dropped, not retried', async () => {
    seeAt(NAME, T0 - 1000);
    await tick(2100);
    answer(posts()[0], 400);
    await tick(10 * MIN);
    expect(posts()).toHaveLength(1);
  });

  it('nothing in local mode', async () => {
    H.allowed = false;
    seeAt(NAME, T0 - 1000);
    expect(M._mobTicks.has(NAME)).toBe(true);   // the learner itself is untouched
    expect(M._mobTicksById.size).toBe(0);
    await tick(15000);
    expect(M.mobTickSyncTick(Date.now())).toBeNull();
    expect(H.reqs).toHaveLength(0);
  });

  it('nothing for a guest', async () => {
    H.guest = true;
    seeAt(NAME, T0 - 1000);
    await tick(15000);
    expect(M.mobTickSyncTick(Date.now())).toBeNull();
    expect(H.reqs).toHaveLength(0);
  });
});
