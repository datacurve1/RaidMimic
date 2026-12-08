// test/qol-trust-numbers.test.js — "trust the numbers" on the agent dashboard (2026-12-06, a live look at 3.2.2-beta.21).
//
//   1. The first page's recap said 0 boss kills and 0 raid nights next to a best-DPS tile naming a boss: best-DPS drew on
//      the own-fights file, the kill and night counts did not.
//   2. "Last fights" listed fights the player dealt no damage in.
//   3. Top Damage called any big spell hit a "Spell Crit" while My Crits (the game's own critical lines) had none.
//   4. Three character counts with three different meanings, none of them said.
//   5. "This session" read 23,542 minutes: startedAt was set at launch and never moved.
// Names are invented; the bosses are real Planes of Power mobs. Run: npx vitest run test/qol-trust-numbers.test.js

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, evalBlock, AGENT_INDEX, ROOT } from './_source-slice.js';

const require = createRequire(import.meta.url);
const agent = require('../packages/wolfpack-logsync/index.js');
const src = readSource(AGENT_INDEX);
const { _recapFrom, _nightsFrom } = evalBlock(sliceBlock(src, '// ── Recap: the dashboard\'s first page', '// ── end recap helpers ──'), ['_recapFrom', '_nightsFrom']);
const DASH = stripJs(fs.readFileSync(path.join(ROOT, 'packages', 'wolfpack-logsync', 'dashboard.html'), 'utf8'));

const L = (y, mo, d, h = 20, mi = 30) => new Date(y, mo - 1, d, h, mi, 0).getTime();
const NOW = L(2026, 12, 2, 12, 0);
const MIN = 60_000;
const OPTS = { now: NOW, days: 30 };
const COIRNAV = 'Coirnav the Avatar of Water';
const sun = L(2026, 11, 29, 20, 30);
const own = (boss, startMs, dps, extra = {}) => ({
  t: new Date(startMs).toISOString(), end: new Date(startMs + 5 * MIN).toISOString(), mob: boss, zone: 'Plane of Water', char: 'Halric',
  dmg: dps * 300, dur: 300, dps, boss: true, ...extra,
});

