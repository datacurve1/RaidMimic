// test/my-history.test.js — GET /api/agent/my-history, the player's own guild history with a certainty tier on every row.
//
// utils/myHistory.js runs for real against a scripted stand-in for the supabase client (rows are handed back as the
// database would after its filters; the test asserts the filters that were SENT). The route is sliced out of the real
// index.js. Names are invented (Aldenmar, Brackwyn, Corvale ...). Run: npx vitest run test/my-history.test.js

import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { readSource, sliceBlock, stripJs, BOT_INDEX } from './_source-slice.js';

const require_ = createRequire(import.meta.url);
const mh = require_('../utils/myHistory.js');

const NOW = Date.parse('2026-12-06T20:00:00Z');
const ME = 'u-me';
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function world(over = {}) {
  const w = {
    owned: ['Aldenmar', 'Brackwyn', 'Corvale'],
    floor: [
      { character_name: 'Aldenmar', family_key: 'aldenmar', member_since: '2026-03-01T00:00:00+00:00', exclude_from_stats: false },
      { character_name: 'Brackwyn', family_key: 'aldenmar', member_since: '2026-03-01T00:00:00+00:00', exclude_from_stats: true },
      { character_name: 'Corvale', family_key: 'aldenmar', member_since: '2026-06-01T00:00:00+00:00', exclude_from_stats: false },
    ],
    bosses: [{ npc_id: 1001 }],
    encounters: [
      { id: uid(1), npc_id: 1001, started_at: '2026-05-01T01:00:00+00:00', ended_at: '2026-05-01T01:09:00+00:00', duration_sec: 540, is_wipe: false, updated_at: '2026-05-01T02:00:00.000001+00:00',
        eqemu_npc_types: { name: 'Lord_Nagafen' }, encounter_players: [{ character_name: 'Aldenmar', total_damage: 9000, dps: 16, duration_sec: 540 }] },
      { id: uid(2), npc_id: 1001, started_at: '2026-05-02T01:00:00+00:00', ended_at: null, duration_sec: 300, is_wipe: false, updated_at: '2026-05-02T02:00:00.000002+00:00',
        eqemu_npc_types: { name: 'Lord_Nagafen' }, encounter_players: [{ character_name: 'Aldenmar', total_damage: 1000, dps: 3, duration_sec: 300 }] },
      // Corvale joined in June: a May fight carries her row, which must not leave.
      { id: uid(3), npc_id: 1001, started_at: '2026-05-03T01:00:00+00:00', ended_at: '2026-05-03T01:05:00+00:00', duration_sec: 300, is_wipe: false, updated_at: '2026-05-03T02:00:00.000003+00:00',
        eqemu_npc_types: { name: 'Lord_Nagafen' }, encounter_players: [{ character_name: 'Corvale', total_damage: 500, dps: 2, duration_sec: 300 }] },
    ],
    contributions: [
      { id: 'c1', encounter_id: uid(1), uploaded_by_discord_id: ME },
      { id: 'c2', encounter_id: uid(1), uploaded_by_discord_id: 'u-x' },
      { id: 'c3', encounter_id: uid(2), uploaded_by_discord_id: 'u-x' },
      { id: 'c4', encounter_id: uid(2), uploaded_by_discord_id: 'u-y' },
      { id: 'c5', encounter_id: uid(3), uploaded_by_discord_id: 'u-x' },
    ],
    loot: [{ id: 7, raid_id: 50, item_name: 'Sword of Test', character_name: 'Aldenmar', dkp: 20, fetched_at: '2026-05-01T05:00:00.5+00:00' },
           { id: 8, raid_id: 49, item_name: 'Old Cloak', character_name: 'Aldenmar', dkp: 5, fetched_at: '2026-05-01T05:00:00.6+00:00' }],
    raids: [{ raid_id: 50, ts: '2026-05-01T01:00:00+00:00' }, { raid_id: 49, ts: '2026-02-01T01:00:00+00:00' }],
    flags: [{ id: 3, character: 'Aldenmar', flag_key: 'hedge', zone: 'pofire', stage: 'done', earned_at: '2026-05-01T03:00:00+00:00', created_at: '2026-05-01T04:00:00+00:00' }],
    ticks: [{ tick_id: 900, raid_id: 50, value: 1, attendees: ['Aldenmar', 'Zarrin'], fetched_at: '2026-05-01T06:00:00+00:00' }],
    metrics: [{ main_name: 'Aldenmar', ra_30d: 0.9, ra_60d: 0.8, ra_90d: 0.8, ra_lifetime: 0.7, raids_att_lifetime: 40, raids_lifetime: 57, first_attended: '2026-03-02T00:00:00+00:00', last_attended: '2026-12-03T00:00:00+00:00' }],
  };
  return Object.assign(w, over);
}

