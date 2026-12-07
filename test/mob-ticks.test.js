// test/mob-ticks.test.js — POST/GET /api/agent/mob-ticks (the raid's shared 6-second mob tick phases; the guild lead,
// 2026-12-07: "it gives us a common pulse on mobs as well to work together").
//
// utils/mobTicks.js runs for real against an in-memory stand-in for the supabase client (mob_ticks, mob_tick_copies), and the
// two route handlers are sliced out of the real index.js and run. Mob names and the copy token are invented.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { readSource, sliceBlock, stripJs, BOT_INDEX } from './_source-slice.js';

const require_ = createRequire(import.meta.url);
const mt = require_('../utils/mobTicks.js');

const T0 = Date.parse('2026-12-07T01:30:00Z');
const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
const ZONE = 'poearthb';
const INST = '10.9.8.7:5998';   // an invented token: the module must never let it out
const IK = mt.instKey(INST);

// Two tables with the filters the module uses (eq, gte, lt, in); `fail` makes calls fail the way a dead database does.
function fakeSupabase() {
  const tables = { mob_ticks: [], mob_tick_copies: [] };
  const log = { selects: [], upserts: [], dels: [] };
  const sb = {
    log, tables, fail: { select: false, upsert: false }, enabled: true,
    isEnabled: () => sb.enabled,
    guildId: () => 'wolfpack',
    match(row, qs) {
      const p = new URLSearchParams(qs);
      for (const [k, v] of p) {
        if (['select', 'limit', 'order'].includes(k)) continue;
        if (v.startsWith('eq.')) { if (String(row[k]) !== v.slice(3)) return false; }
        else if (v.startsWith('gte.')) { if (!(row[k] >= v.slice(4))) return false; }
        else if (v.startsWith('lt.')) { if (!(row[k] < v.slice(3))) return false; }
        else if (v.startsWith('in.')) {
          const keys = [...v.slice(3).matchAll(/"((?:\\.|[^"\\])*)"/g)].map(m => m[1].replace(/\\(.)/g, '$1'));
          if (!keys.includes(row[k])) return false;
        } else throw new Error('fake does not know ' + k + '=' + v);
      }
      return true;
    },
    async select(table, qs) {
      log.selects.push({ table, qs });
      if (sb.fail.select) return null;
      return sb.tables[table].filter(r => sb.match(r, qs)).map(r => ({ ...r }));
    },
    async upsert(table, rows, onConflict, opts) {
      log.upserts.push({ table, rows: JSON.parse(JSON.stringify(rows)), onConflict, opts });
      if (sb.fail.upsert) return null;
      const cols = onConflict.split(',');
      for (const r of rows) {
        const i = sb.tables[table].findIndex(x => cols.every(c => x[c] === r[c]));
        if (i >= 0) sb.tables[table][i] = { ...sb.tables[table][i], ...r }; else sb.tables[table].push({ ...r });
      }
      return true;
    },
    async del(table, qs) {
      log.dels.push({ table, qs });
      sb.tables[table] = sb.tables[table].filter(r => !sb.match(r, qs));
      return null;
    },
  };
  return sb;
}

const tick = (over = {}) => ({ name: 'A Shik`nar Forager', spawn_id: 412, at: T0 - 5000, half: 300, n: 4, src: 'dot', ...over });
const norm = (t, now = T0) => mt.validatePost({ zone: ZONE, inst: INST, ticks: [t] }, now).ticks[0];
const post = (store, ticks, now = T0, extra = {}) => {
  const v = mt.validatePost({ zone: ZONE, inst: INST, ticks, ...extra }, now);
  return store.post(v.zone, v.inst, v.copySeenAt, v.ticks, 'u1', now);
};
const live = (store, now = T0) => store.get(ZONE, IK, now);

let store, sb;
beforeEach(() => { sb = fakeSupabase(); store = mt.create({ supabase: sb, flushMs: 5, now: () => T0 }); });
afterEach(() => { store.reset(); vi.useRealTimers(); });

