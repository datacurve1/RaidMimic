// test/my-history-agent.test.js — the agent's half of GET /api/agent/my-history: the player's own guild history, kept in
// the local store as kind `guild_history` with a tier on every row (certain / solid / partial), and what reads it.
//
// Rules under test: the sync pages with the bot's cursor and stores only an allow-list; a 404 (older bot) backs off for
// hours and says nothing; the same fight recorded on this PC AND in the guild's record is one fight (the local numbers
// win, the tier rides along); recap totals and records count certain + solid only, a partial row is shown and labelled
// but never added, and it blocks a "first kill" claim it could contradict. Names are invented. Run:
//   npx vitest run test/my-history-agent.test.js

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readSource, stripJs, AGENT_INDEX } from './_source-slice.js';

const require = createRequire(import.meta.url);
const agent = require('../packages/wolfpack-logsync/index.js');

const MIN = 60_000, HOUR = 3600_000;
const T0 = Date.UTC(2026, 10, 25, 1, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const OPTS = { token: 'member-token', botUrl: 'https://bot.example/api/agent/encounter', dryRun: false };
const EID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

let dir, store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-myhist-'));
  store = agent._localStoreOpen(dir);
  agent._localTrackSetStoreForTest(store);
  agent._localHubResetForTest();
  agent._myHistoryResetForTest();
  agent._resetFightHistoryForTest();
  agent._setMyFightsForTest([]);
});
afterEach(() => {
  agent._localTrackSetStoreForTest(null);
  agent._myHistoryResetForTest();
  agent._setMyFightsForTest([]);
  fs.rmSync(dir, { recursive: true, force: true });
});

const gFight = (n, o = {}) => ({ encounter_id: EID(n), npc_id: 2231, npc: 'Corvale the Pale', started_at: iso(T0 + n * 6 * HOUR), duration: 180, kill: true, character: 'Aldenmar',
  damage: 90_000, dps: 500, uploaders_count: 2, self_uploaded: false, tier: 'solid', basis: 'multi', updated_at: iso(T0), ...o });
const page = (over = {}) => ({ ok: true, cursor: 'h1.AAAA', more: false, characters: ['Aldenmar'], excluded: 0, fights: [], kills: [],
  attendance: { summary: [], ticks: [] }, loot: [], pop_flags: [], ...over });
const reply = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => body, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });
function fetcher(script) {
  const calls = [];
  const f = async (url, init) => { calls.push({ url: String(url), init }); return script(calls.length - 1, String(url)); };
  f.calls = calls;
  return f;
}
const sync = (f, o = {}) => agent._myHistorySync({ store, opts: OPTS, fetch: f, now: T0, ...o });