function fakeSb(w) {
  const log = [];
  const pick = { bosses_local: 'bosses', encounters: 'encounters', character_data_floor: 'floor', opendkp_loot: 'loot', opendkp_raids: 'raids', pop_flags: 'flags', opendkp_ticks: 'ticks', member_attendance_metrics: 'metrics', contributions: 'contributions' };
  const run = async (table, qs) => { log.push({ table, qs }); if (w.fail === table) return null; return w[pick[table]] || []; };
  return { log, isEnabled: () => true, guildId: () => 'wolfpack', select: run, selectAllPaged: (t, q) => run(t, q),
    rpc: async (fn, args) => { log.push({ rpc: fn, args }); return w.fail === 'rpc' ? null : w.owned; } };
}

const q = (url = '/api/agent/my-history') => mh.parseQuery(url);
const sent = (sb, table) => sb.log.filter(l => l.table === table).map(l => decodeURIComponent(l.qs));

beforeEach(() => mh._resetBossCache());

describe('tier assignment (pure)', () => {
  it('the player\'s own upload is solid', () => expect(mh.fightTier({ selfUploaded: true, uploaders: 1 })).toEqual({ tier: 'solid', basis: 'self' }));
  it('two or more uploaders is solid', () => expect(mh.fightTier({ selfUploaded: false, uploaders: 2 })).toEqual({ tier: 'solid', basis: 'multi' }));
  it('exactly one other raider, or none we can see, is partial', () => {
    expect(mh.fightTier({ selfUploaded: false, uploaders: 1 })).toEqual({ tier: 'partial', basis: 'single' });
    expect(mh.fightTier({ selfUploaded: false, uploaders: 0 }).tier).toBe('partial');
  });
  it('counts distinct uploaders and spots the player by id or by one of their characters', () => {
    const s = mh.uploaderStats([
      { encounter_id: 'e1', uploaded_by_discord_id: 'u-x' }, { encounter_id: 'e1', uploaded_by_discord_id: 'u-x' },
      { encounter_id: 'e2', uploaded_by_discord_id: null, contributor_discord_id: ME },
      { encounter_id: 'e3', contributor_character: 'aldenmar' }, { encounter_id: 'e3', uploaded_by_discord_id: 'u-y' },
    ], ME, ['Aldenmar']);
    expect(s.get('e1')).toEqual({ count: 1, self: false });
    expect(s.get('e2')).toEqual({ count: 1, self: true });
    expect(s.get('e3')).toEqual({ count: 2, self: true });
  });
});

describe('floor and opt-out (pure)', () => {
  it('drops excluded characters (counted, never named) and characters with no floor', () => {
    const f = mh.applyFloorRows([...world().floor, { character_name: 'Dunmere', member_since: null, exclude_from_stats: false }]);
    expect(f.names).toEqual(['Aldenmar', 'Corvale']);
    expect(f.excluded).toBe(1);
  });
  it('a time before the floor, or unreadable, is not after it', () => {
    const floors = new Map([['aldenmar', Date.parse('2026-03-01T00:00:00Z')]]);
    expect(mh.afterFloor(floors, 'Aldenmar', '2026-02-28T23:59:59Z')).toBe(false);
    expect(mh.afterFloor(floors, 'ALDENMAR', '2026-03-01T00:00:00Z')).toBe(true);
    expect(mh.afterFloor(floors, 'Nobody', '2026-05-01T00:00:00Z')).toBe(false);
    expect(mh.afterFloor(floors, 'Aldenmar', 'garbage')).toBe(false);
  });
});

describe('query and cursor', () => {
  it('defaults, caps and a bad since', () => {
    expect(q().limit).toBe(mh.DEFAULT_LIMIT);
    expect(q('/x?limit=99999').limit).toBe(mh.MAX_LIMIT);
    expect(q('/x?scope=all').scope).toBe('all');
    expect(q('/x?scope=whatever').scope).toBe('bosses');
    expect(q('/x?since=nonsense').bad).toBe(true);
    expect(q('/x?since=h1.%%%').bad).toBe(true);
  });
  it('a cursor round-trips verbatim, microseconds included', () => {
    const c = mh.freshCursor('2026-05-01T02:00:00.000001+00:00');
    expect(mh.parseSince(mh.encodeCursor(c))).toEqual(c);
  });
});