describe('validatePost', () => {
  it('keys a tick by spawn id when it has one, else by lowercased name, and keeps both', () => {
    const a = norm(tick());
    expect(a).toMatchObject({ key: 'id:412', spawn_id: 412, name: 'a shik`nar forager', at: T0 - 5000, half: 300, n: 4, src: 'dot', dead: false });
    expect(norm(tick({ spawn_id: 0 }))).toMatchObject({ key: 'n:a shik`nar forager', spawn_id: null });
    expect(norm(tick({ spawn_id: undefined }))).toMatchObject({ key: 'n:a shik`nar forager' });
  });

  it('a bad body, zone, copy token or ticks list is an error; a bad tick is only skipped', () => {
    expect(mt.validatePost(null, T0).error).toBeTruthy();
    expect(mt.validatePost({ zone: 'No Way!', ticks: [] }, T0).error).toBe('invalid zone');
    expect(mt.validatePost({ zone: ZONE, inst: 'has space', ticks: [] }, T0).error).toBe('invalid inst');
    expect(mt.validatePost({ zone: ZONE, inst: 'x'.repeat(65), ticks: [] }, T0).error).toBe('invalid inst');
    expect(mt.validatePost({ zone: ZONE, ticks: 'x' }, T0).error).toBeTruthy();
    expect(mt.validatePost({ zone: ZONE, ticks: new Array(101).fill(tick()) }, T0).error).toBe('too many ticks');
    expect(mt.validatePost({ zone: ZONE, ticks: new Array(100).fill(tick()) }, T0).ticks).toHaveLength(100);
    const bad = [tick({ name: '' }), tick({ name: 'x'.repeat(65) }), tick({ at: T0 - 8 * DAY }), tick({ at: T0 + 2 * MIN }), tick({ half: 3001 }),
      tick({ half: -1 }), tick({ n: 0 }), tick({ n: 10001 }), tick({ src: 'guess' }), tick({ at: 'now' }), tick({ name: 'Corvale', spawn_id: 7 })];
    const v = mt.validatePost({ zone: ZONE, inst: INST, ticks: bad }, T0);
    expect(v.ticks.map(t => t.name)).toEqual(['corvale']);
  });

  it('no copy token means the per-zone key space; the token is hashed, never kept', () => {
    expect(mt.validatePost({ zone: ZONE, ticks: [] }, T0).inst).toBe('');
    expect(mt.validatePost({ zone: ZONE, inst: null, ticks: [] }, T0).inst).toBe('');
    expect(IK).toMatch(/^[0-9a-f]{24}$/);
    expect(IK).not.toContain('10.9.8.7');
  });

  it('copy_seen_at must be a sane time; a dead tick needs only a name', () => {
    expect(mt.validatePost({ zone: ZONE, ticks: [], copy_seen_at: T0 - MIN }, T0).copySeenAt).toBe(T0 - MIN);
    expect(mt.validatePost({ zone: ZONE, ticks: [], copy_seen_at: T0 - 9 * DAY }, T0).copySeenAt).toBeNull();
    expect(norm({ name: 'Corvale', spawn_id: 9, dead: true })).toEqual({ key: 'id:9', spawn_id: 9, name: 'corvale', dead: true });
  });
});

describe('merge rule', () => {
  const m = (cur, over, now = T0) => mt.mergeTick(cur, norm(tick(over), now), now, 'u1');
  const base = () => m(undefined, {});

  it('the more precise observation (smaller half) wins; a less precise one only adds to n', () => {
    const a = base();
    const worse = m(a, { half: 600, at: T0 - 1000, n: 9 });
    expect(worse).toMatchObject({ at: T0 - 5000, half: 300, n: 9 });
    const better = m(a, { half: 150, at: T0 - 2000, n: 2 });
    expect(better).toMatchObject({ at: T0 - 2000, half: 150, n: 4 });
  });

  it('equal precision: the newer at wins', () => {
    const a = base();
    expect(m(a, { at: T0 - 1000 }).at).toBe(T0 - 1000);
    expect(m(a, { at: T0 - 9000 }).at).toBe(T0 - 5000);
  });

  it('a stored row older than 30 minutes loses to anything, even a less precise tick (the copy may have re-phased)', () => {
    const a = base();
    const later = T0 + 31 * MIN;
    const b = m(a, { half: 900, at: later - 2000, n: 1, src: 'break' }, later);
    expect(b).toMatchObject({ at: later - 2000, half: 900, src: 'break', updated_at: later });
    const fresh = m(a, { half: 900, at: T0 + 20 * MIN }, T0 + 20 * MIN);
    expect(fresh).toMatchObject({ at: T0 - 5000, half: 300 });
  });

  it('n is the larger of the two, and a tie does not rewrite the row', () => {
    const a = base();
    expect(m(a, { half: 900, n: 2 })).toBe(a);
  });

  it('does not edit what it was given', () => {
    const a = base();
    const frozen = JSON.stringify(a);
    m(a, { half: 100 });
    expect(JSON.stringify(a)).toBe(frozen);
  });
});