describe('1. kills and raid nights count the fights best-DPS draws from', () => {
  it('a PC that only has the own-fights file (no rebuild) shows the kill, the night and the best together', () => {
    const r = _recapFrom({ myFights: [own(COIRNAV, sun, 262)] }, OPTS);
    expect(r.best).toMatchObject({ boss: COIRNAV, dps: 262 });
    expect(r.kills).toBe(1);
    expect(r.bosses).toBe(1);
    expect(r.nights).toBe(1);
    expect(r.nightsWithKill).toBe(1);
  });
  it('a row marked as a wipe is a fight but not a kill, and its night is not a night with a kill', () => {
    const r = _recapFrom({ myFights: [own(COIRNAV, sun, 150, { killed: false })] }, OPTS);
    expect(r.best).toMatchObject({ dps: 150 });
    expect(r.kills).toBe(0);
    expect(r.nights).toBe(1);
    expect(r.nightsWithKill).toBe(0);
  });
  it('a row marked as a kill counts, and so does an older row with no mark', () => {
    const r = _recapFrom({ myFights: [own(COIRNAV, sun, 262, { killed: true }), own('Agnarr the Storm Lord', sun + 60 * MIN, 210)] }, OPTS);
    expect(r.kills).toBe(2);
  });
  it('an unmarked old row cannot claim a first kill, even with the history behind it', () => {
    const rows = [own(COIRNAV, L(2026, 9, 2, 21, 0), 200), own(COIRNAV, sun, 262)];
    expect(_recapFrom({ myFights: rows }, OPTS).highlights.some(h => h.kind === 'first_kill')).toBe(false);
    const firm = [own(COIRNAV, L(2026, 9, 2, 21, 0), 200, { killed: false }), own(COIRNAV, sun, 262, { killed: true })];
    expect(_nightsFrom({ myFights: firm }, OPTS).nights[0].bosses[0]).toMatchObject({ killed: true, firstKill: true });   // the earlier row is a marked wipe, so this firm kill is the first
  });
  it('FB-142: a wipe one character marked is not turned into a kill (and a first kill) by an unmarked twin from another', () => {
    const t = sun + 60 * MIN;
    const wipe = { v: 1, id: 'halric|' + t, character: 'Halric', boss: COIRNAV, zone: 'Plane of Water', start: t, end: t + 5 * MIN, durationS: 300, killed: false, players: [{ name: 'Halric', dmg: 45000, hits: 90, dps: 150 }], deaths: [] };
    const old = { ...wipe, id: 'halric|old', start: L(2026, 9, 2, 21, 0), end: L(2026, 9, 2, 21, 5), killed: false };
    const data = { fights: [old, wipe], myFights: [own(COIRNAV, t, 150, { char: 'Brackwyn' })] };   // Brackwyn's row has no `killed` mark
    const r = _recapFrom(data, OPTS);
    expect(r.kills).toBe(0);
    expect(r.highlights.some(h => h.kind === 'first_kill')).toBe(false);
    expect(_nightsFrom(data, OPTS).nights[0].bosses[0]).toMatchObject({ killed: false, firstKill: false });
  });
  it('the night list agrees with the counts', () => {
    const n = _nightsFrom({ myFights: [own(COIRNAV, sun, 262)] }, OPTS).nights;
    expect(n).toHaveLength(1);
    expect(n[0].bosses[0]).toMatchObject({ name: COIRNAV, killed: true });
  });
  it('the own-fights row keeps what the fight said about the kill, and an older row stays unmarked', () => {
    const et = { bossName: COIRNAV, startedAt: new Date(sun).toISOString(), flushedAt: sun + 5 * MIN, perPlayer: { Halric: { dmg: 50000 } } };
    agent._setMyFightsForTest([]);
    expect(agent._myFightsNote({ ...et, bossKillConfirmed: true }, 'Halric').killed).toBe(true);
    agent._setMyFightsForTest([]);
    expect(agent._myFightsNote({ ...et, bossKillConfirmed: false }, 'Halric').killed).toBe(false);
    agent._setMyFightsForTest([]);
    expect('killed' in agent._myFightsNote(et, 'Halric')).toBe(false);
    agent._setMyFightsForTest([]);
  });
  it('the flush hands the kill flag to the history it writes', () => {
    expect(stripJs(src)).toMatch(/_recordFightHistory\(\{ \.\.\.this\._liveSnap, flushedAt: Date\.now\(\), deaths: this\.deaths, bossKillConfirmed: this\.bossKillConfirmed \}/);
  });
});

describe('2. a fight the player dealt nothing in is not theirs to list or count', () => {
  const rec = (players, o = {}) => ({
    v: 1, id: 'x', character: 'Halric', boss: COIRNAV, zone: 'Plane of Water', start: sun, end: sun + 5 * MIN, durationS: 300, killed: true,
    players, ...o,
  });
  it('a stored fight with no damage from the player is left out of the counts', () => {
    const zero = _recapFrom({ fights: [rec([{ name: 'Aldenmar', dmg: 40000, hits: 90, dps: 133 }])] }, OPTS);
    expect(zero.kills).toBe(0);
    expect(zero.best).toBeNull();
    const dealt = _recapFrom({ fights: [rec([{ name: 'Halric', dmg: 90000, hits: 90, dps: 300 }])] }, OPTS);
    expect(dealt.kills).toBe(1);
  });
  it('a full 60-name list that lacks the player proves nothing, so the fight stays', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ name: 'Raider' + i, dmg: 1000, hits: 1, dps: 3 }));
    expect(_recapFrom({ fights: [rec(many)] }, OPTS).kills).toBe(1);
  });
  it('the "Last fights" list needs damage dealt, not just events', () => {
    const block = sliceBlock(DASH, 'const fights = (s.recentParses || [])', '.slice(0, 4);');
    expect(block).toMatch(/p\.totalDamage > 0/);
    expect(block).not.toMatch(/eventCount/);
  });
});