describe('serve()', () => {
  it('tags every row, honours the floor and the opt-out, and sends only the caller\'s own rows', async () => {
    const sb = fakeSb(world());
    const r = await mh.serve(sb, ME, q(), NOW);
    expect(r.status).toBe(200);
    const b = r.body;
    expect(b.characters).toEqual(['Aldenmar', 'Corvale']);
    expect(b.excluded).toBe(1);
    // fight 1: I uploaded it -> solid/self; fight 2: two other uploaders -> solid/multi; fight 3 is Corvale's pre-floor row -> gone.
    expect(b.fights.map(f => [f.encounter_id, f.tier, f.basis, f.self_uploaded, f.uploaders_count])).toEqual([
      [uid(1), 'solid', 'self', true, 2], [uid(2), 'solid', 'multi', false, 2]]);
    expect(b.fights[0]).toMatchObject({ npc: 'Lord Nagafen', character: 'Aldenmar', damage: 9000, dps: 16, duration: 540, kill: true });
    expect(b.fights[1].kill).toBe(false);
    expect(b.kills).toEqual([{ encounter_id: uid(1), npc_id: 1001, npc: 'Lord Nagafen', at: '2026-05-01T01:00:00+00:00', tier: 'certain' }]);
    // loot: raid 49 is before the floor
    expect(b.loot.map(l => [l.id, l.tier])).toEqual([[7, 'certain']]);
    expect(b.pop_flags[0]).toMatchObject({ flag_key: 'hedge', tier: 'certain' });
    expect(b.attendance.ticks).toEqual([{ tick_id: 900, raid_id: 50, character: 'Aldenmar', at: '2026-05-01T01:00:00+00:00', value: 1, tier: 'certain' }]);
    expect(b.attendance.summary[0]).toMatchObject({ main: 'Aldenmar', ra_lifetime: 0.7, tier: 'certain' });
    expect(b.more).toBe(false);
    // no uploader id and no other raider's name anywhere in the body
    expect(JSON.stringify(b)).not.toMatch(/u-x|u-y|Zarrin/);
  });

  it('asks the database for the fewest columns, boss-only by default, with the keyset and the lag cut-off', async () => {
    const sb = fakeSb(world());
    await mh.serve(sb, ME, q(), NOW);
    const enc = sent(sb, 'encounters')[0];
    expect(enc).toMatch(/select=id,npc_id,started_at,ended_at,duration_sec,is_wipe,updated_at,eqemu_npc_types\(name\),encounter_players!inner\(character_name,total_damage,dps,duration_sec\)/);
    expect(enc).toContain('classification=is.null');
    expect(enc).toContain('npc_id=in.(1001)');
    expect(enc).toContain('updated_at=lt.' + new Date(NOW - mh.LAG_MS).toISOString());
    expect(enc).toContain('order=updated_at.asc,id.asc');
    expect(enc).toContain('limit=300');
    expect(enc).not.toMatch(/raw_parse/);
    expect(sent(sb, 'contributions')[0]).not.toMatch(/raw_parse/);
    expect(enc).not.toContain('Brackwyn');   // the opted-out character is never even asked for
    const all = fakeSb(world());
    await mh.serve(all, ME, q('/x?scope=all'), NOW);
    expect(sent(all, 'encounters')[0]).not.toContain('classification=is.null');
    expect(all.log.some(l => l.table === 'bosses_local')).toBe(false);
  });

  it('a repeat sync with the returned cursor asks only for what is newer, and summary comes on the first call only', async () => {
    const sb = fakeSb(world());
    const first = await mh.serve(sb, ME, q(), NOW);
    const sb2 = fakeSb(world({ encounters: [], loot: [], flags: [], ticks: [] }));
    const again = await mh.serve(sb2, ME, q('/x?since=' + encodeURIComponent(first.body.cursor)), NOW);
    expect(sent(sb2, 'encounters')[0]).toContain('updated_at.gt.2026-05-03T02:00:00.000003+00:00');
    expect(sb2.log.some(l => l.table === 'member_attendance_metrics')).toBe(false);
    expect(again.body.fights).toEqual([]);
    expect(again.body.cursor).toBe(first.body.cursor);
  });

  it('says more while a page came back full', async () => {
    const r = await mh.serve(fakeSb(world()), ME, q('/x?limit=3'), NOW);
    expect(r.body.more).toBe(true);
  });

  it('a failed read is a 502, never an empty page; no account is a 403; everyone excluded is empty', async () => {
    expect((await mh.serve(fakeSb(world({ fail: 'contributions' })), ME, q(), NOW)).status).toBe(502);
    expect((await mh.serve(fakeSb(world({ fail: 'rpc' })), ME, q(), NOW)).status).toBe(502);
    expect((await mh.serve(fakeSb(world()), '', q(), NOW)).status).toBe(403);
    const none = await mh.serve(fakeSb(world({ floor: [{ character_name: 'Aldenmar', member_since: '2026-03-01T00:00:00Z', exclude_from_stats: true }] })), ME, q(), NOW);
    expect(none.status).toBe(200);
    expect(none.body).toMatchObject({ characters: [], excluded: 1, fights: [], more: false });
  });
});