describe('the store: memory, GET, dead', () => {
  it('serves what was posted in its public shape, and the earliest copy_first_seen', async () => {
    const r = await post(store, [tick(), tick({ spawn_id: 0, name: 'Corvale' })], T0, { copy_seen_at: T0 - 10 * MIN });
    expect(r).toEqual({ stored: 2, live: 2 });
    await post(store, [], T0, { copy_seen_at: T0 - 20 * MIN });
    await post(store, [], T0, { copy_seen_at: T0 - 5 * MIN });
    const g = await live(store);
    expect(g.copy_first_seen).toBe(T0 - 20 * MIN);
    expect(g.ticks).toHaveLength(2);
    expect(Object.keys(g.ticks[0]).sort()).toEqual(['at', 'half', 'n', 'name', 'spawn_id', 'src', 'updated_at']);
    expect(g.ticks.find(t => t.spawn_id === 412)).toMatchObject({ name: 'a shik`nar forager', half: 300, n: 4, src: 'dot', updated_at: T0 });
  });

  it('GET returns only rows updated in the last 30 minutes', async () => {
    await post(store, [tick()], T0);
    await post(store, [tick({ spawn_id: 0, name: 'Corvale', at: T0 + 25 * MIN - 1000 })], T0 + 25 * MIN);
    expect((await live(store, T0 + 29 * MIN)).ticks.map(t => t.name)).toEqual(['a shik`nar forager', 'corvale']);
    expect((await live(store, T0 + 31 * MIN)).ticks.map(t => t.name)).toEqual(['corvale']);
    expect((await live(store, T0 + 56 * MIN)).ticks).toEqual([]);
  });

  it('a spawn id and a name are separate keys; another zone or copy never reads them', async () => {
    await post(store, [tick()]);
    expect((await store.get('poairb', IK, T0)).ticks).toEqual([]);
    expect((await store.get(ZONE, mt.instKey('10.9.8.7:5999'), T0)).ticks).toEqual([]);
    expect((await store.get(ZONE, '', T0)).ticks).toEqual([]);
  });

  it('dead deletes the row in memory; the mob\'s next spawn starts clean', async () => {
    await post(store, [tick()]);
    await post(store, [{ name: 'A Shik`nar Forager', spawn_id: 412, dead: true }]);
    expect((await live(store)).ticks).toEqual([]);
    await post(store, [tick({ half: 900, n: 1 })]);
    expect((await live(store)).ticks[0]).toMatchObject({ half: 900, n: 1 });
  });

  it('dead deletes the stored row too, and a dead for a row that was never in memory still reaches the database', async () => {
    await post(store, [tick(), tick({ spawn_id: 0, name: 'Corvale' })]);
    await store.flushAll();
    expect(sb.tables.mob_ticks.map(r => r.key).sort()).toEqual(['id:412', 'n:corvale']);
    await post(store, [{ name: 'corvale', dead: true }]);
    await store.flushAll();
    expect(sb.tables.mob_ticks.map(r => r.key)).toEqual(['id:412']);
    store.reset();
    const fresh = mt.create({ supabase: sb, flushMs: 5, now: () => T0 });
    await fresh.post(ZONE, IK, null, [norm({ name: 'A Shik`nar Forager', spawn_id: 412, dead: true })], 'u1', T0);
    await fresh.flushAll();
    expect(sb.tables.mob_ticks).toEqual([]);
    fresh.reset();
  });

  it('a delete then a new tick for the same key in one batch leaves the new row in the database', async () => {
    await post(store, [tick()]);
    await store.flushAll();
    await post(store, [{ name: 'A Shik`nar Forager', spawn_id: 412, dead: true }]);
    await post(store, [tick({ half: 700, at: T0 - 100 })]);
    await store.flushAll();
    expect(sb.tables.mob_ticks).toHaveLength(1);
    expect(sb.tables.mob_ticks[0]).toMatchObject({ key: 'id:412', half_ms: 700 });
  });

  it('is bounded: 500 rows a copy (the newest kept), 64 copies (the oldest idle one goes)', async () => {
    const ticks = [];
    for (let i = 1; i <= 560; i++) ticks.push(tick({ spawn_id: i, name: 'mob ' + i, at: T0 - 1000 }));
    for (let i = 0; i < 560; i += 100) await post(store, ticks.slice(i, i + 100), T0 + i);
    await store.flushAll();
    const g = await live(store, T0 + 600);
    expect(g.ticks).toHaveLength(500);
    expect(g.ticks.some(t => t.spawn_id === 1)).toBe(false);
    expect(g.ticks.some(t => t.spawn_id === 560)).toBe(true);
    for (let i = 0; i < 70; i++) { await store.flushAll(); await store.post('zone' + (i < 10 ? '0' : '') + i, '', null, [norm(tick())], 'u1', T0 + i); }
    await store.flushAll();
    expect(store._copies.size).toBeLessThanOrEqual(64);
  });

  it('a full table of copies that all hold unwritten rows answers null (the route says try again)', async () => {
    sb.fail.upsert = true;
    for (let i = 0; i < 64; i++) await store.post('zone' + (i < 10 ? '0' : '') + i, '', null, [norm(tick())], 'u1', T0 + i);
    expect(await store.post('zonexx', '', null, [norm(tick())], 'u1', T0 + 99)).toBeNull();
  });
});