describe('the sync', () => {
  it('pages with the bot\'s cursor, keeps the cursor for the next run, and stores each row with its tier', async () => {
    const f = fetcher((i) => (i === 0
      ? reply(200, page({ cursor: 'h1.P1', more: true, fights: [gFight(1), gFight(2, { tier: 'partial', basis: 'single', uploaders_count: 1 })],
        kills: [{ encounter_id: EID(1), npc_id: 2231, npc: 'Corvale the Pale', at: iso(T0 + 6 * HOUR), tier: 'certain' }],
        loot: [{ id: 7, raid_id: 50, item: 'Pale Crown', character: 'Aldenmar', dkp: 20, at: iso(T0), tier: 'certain' }],
        pop_flags: [{ id: 3, character: 'Aldenmar', flag_key: 'hedge', zone: 'pofire', stage: 'done', earned_at: iso(T0), tier: 'certain' }],
        attendance: { summary: [{ main: 'Aldenmar', ra_30d: 0.9, ra_90d: 0.8, ra_lifetime: 0.7, raids_attended: 40, raids_total: 57, tier: 'certain' }],
          ticks: [{ tick_id: 900, raid_id: 50, character: 'Aldenmar', at: iso(T0), value: 1, tier: 'certain' }] } }))
      : reply(200, page({ cursor: 'h1.P2', more: false, fights: [gFight(3, { self_uploaded: true, basis: 'self', uploaders_count: 1 })] }))));
    expect(await sync(f)).toEqual({ status: 'ok' });
    expect(f.calls).toHaveLength(2);
    expect(f.calls[0].url).toBe('https://bot.example/api/agent/my-history?limit=300');
    expect(f.calls[1].url).toBe('https://bot.example/api/agent/my-history?limit=300&since=h1.P1');
    expect(f.calls[0].init.headers.Authorization).toBe('Bearer member-token');
    const rows = agent._myHistoryRows(store);
    expect(rows.fights.map(r => [r.encounter_id, r.tier]).sort()).toEqual([[EID(1), 'solid'], [EID(2), 'partial'], [EID(3), 'solid']]);
    expect(rows.kills).toHaveLength(1); expect(rows.loot).toHaveLength(1); expect(rows.flags).toHaveLength(1);
    expect(rows.ticks).toHaveLength(1); expect(rows.summary).toHaveLength(1);
    expect(store.get(agent.LOCAL_HUB_STATE_KIND, 'my_history')).toEqual({ cursor: 'h1.P2' });
    // the next run starts at the stored cursor, and asks nothing more for hours
    const g = fetcher(() => reply(200, page({ cursor: 'h1.P2' })));
    await sync(g, { now: T0 + 4 * HOUR + MIN, force: false });
    expect(g.calls[0].url).toBe('https://bot.example/api/agent/my-history?limit=300&since=h1.P2');
    await sync(g, { now: T0 + 4 * HOUR + 2 * MIN });
    expect(g.calls).toHaveLength(1);
  });

  it('keeps only the allow-listed fields, and an unknown tier reads as the least sure one', () => {
    const c = agent._myHistoryClean('fights', { ...gFight(1), uploader_id: 'u-x', discord_id: 'u-y', tier: 'bogus' });
    expect(Object.keys(c.rec).sort()).toEqual(['basis', 'character', 'damage', 'dps', 'duration', 'encounter_id', 'kill', 'npc', 'self_uploaded', 't', 'tier', 'uploaders_count', 'started_at'].sort());
    expect(c.rec.tier).toBe('partial');
    expect(agent._myHistoryClean('fights', { encounter_id: 'x' })).toBeNull();
  });

  it('a 404 (an older bot) backs off for hours and logs nothing; 403 the same; a bad cursor starts over', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {}), warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const f = fetcher(() => reply(404, { error: 'not found' }));
    expect(await sync(f)).toEqual({ status: 'not_deployed' });
    await sync(f, { now: T0 + 5 * HOUR });
    expect(f.calls).toHaveLength(1);
    await sync(f, { now: T0 + 6 * HOUR + MIN });
    expect(f.calls).toHaveLength(2);
    agent._myHistoryResetForTest();
    expect(await sync(fetcher(() => reply(403, {})))).toEqual({ status: 'not_member' });
    expect([log, warn, err].map(s => s.mock.calls.length)).toEqual([0, 0, 0]);
    log.mockRestore(); warn.mockRestore(); err.mockRestore();
    agent._myHistoryResetForTest();
    store.put(agent.LOCAL_HUB_STATE_KIND, 'my_history', { cursor: 'h1.stale' });
    expect(await sync(fetcher(() => reply(400, { error: 'bad request' })))).toEqual({ status: 'unavailable' });
    expect(store.get(agent.LOCAL_HUB_STATE_KIND, 'my_history')).toEqual({ cursor: '' });
  });

  it('a PC with no token, no bot address or a dry run asks nothing; a 5xx or a thrown fetch retries in minutes', async () => {
    for (const opts of [null, { token: '', botUrl: OPTS.botUrl }, { ...OPTS, dryRun: true }]) {
      const f = fetcher(() => reply(200, page()));
      expect(await agent._myHistorySync({ store, opts, fetch: f, now: T0 })).toEqual({ status: 'local_only' });
      expect(f.calls).toHaveLength(0);
    }
    const f = fetcher(() => { throw new Error('offline'); });
    expect(await sync(f)).toEqual({ status: 'unavailable' });
    await sync(f, { now: T0 + 16 * MIN });
    expect(f.calls).toHaveLength(2);
  });

  it('the sync block uploads nothing and the labels say what the tier means', () => {
    const src = readSource(AGENT_INDEX);
    const block = stripJs(src.slice(src.indexOf('const MY_HISTORY_KIND'), src.indexOf('// ---- this PC\'s own fights ----')));
    expect(block).not.toMatch(/enqueueUpload|method:\s*'(POST|PUT)'/);
    expect(agent._myHistoryLabel({ tier: 'certain' })).toBe('confirmed record');
    expect(agent._myHistoryLabel({ tier: 'solid', self_uploaded: true, uploaders_count: 1 })).toBe('you uploaded');
    expect(agent._myHistoryLabel({ tier: 'solid', uploaders_count: 3 })).toBe('seen by 3 raiders');
    expect(agent._myHistoryLabel({ tier: 'partial', uploaders_count: 1 })).toMatch(/one raider.s log — may be partial/);
  });
});