describe('the HTTP route (real index.js)', () => {
  const src = readSource(BOT_INDEX);
  const code = stripJs(src);
  const block = sliceBlock(src, 'async function _handleAgentMyHistory(', '// GET /api/agent/guild-chat');
  function build({ identity, sb }) {
    const calls = { auth: 0 };
    const mimicLink = { requireAgentAuth: async (req, res) => { calls.auth++; if (!identity) { res.code = 401; } return identity; } };
    const _ptsJson = (res, c, obj) => { res.code = c; res.json = obj; };
    const req_ = (p) => (p === './utils/supabase' ? sb : p === './utils/myHistory' ? mh : p === 'zlib' ? zlib : null);
    return { handler: new Function('mimicLink', '_ptsJson', 'require', 'Buffer', 'Date', block + '\nreturn _handleAgentMyHistory;')(mimicLink, _ptsJson, req_, Buffer, Date), calls };
  }
  const resOf = () => ({ writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.body = b; } });
  const reqOf = (headers = {}) => ({ url: '/api/agent/my-history', headers });

  it('refuses a caller without a token: nothing is read', async () => {
    const sb = fakeSb(world());
    const { handler, calls } = build({ identity: null, sb });
    const res = resOf();
    await handler(reqOf(), res);
    expect(calls.auth).toBe(1);
    expect(res.code).toBe(401);
    expect(sb.log).toEqual([]);
  });

  it('serves JSON, and gzip when asked, no-store', async () => {
    const { handler } = build({ identity: { discord_id: ME }, sb: fakeSb(world()) });
    const plain = resOf(); await handler(reqOf(), plain);
    expect(plain.code).toBe(200);
    expect(plain.headers['Cache-Control']).toBe('no-store');
    expect(JSON.parse(plain.body.toString('utf8')).ok).toBe(true);
    const gz = resOf(); await handler(reqOf({ 'accept-encoding': 'gzip' }), gz);
    expect(gz.headers['Content-Encoding']).toBe('gzip');
    expect(zlib.gunzipSync(gz.body).toString('utf8')).toBe(plain.body.toString('utf8'));
  });

  it('identifies the player by the token only: the handler never reads a person from the query', () => {
    expect(stripJs(block)).not.toMatch(/searchParams|discord_id'\)|\.get\('user/);
  });

  it('is wired behind the shed flag and the budget, and logs no warning', () => {
    const route = sliceBlock(code, "=== '/api/agent/my-history'", '_handleAgentMyHistory(req, res)');
    expect(route.indexOf("_isShedded('my_history'")).toBeGreaterThan(-1);
    expect(route.indexOf("_overBudget('my_history'")).toBeGreaterThan(route.indexOf('_isShedded'));
    expect(stripJs(readSource(require_.resolve('../utils/myHistory.js')))).not.toMatch(/console\.(warn|error)/);
  });
});

describe('payload size for a heavy player', () => {
  it('500 fights stay near 240 KB raw and well under 30 KB gzipped', async () => {
    const encs = Array.from({ length: 500 }, (_, i) => ({ id: uid(1000 + i), npc_id: 1001, started_at: '2026-06-01T01:00:00+00:00', ended_at: '2026-06-01T01:09:00+00:00',
      duration_sec: 540, is_wipe: false, updated_at: `2026-06-02T02:00:00.${String(i).padStart(6, '0')}+00:00`, eqemu_npc_types: { name: 'Lord_Nagafen' },
      encounter_players: [{ character_name: 'Aldenmar', total_damage: 90000 + i, dps: 160 + (i % 40), duration_sec: 540 }] }));
    const r = await mh.serve(fakeSb(world({ encounters: encs, contributions: [] })), ME, q('/x?limit=500'), NOW);
    const text = JSON.stringify(r.body);
    expect(r.body.fights).toHaveLength(500);
    expect(Buffer.byteLength(text)).toBeLessThan(300_000);
    expect(zlib.gzipSync(text).length).toBeLessThan(30_000);
  });
});