describe('persistence through the database', () => {
  it('writes through in one batch: five posts are one upsert to mob_ticks and one to mob_tick_copies', async () => {
    vi.useFakeTimers({ now: T0 });
    for (let i = 0; i < 5; i++) await post(store, [tick({ spawn_id: 30 + i, name: 'mob' + i })], T0, { copy_seen_at: T0 - MIN });
    expect(sb.log.upserts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(50);
    const up = sb.log.upserts.filter(u => u.table === 'mob_ticks');
    expect(up).toHaveLength(1);
    expect(up[0].onConflict).toBe('guild_id,zone,inst,key');
    expect(up[0].rows.map(r => r.key)).toEqual(['id:30', 'id:31', 'id:32', 'id:33', 'id:34']);
    expect(up[0].rows[0]).toMatchObject({ guild_id: 'wolfpack', zone: ZONE, inst: IK, spawn_id: 30, name: 'mob0', half_ms: 300, n: 4, src: 'dot', observed_by: 'u1' });
    expect(up[0].rows[0].tick_at).toBe(new Date(T0 - 5000).toISOString());
    const cp = sb.log.upserts.filter(u => u.table === 'mob_tick_copies');
    expect(cp).toHaveLength(1);
    expect(cp[0].onConflict).toBe('guild_id,zone,inst');
    expect(cp[0].rows[0]).toMatchObject({ zone: ZONE, inst: IK, first_seen_at: new Date(T0 - MIN).toISOString() });
  });

  it('a restart keeps it: a fresh store reads the copy back once, with its first-seen', async () => {
    await post(store, [tick(), tick({ spawn_id: 0, name: 'Corvale', half: 500 })], T0, { copy_seen_at: T0 - 9 * MIN });
    await store.flushAll();
    store.reset();
    const fresh = mt.create({ supabase: sb, flushMs: 5, now: () => T0 + MIN });
    const g = await fresh.get(ZONE, IK, T0 + MIN);
    expect(g.ticks.map(t => [t.name, t.half, t.n])).toEqual([['a shik`nar forager', 300, 4], ['corvale', 500, 4]]);
    expect(g.copy_first_seen).toBe(T0 - 9 * MIN);
    await fresh.get(ZONE, IK, T0 + 2 * MIN);
    expect(sb.log.selects.filter(s => s.table === 'mob_ticks')).toHaveLength(2);   // one read per store, never one per GET
    expect(sb.log.selects.find(s => s.qs.includes('updated_at=gte.'))).toBeTruthy();
    fresh.reset();
  });

  it('a post after a restart merges onto what was stored: a stored more-precise tick is not overwritten by a worse one', async () => {
    await post(store, [tick({ half: 150 })]);
    await store.flushAll();
    store.reset();
    const fresh = mt.create({ supabase: sb, flushMs: 5, now: () => T0 + MIN });
    const v = mt.validatePost({ zone: ZONE, inst: INST, ticks: [tick({ half: 800, at: T0 })] }, T0 + MIN);
    await fresh.post(v.zone, v.inst, null, v.ticks, 'u2', T0 + MIN);
    expect((await fresh.get(ZONE, IK, T0 + MIN)).ticks[0]).toMatchObject({ half: 150 });
    fresh.reset();
  });

  it('a failed read keeps serving from memory and never writes the copy it did not read', async () => {
    await post(store, [tick({ half: 150 })]);
    await store.flushAll();
    store.reset();
    const before = JSON.stringify(sb.tables);
    sb.fail.select = true;
    const fresh = mt.create({ supabase: sb, flushMs: 5, now: () => T0 + MIN });
    const v = mt.validatePost({ zone: ZONE, inst: INST, ticks: [tick({ half: 800 })] }, T0 + MIN);
    const r = await fresh.post(v.zone, v.inst, null, v.ticks, 'u2', T0 + MIN);
    expect(r.stored).toBe(1);
    const upsBefore = sb.log.upserts.length;
    expect(await fresh.flushAll()).toBeUndefined();
    expect(sb.log.upserts.length).toBe(upsBefore);
    expect(JSON.stringify(sb.tables)).toBe(before);
    sb.fail.select = false;
    await fresh.flushAll();
    expect(sb.tables.mob_ticks[0]).toMatchObject({ half_ms: 150 });   // the stored precise tick came back under memory's worse one
    fresh.reset();
  });

  it('a failed write is retried and logs once on stdout, never as an error line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await post(store, [tick()]);
    sb.fail.upsert = true;
    await store.flushAll(); await store.flushAll();
    expect(log).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
    sb.fail.upsert = false;
    await store.flushAll();
    expect(sb.tables.mob_ticks).toHaveLength(1);
    log.mockRestore(); warn.mockRestore(); err.mockRestore();
  });

  it('the copy token never reaches the database, a query string or any console line', async () => {
    const all = [];
    const spies = ['log', 'warn', 'error', 'info', 'debug'].map(k => vi.spyOn(console, k).mockImplementation((...a) => all.push(a.join(' '))));
    sb.fail.upsert = true; sb.fail.select = true;
    await post(store, [tick()], T0, { copy_seen_at: T0 - MIN });
    await store.flushAll();
    sb.fail.upsert = false; sb.fail.select = false;
    await store.flushAll();
    await post(store, [{ name: 'A Shik`nar Forager', spawn_id: 412, dead: true }]);
    await store.flushAll();
    await live(store); await store.prune(T0);
    const seen = JSON.stringify([sb.log, sb.tables]) + all.join('\n');
    expect(seen).not.toContain('10.9.8.7');
    expect(seen).not.toContain('5998');
    expect(all.join('\n')).not.toContain(IK);
    spies.forEach(s => s.mockRestore());
  });

  it('with the database off, memory still serves the zone and nothing is written', async () => {
    sb.enabled = false;
    await post(store, [tick()]);
    expect((await live(store)).ticks).toHaveLength(1);
    await store.flushAll();
    expect(sb.log.upserts).toHaveLength(0);
    expect(await store.prune(T0)).toBe(false);
  });
});