describe('My fights: merged with what this PC recorded', () => {
  const localFight = (start) => agent._setMyFightsForTest([{ t: iso(start), end: iso(start + 180_000), mob: 'Corvale_the_Pale', zone: 'Plane of Fear', char: 'Aldenmar', dmg: 91_111, dur: 180, dps: 506, boss: true }]);
  const put = (...rows) => agent._myHistoryApply(store, page({ fights: rows }));

  it('the same fight in both is ONE fight: the local numbers win and the guild row\'s tier rides along', () => {
    const start = T0 + 6 * HOUR;
    localFight(start + 4000);
    put(gFight(1, { self_uploaded: true, basis: 'self', uploaders_count: 1 }));
    const fights = agent._localFights(store);
    expect(fights).toHaveLength(1);
    expect(fights[0].mine).toEqual([{ char: 'Aldenmar', dmg: 91_111, dps: 506.2 }]);          // not the guild's 90,000
    expect(fights[0].history).toMatchObject({ tier: 'solid', self_uploaded: true });
    expect(fights[0].guildOnly).toBeUndefined();
  });

  it('a fight only the guild\'s record has is listed on its own, own row only, with its tier; a partial one is labelled', async () => {
    put(gFight(1), gFight(2, { tier: 'partial', basis: 'single', uploaders_count: 1, damage: 40_000, dps: 222 }));
    const out = await agent._localParsesAnswer('/api/local/parses', { store, opts: null });
    expect(out.body.total).toBe(2);
    const [newer, older] = out.body.fights;
    expect(older.history).toMatchObject({ tier: 'solid', guild_only: true, label: 'seen by 2 raiders' });
    expect(newer.history).toMatchObject({ tier: 'partial', guild_only: true });
    expect(newer.history.label).toMatch(/may be partial/);
    expect(newer).toMatchObject({ dmg: 40_000, dps: 222, detail: false });
  });

  it('two characters of the player in one guild-only fight are one fight with two own rows', () => {
    put(gFight(1), gFight(1, { character: 'Brackwyn', damage: 5000, dps: 28 }));
    const fights = agent._localFights(store);
    expect(fights).toHaveLength(1);
    expect(fights[0].mine.map(m => m.char).sort()).toEqual(['Aldenmar', 'Brackwyn']);
  });

  it('a fight with no guild row has no tier field at all', async () => {
    localFight(T0);
    const out = await agent._localParsesAnswer('/api/local/parses', { store, opts: null });
    expect(out.body.fights[0].history).toBeUndefined();
  });
});