describe('3. Top Damage does not call a big hit a crit', () => {
  const { classifyDamage } = evalBlock(
    sliceBlock(src, 'const MELEE_ABILITIES = new Set([', "return event.ability ? 'Spell' : 'Hit';\n}"), ['classifyDamage']);
  it('labels by kind of damage, never "Crit"', () => {
    expect(classifyDamage({ ability: 'Ice Comet' })).toBe('Spell');
    expect(classifyDamage({ ability: 'dot' })).toBe('Spell');
    expect(classifyDamage({ ability: 'Kick' })).toBe('Melee');
    expect(classifyDamage({})).toBe('Hit');
  });
});

describe('4. every character count says what it counts', () => {
  it('the watched list, the rebuild picker and the voice names are all "characters with logs on this PC"', () => {
    expect(DASH).toMatch(/Characters with logs on this PC \(' \+ chars\.length \+ '\)/);
    expect(DASH).toMatch(/All characters with logs on this PC \(' \+ chars\.length \+ '\)/);
    expect(DASH).toMatch(/characters with logs on this PC \(' \+ pron\.characters\.length/);
    expect(DASH).not.toMatch(/Watched characters \(/);
    expect(DASH).not.toMatch(/All my characters \(/);
  });
  it('the watched count is the whole list, not just the rows left after the low-level tuck', () => {
    expect(DASH).not.toMatch(/Characters with logs on this PC \(' \+ listedChars\.length/);
  });
});

describe('5. the session restarts after a long idle', () => {
  const block = sliceBlock(src, 'const SESSION_IDLE_MS = ', 'return true;\n}');
  const make = (stats, reset) => new Function('stats', 'resetSessionStats', block + '\nreturn { rollSessionIfIdle, SESSION_IDLE_MS };')(stats, reset);
  const fresh = (startedAt) => ({ startedAt, sessionEvents: 5, lifetime: { totalMinutes: 100 }, _accountedSessionMin: 0, _lastEventAt: 0 });
  it('an event after three hours of nothing starts a new session and credits only the minutes played', () => {
    const T0 = 1_000_000_000_000;
    const stats = fresh(T0);
    let resets = 0;
    const { rollSessionIfIdle } = make(stats, () => { resets++; stats.sessionEvents = 0; });
    expect(rollSessionIfIdle(T0 + 60_000)).toBe(false);                 // the first event: nothing to roll
    expect(rollSessionIfIdle(T0 + 10 * 60_000)).toBe(false);
    const later = T0 + 16 * 86400_000;                                  // the PC slept for sixteen days
    expect(rollSessionIfIdle(later)).toBe(true);
    expect(resets).toBe(1);
    expect(stats.startedAt).toBe(later);
    expect(stats.lifetime.totalMinutes).toBe(110);                       // 100 + the 10 minutes before the gap, not 23,000
    expect(stats._accountedSessionMin).toBe(0);
    expect(stats.sessionEvents).toBe(0);
  });
  it('a long raid wait (45 minutes, even 2 h 59 m) keeps the session and its top-damage lists', () => {
    const T0 = 1_000_000_000_000;
    const stats = fresh(T0);
    const { rollSessionIfIdle } = make(stats, () => { throw new Error('must not reset'); });
    rollSessionIfIdle(T0 + 1000);
    expect(rollSessionIfIdle(T0 + 1000 + 45 * 60_000)).toBe(false);
    expect(rollSessionIfIdle(T0 + 1000 + 45 * 60_000 + 179 * 60_000)).toBe(false);
  });
  it('a view-only roll does not roll again on the next poll', () => {
    const T0 = 1_000_000_000_000;
    const stats = fresh(T0);
    let resets = 0;
    const { rollSessionIfIdle } = make(stats, () => { resets++; });
    rollSessionIfIdle(T0 + 1000);
    expect(rollSessionIfIdle(T0 + 4 * 3600_000, false)).toBe(true);
    expect(rollSessionIfIdle(T0 + 4 * 3600_000 + 2000, false)).toBe(false);
    expect(resets).toBe(1);
  });
  it('is wired in: every damage event and every dashboard state read goes through it', () => {
    const code = stripJs(src);
    expect(code).toMatch(/function recordEventForDashboard\(event, character\) \{\n  if \(!event \|\| event\.type !== 'damage' \|\| !event\.amount\) return;\n  rollSessionIfIdle\(\);/);
    expect(code).toMatch(/rollSessionIfIdle\(Date\.now\(\), false\)/);
  });
});