describe('retention (7 days)', () => {
  it('prune deletes rows older than 7 days and copies not seen for 7 days, and keeps the rest', async () => {
    const iso = (ms) => new Date(ms).toISOString();
    sb.tables.mob_ticks.push(
      { guild_id: 'wolfpack', zone: ZONE, inst: IK, key: 'id:1', updated_at: iso(T0 - 7 * DAY - MIN) },
      { guild_id: 'wolfpack', zone: ZONE, inst: IK, key: 'id:2', updated_at: iso(T0 - 6 * DAY) },
      { guild_id: 'other', zone: 'poairb', inst: '', key: 'n:x', updated_at: iso(T0 - 20 * DAY) });
    sb.tables.mob_tick_copies.push(
      { guild_id: 'wolfpack', zone: ZONE, inst: IK, last_seen_at: iso(T0 - 8 * DAY) },
      { guild_id: 'wolfpack', zone: 'poairb', inst: '', last_seen_at: iso(T0 - DAY) });
    expect(await store.prune(T0)).toBe(true);
    expect(sb.tables.mob_ticks.map(r => r.key)).toEqual(['id:2']);
    expect(sb.tables.mob_tick_copies.map(r => r.zone)).toEqual(['poairb']);
  });

  it('prune also drops week-old rows from memory, and is never called by post or get', async () => {
    await post(store, [tick()]);
    const dels = sb.log.dels.length;
    await live(store, T0 + MIN); await post(store, [tick({ half: 100 })], T0 + MIN);
    expect(sb.log.dels.length).toBe(dels);
    await store.prune(T0 + 8 * DAY);
    expect([...store._copies.values()][0].rows.size).toBe(0);
  });
});