describe('the recap counts certain + solid only', () => {
  const L = (y, mo, d, h = 20, mi = 30) => new Date(y, mo - 1, d, h, mi, 0).getTime();
  const NOW = L(2026, 12, 2, 12, 0);
  const local = (boss, start, dps = 150) => ({ v: 1, id: boss + start, character: 'Halric', boss, zone: 'Plane of Water', start, end: start + 5 * MIN, durationS: 300, killed: true, catalogBoss: true, named: true,
    players: [{ name: 'Halric', dmg: dps * 300, hits: 100, dps }], deaths: [] });
  const guild = (boss, start, o = {}) => ({ t: 'fight', encounter_id: boss + start, npc: boss, started_at: iso(start), duration: 300, kill: true, character: 'Halric', damage: 60_000, dps: 200,
    uploaders_count: 2, self_uploaded: false, tier: 'solid', basis: 'multi', ...o });
  const A = 'Coirnav the Avatar of Water', B = 'Xegony the Queen of Air', C = 'Agnarr the Storm Lord';
  const sun = L(2026, 11, 29, 20, 30);
  const recap = (data) => agent._recapFrom({ fights: [], sessions: [], deaths: [], loot: [], visits: [], flags: [], myFights: [], guildFights: [], ...data }, { now: NOW, days: 30 });

  it('a solid guild row adds a kill, a duplicate of a local fight adds none, a partial row adds none and is counted apart', () => {
    const r = recap({
      fights: [local(A, sun)],
      guildFights: [guild(A, sun + 20_000), guild(B, sun + 60 * MIN), guild(C, sun + 120 * MIN, { tier: 'partial', basis: 'single', uploaders_count: 1 })],
    });
    expect(r.kills).toBe(2);                                     // A (once) and B; C is partial
    expect(r.bosses).toBe(2);
    expect(r.guild).toEqual({ counted: 1, partial: { fights: 1, kills: 1 } });
    expect(r.hasHistory).toBe(true);
  });

  it('the same fight on this PC and in the guild record: the local DPS stays, even when the guild row says more', () => {
    const r = recap({ fights: [local(A, sun, 150)], guildFights: [guild(A, sun + 20_000, { dps: 400 })] });
    expect(r.best).toMatchObject({ dps: 150 });
    expect(r.kills).toBe(1);
    expect(r.guild).toBeNull();
  });

  it('a partial row never lifts a best DPS', () => {
    const r = recap({ fights: [local(A, sun, 150)], guildFights: [guild(A, sun + 3 * HOUR, { tier: 'partial', basis: 'single', uploaders_count: 1, dps: 900 })] });
    expect(r.best).toMatchObject({ dps: 150 });
    expect(r.kills).toBe(1);
  });

  it('a partial row of an EARLIER kill blocks a "first kill" claim; without it the claim stands', () => {
    const sep = L(2026, 9, 2, 21, 0);
    const base = { fights: [local(A, sep), local(B, sun)] };
    const claim = (extra) => recap({ ...base, ...extra }).highlights.some(h => h.kind === 'first_kill' && h.boss === B);
    expect(claim({ guildFights: [] })).toBe(true);
    expect(claim({ guildFights: [guild(B, L(2026, 10, 1, 21, 0), { tier: 'partial', basis: 'single', uploaders_count: 1 })] })).toBe(false);
  });

  it('a partial row with a higher DPS earlier blocks a "new best" record', () => {
    const sep = L(2026, 9, 2, 21, 0);
    const base = { fights: [local(A, sep, 100), local(A, sun, 200)] };
    const rec = (extra) => recap({ ...base, ...extra }).highlights.find(h => h.kind === 'best').record;
    expect(rec({ guildFights: [] })).toBe(true);
    expect(rec({ guildFights: [guild(A, L(2026, 10, 5, 21, 0), { tier: 'partial', basis: 'single', uploaders_count: 1, dps: 400 })] })).toBe(false);
  });

  it('confirmed PoP flags from the guild join the recap once per flag; no guild rows leaves the answer unchanged', async () => {
    agent._myHistoryApply(store, page({ pop_flags: [{ id: 1, character: 'Halric', flag_key: 'bastion_of_thunder', zone: 'pothunder', stage: 'done', earned_at: iso(NOW - 2 * 86400_000) }] }));
    const out = agent._recapAnswer('recap', 30, store, NOW);
    expect(out.highlights.map(h => h.kind)).toContain('flag');
    expect(recap({}).guild).toBeNull();
  });
});

describe('the dashboard card', () => {
  it('words the guild note from the recap and says partial rows are not counted', () => {
    const html = fs.readFileSync(path.join(path.dirname(AGENT_INDEX), 'dashboard.html'), 'utf8');
    const note = stripJs(html.slice(html.indexOf('function wpFpGuildNote'), html.indexOf('// The recap card.')));
    expect(note).toMatch(/not counted, may be partial/);
    expect(note).toMatch(/you uploaded them, or 2\+ raiders saw them/);
    expect(html).toMatch(/\+ wpFpGuildNote\(r\.guild\)/);
  });
});