describe('the HTTP handlers in index.js', () => {
  const src = readSource(BOT_INDEX);
  const block = sliceBlock(src, 'async function _handleAgentMobTicksPost(', '// GET /api/agent/replay-window');
  function build(identity = { discord_id: 'u1' }, body = null) {
    const mimicLink = { requireAgentAuth: async () => identity };
    const _ptsJson = (res, code, obj) => { res.code = code; res.json = obj; };
    const _ptsReadBody = async () => (body === 'tooBig' ? { tooBig: true } : { text: typeof body === 'string' ? body : JSON.stringify(body) });
    const req_ = (p) => (p === './utils/mobTicks' ? { ...mt, instance: () => store } : null);
    return new Function('mimicLink', '_ptsJson', '_ptsReadBody', 'require', 'URL', block + '\nreturn { post: _handleAgentMobTicksPost, get: _handleAgentMobTicksGet };')(mimicLink, _ptsJson, _ptsReadBody, req_, URL);
  }

  it('POST 200 { ok, stored, live } then GET returns the rows for that zone copy', async () => {
    const h = build(undefined, { zone: ZONE, inst: INST, copy_seen_at: Date.now() - 1000, ticks: [tick({ at: Date.now() - 4000 })] });
    const a = {}; await h.post({ url: '/api/agent/mob-ticks' }, a);
    expect(a.code).toBe(200);
    expect(a.json).toEqual({ ok: true, stored: 1, live: 1 });
    const b = {}; await h.get({ url: `/api/agent/mob-ticks?zone=poearthb&inst=${encodeURIComponent(INST)}` }, b);
    expect(b.code).toBe(200);
    expect(b.json).toMatchObject({ ok: true, copy_first_seen: expect.any(Number) });
    expect(b.json.ticks.map(t => t.spawn_id)).toEqual([412]);
    expect(JSON.stringify(b.json)).not.toContain('10.9.8.7');
    const c = {}; await h.get({ url: '/api/agent/mob-ticks?zone=poearthb&inst=' }, c);
    expect(c.json.ticks).toEqual([]);   // an empty inst is the per-zone key space, not the copy above
    expect((await store.get(ZONE, IK, Date.now())).ticks[0].by).toBeUndefined();
    expect([...store._copies.values()][0].rows.get('id:412').by).toBe('u1');
  });

  it('400 for bad json, a bad zone or copy token on either verb, or a bad body; 413 for a body too big', async () => {
    const bad = {}; await build(undefined, '{nope').post({ url: '/x' }, bad); expect(bad.code).toBe(400);
    const noZone = {}; await build(undefined, { ticks: [] }).post({ url: '/x' }, noZone); expect(noZone.code).toBe(400);
    const badInst = {}; await build(undefined, { zone: ZONE, inst: 'a b', ticks: [] }).post({ url: '/x' }, badInst); expect(badInst.code).toBe(400);
    const getBad = {}; await build().get({ url: '/api/agent/mob-ticks?zone=NO!' }, getBad); expect(getBad.code).toBe(400);
    const getNone = {}; await build().get({ url: '/api/agent/mob-ticks' }, getNone); expect(getNone.code).toBe(400);
    const getInst = {}; await build().get({ url: '/api/agent/mob-ticks?zone=poearthb&inst=a%20b' }, getInst); expect(getInst.code).toBe(400);
    const big = {}; await build(undefined, 'tooBig').post({ url: '/x' }, big); expect(big.code).toBe(413);
  });

  it('an unauthenticated caller gets nothing and nothing is stored or read', async () => {
    const h = build(null, { zone: ZONE, inst: INST, ticks: [tick({ at: Date.now() })] });
    const a = {}; await h.post({ url: '/x' }, a);
    const b = {}; await h.get({ url: '/api/agent/mob-ticks?zone=poearthb' }, b);
    expect(a.code).toBeUndefined();
    expect(b.code).toBeUndefined();
    expect(store._copies.size).toBe(0);
    expect(sb.log.selects).toHaveLength(0);
  });
});

describe('shed + budget registration (real index.js)', () => {
  const src = readSource(BOT_INDEX);
  const gate = sliceBlock(src, 'const _SHED_KINDS = new Set([', '// ── Per-uploader admission-control budgets');
  const budgets = sliceBlock(src, 'const _BUDGET_DEFAULTS = {', '\n};');
  const { _isShedded, _SHED_KINDS, _SHED_NEVER, setTune } = new Function(`
    let __t = {};
    function setTune(t) { __t = t; }
    async function _overlayTuningMap() { return __t; }
    ${gate}
    return { _isShedded, _SHED_KINDS, _SHED_NEVER, setTune };`)();
  const BUDGETS = new Function(budgets + '\nreturn _BUDGET_DEFAULTS;')();

  it('mob_ticks is sheddable, never durable, and its flag acks an empty answer', async () => {
    expect(_SHED_KINDS.has('mob_ticks')).toBe(true);
    expect(_SHED_NEVER.has('mob_ticks')).toBe(false);
    setTune({ flag_shed_mob_ticks: 1 });
    const res = { writeHead(c) { this.code = c; }, end(b) { this.body = b; } };
    expect(await _isShedded('mob_ticks', res, { ok: true, shed: true, ticks: [] })).toBe(true);
    expect(res.code).toBe(200);
    expect(JSON.parse(res.body).ticks).toEqual([]);
    setTune({});
    expect(await _isShedded('mob_ticks', { writeHead() {}, end() {} })).toBe(false);
  });

  it('is budgeted as an ephemeral shared GET/POST bucket with headroom over POST 6/min + GET 2/min', () => {
    expect(BUDGETS.mob_ticks).toEqual({ perMin: 30, durable: false, get: true });
  });

  it('the route is wired for both verbs (shed, then budget, then the handler); shutdown flushes it; the midnight chain prunes it', () => {
    const code = stripJs(src);
    expect(code).toMatch(/req\.method === 'GET' \|\| req\.method === 'POST'\) && req\.url\.split\('\?'\)\[0\] === '\/api\/agent\/mob-ticks'\) \{\n\s+if \(await _isShedded\('mob_ticks', res, [^\n]*\) return;\n\s+if \(await _overBudget\('mob_ticks', req, res\)\) return;\n\s+try \{ return await \(req\.method === 'POST' \? _handleAgentMobTicksPost : _handleAgentMobTicksGet\)\(req, res\); \}/);
    expect(code).toMatch(/require\('\.\/utils\/mobTicks'\)\.flushAll\(\)/);
    expect(code).toMatch(/await require\('\.\/utils\/mobTicks'\)\.prune\(\)/);
  });

  it('the module never logs the copy token and keeps nothing in state.json', () => {
    const util = stripJs(readSource(require_.resolve('../utils/mobTicks.js')));
    expect(util).not.toMatch(/state\.json|require\('\.\/state'\)|\.\.\/data\//);
    expect(util.match(/console\.\w+\([^)]*\)/g).join('\n')).not.toMatch(/inst/);
  });
});
