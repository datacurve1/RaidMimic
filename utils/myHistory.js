// utils/myHistory.js — GET /api/agent/my-history: the signed-in player's OWN guild history, every fact tagged
// with how certain it is, for Mimic's local store.
//
// WHY IT EXISTS (the guild lead, 2026-12-06: "how large is it to get canonical data from supabase through mimic
// that we would feel comfortable syncing back with certainty. anything that's too far out of visibility would be
// questionable. some people aren't tracking to specific data outputs in chat. others are verbose")
// A fight's numbers in the guild's merged view come from whoever uploaded it, and what an uploader's chat filters
// let through decides who was seen. So the answer is not "send everything" but "send everything, and say how far to
// trust each row". The tiers:
//   certain  records that are nobody's chat filters: OpenDKP attendance and loot, PoP flags, a boss kill the
//            server confirmed (encounters.ended_at set, not is_wipe).
//   solid    a fight's numbers for the player when the player's own agent uploaded that fight, or when two or
//            more distinct uploaders contributed to the encounter (they would have to all miss the same lines).
//   partial  the player's numbers come from exactly one OTHER raider's upload (or from no contribution we can
//            see): that raider's chat filters decided what was seen. Measured since June 2026: 69% of fights
//            have exactly one uploader, so most of the history is partial until the player's own log is read.
// The route never says a partial row is wrong, only that it may be incomplete.
//
// WHO: the caller's Discord id from the agent token, nothing in the query names a person. Their characters come
// from owned_character_names() (the same family rule as /my-parses and /character-prefs).
//
// PRIVACY (docs/PRIVACY.md): a character with exclude_from_stats set is left out ENTIRELY (the count of how many
// were left out is sent, never which), and nothing before a character's character_data_floor.member_since is
// sent for it. A character with no floor row is left out too (fail closed: no floor to honour is not a licence).
// Only the caller's own rows leave: no other raider's name appears in a response (uploaders are counted, never named).
//
// CURSOR: ONE opaque cursor holds a (timestamp, id) keyset per section — fights by encounters.updated_at, loot by
// opendkp_loot.fetched_at, PoP flags by created_at, attendance by opendkp_ticks.fetched_at — timestamps carried
// VERBATIM as PostgREST printed them (a JS Date cuts microseconds and would skip or repeat rows). Repeat syncs
// ask for the cursor they were handed and receive only what changed. `more` is true while any section came back
// full. The reads select only the columns that are sent, with a hard page cap, and nothing newer than LAG_MS ago
// is served for fights (a late-committing write can land just behind a cursor that already passed its stamp).
//
// `supabase` is injected (the utils/localSync.js shape) so tests can stub it.

'use strict';

const { inList } = require('./characterPrefs');
const { cleanChar } = require('./myParses');

const DEFAULT_LIMIT = 300;
const MAX_LIMIT = 500;
const LAG_MS = 5_000;
const IN_CHUNK = 50;
const BOSS_TTL_MS = 10 * 60_000;
const EPOCH = '1970-01-01T00:00:00+00:00';
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';
const TS_RX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/;
const ID_RX = /^(?:\d{1,18}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

// section -> { zero id (bigint sections start at 0, the fights' uuid at the zero uuid) }
const SECTIONS = { f: ZERO_UUID, l: '0', p: '0', a: '0' };

const _enc = encodeURIComponent;
const _guildId = () => require('./supabase').guildId();

// ── Tiers ─────────────────────────────────────────────────────────────────────

const TIERS = Object.freeze(['certain', 'solid', 'partial']);

/**
 * The tier of ONE player's numbers in ONE fight, plus the basis a dashboard words it from.
 * `uploaders` is the number of distinct uploaders of the encounter; `selfUploaded` is whether the player's own
 * agent was one of them.
 */
function fightTier({ selfUploaded, uploaders }) {
  if (selfUploaded) return { tier: 'solid', basis: 'self' };
  if (Number(uploaders) >= 2) return { tier: 'solid', basis: 'multi' };
  return { tier: 'partial', basis: 'single' };
}

/** Who uploaded each encounter: encounter_id -> { count, self }. Contribution rows carry no names out of here. */
function uploaderStats(contribRows, discordId, myNames) {
  const mine = new Set((myNames || []).map(n => String(n).toLowerCase()));
  const by = new Map();
  for (const r of contribRows || []) {
    if (!r || !r.encounter_id) continue;
    let s = by.get(r.encounter_id);
    if (!s) { s = { keys: new Set(), self: false }; by.set(r.encounter_id, s); }
    const who = r.uploaded_by_discord_id || r.contributor_discord_id;
    const ch = r.contributor_character ? String(r.contributor_character).toLowerCase() : '';
    s.keys.add(who ? 'd:' + who : ch ? 'c:' + ch : 'r:' + (s.keys.size));
    if ((who && String(who) === String(discordId)) || (ch && mine.has(ch))) s.self = true;
  }
  const out = new Map();
  for (const [id, s] of by) out.set(id, { count: s.keys.size, self: s.self });
  return out;
}

// ── Floor and opt-out ─────────────────────────────────────────────────────────

/**
 * character_data_floor rows -> { floors: Map(lowername -> member_since ms), names: [stored names kept], excluded: n,
 * familyKeys: [..] }. A row with exclude_from_stats, or with no member_since, is not kept.
 */
function applyFloorRows(rows) {
  const floors = new Map();
  const names = [];
  const familyKeys = new Set();
  let excluded = 0;
  for (const r of rows || []) {
    if (!r || typeof r.character_name !== 'string') continue;
    if (r.exclude_from_stats) { excluded++; continue; }
    const ms = Date.parse(r.member_since);
    if (!Number.isFinite(ms)) continue;
    floors.set(r.character_name.toLowerCase(), ms);
    names.push(r.character_name);
    if (r.family_key) familyKeys.add(r.family_key);
  }
  return { floors, names, excluded, familyKeys: [...familyKeys] };
}

/** True when `atIso` for `name` is at/after that character's floor. No floor, or a time that will not parse, is false. */
function afterFloor(floors, name, atIso) {
  const f = floors.get(String(name || '').toLowerCase());
  const t = Date.parse(atIso);
  return f !== undefined && Number.isFinite(t) && t >= f;
}

// ── Cursor and query ──────────────────────────────────────────────────────────

function freshCursor(ts) { const t = ts || EPOCH; const c = {}; for (const k of Object.keys(SECTIONS)) c[k] = { u: t, i: SECTIONS[k] }; return c; }

function encodeCursor(c) {
  const o = {}; for (const k of Object.keys(SECTIONS)) o[k] = { u: c[k].u, i: c[k].i };
  return 'h1.' + Buffer.from(JSON.stringify(o), 'utf8').toString('base64url');
}

/** `since` -> a cursor, or null when it is neither a cursor nor an ISO instant. Empty starts from the beginning. */
function parseSince(since) {
  const s = String(since ?? '').trim();
  if (!s) return freshCursor();
  if (s.startsWith('h1.')) {
    let o; try { o = JSON.parse(Buffer.from(s.slice(3), 'base64url').toString('utf8')); } catch { return null; }
    if (!o || typeof o !== 'object') return null;
    const c = {};
    for (const k of Object.keys(SECTIONS)) {
      const e = o[k];
      if (!e || typeof e.u !== 'string' || !TS_RX.test(e.u) || typeof e.i !== 'string' || !ID_RX.test(e.i)) return null;
      c[k] = { u: e.u, i: e.i.toLowerCase() };
    }
    return c;
  }
  const ms = Date.parse(s);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return freshCursor(new Date(ms).toISOString());
}

/** The request URL -> { cursor, limit, scope } or { bad: true }. Nothing here names a person. */
function parseQuery(url) {
  let sp; try { sp = new URL(url, 'http://x').searchParams; } catch { sp = new URLSearchParams(); }
  const cursor = parseSince(sp.get('since'));
  if (!cursor) return { bad: true };
  const n = parseInt(sp.get('limit') || '', 10);
  const limit = Number.isFinite(n) && n > 0 ? Math.min(n, MAX_LIMIT) : DEFAULT_LIMIT;
  return { cursor, limit, scope: sp.get('scope') === 'all' ? 'all' : 'bosses', fresh: !sp.get('since') };
}

const afterKeyset = (col, idCol, ts, id) => `or=${_enc(`(${col}.gt.${ts},and(${col}.eq.${ts},${idCol}.gt.${id}))`)}`;
/** The cursor entry after the last row of a page, or the held one when the page was empty. */
const advance = (held, rows, col, idCol) => (rows.length ? { u: String(rows[rows.length - 1][col]), i: String(rows[rows.length - 1][idCol]) } : held);

// ── Reads ─────────────────────────────────────────────────────────────────────

let _bossCache = null;   // { at, ids }
async function bossNpcIds(sb, now) {
  if (_bossCache && now - _bossCache.at < BOSS_TTL_MS) return _bossCache.ids;
  const rows = await sb.select('bosses_local', 'auto_registered=eq.false&npc_id=not.is.null&select=npc_id');
  if (!Array.isArray(rows)) return null;
  const ids = [...new Set(rows.map(r => r.npc_id).filter(Number.isInteger))];
  _bossCache = { at: now, ids };
  return ids;
}

const displayName = (name) => String(name || '').replace(/_/g, ' ').replace(/#/g, '').trim();
const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

async function readFights(sb, ctx) {
  const { names, floors, cursor, limit, scope, now, discordId } = ctx;
  const minFloor = Math.min(...floors.values());
  let q = `guild_id=eq.${_enc(_guildId())}`
    + `&select=id,npc_id,started_at,ended_at,duration_sec,is_wipe,updated_at,eqemu_npc_types(name),`
    + `encounter_players!inner(character_name,total_damage,dps,duration_sec)`
    + `&encounter_players.character_name=in.${_enc(inList(names))}`
    + `&started_at=gte.${_enc(new Date(minFloor).toISOString())}`
    + `&updated_at=lt.${_enc(new Date(now - LAG_MS).toISOString())}`
    + `&${afterKeyset('updated_at', 'id', cursor.f.u, cursor.f.i)}`
    + `&order=updated_at.asc,id.asc&limit=${limit}`;
  if (scope === 'bosses') {
    const ids = await bossNpcIds(sb, now);
    if (!ids) return null;
    if (!ids.length) return { rows: [], full: false, cursor: cursor.f, fights: [], kills: [] };
    q += `&classification=is.null&npc_id=in.(${ids.join(',')})`;
  }
  const encs = await sb.select('encounters', q);
  if (!Array.isArray(encs)) return null;

  const contrib = [];
  for (let i = 0; i < encs.length; i += IN_CHUNK) {
    const chunk = encs.slice(i, i + IN_CHUNK).map(e => e.id);
    const rows = await sb.selectAllPaged('contributions',
      `encounter_id=in.(${chunk.join(',')})&select=id,encounter_id,uploaded_by_discord_id,contributor_discord_id,contributor_character`, 'id');
    if (!Array.isArray(rows)) return null;
    contrib.push(...rows);
  }
  const up = uploaderStats(contrib, discordId, names);

  const fights = [], kills = [];
  for (const e of encs) {
    const u = up.get(e.id) || { count: 0, self: false };
    const kill = !!e.ended_at && !e.is_wipe;
    const npc = displayName(e.eqemu_npc_types?.name) || null;
    let seen = false;
    for (const p of e.encounter_players || []) {
      if (!afterFloor(floors, p.character_name, e.started_at)) continue;
      seen = true;
      const t = fightTier({ selfUploaded: u.self, uploaders: u.count });
      fights.push({
        encounter_id: e.id, npc_id: e.npc_id, npc, started_at: e.started_at, duration: num(p.duration_sec) ?? num(e.duration_sec),
        kill, character: p.character_name, damage: num(p.total_damage), dps: num(p.dps),
        uploaders_count: u.count, self_uploaded: u.self, tier: t.tier, basis: t.basis, updated_at: e.updated_at,
      });
    }
    if (seen && kill) kills.push({ encounter_id: e.id, npc_id: e.npc_id, npc, at: e.started_at, tier: 'certain' });
  }
  return { fights, kills, full: encs.length >= limit, cursor: advance(cursor.f, encs, 'updated_at', 'id') };
}

async function raidTimes(sb, ids) {
  const by = new Map();
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += 100) {
    const rows = await sb.select('opendkp_raids', `raid_id=in.(${uniq.slice(i, i + 100).join(',')})&select=raid_id,ts`);
    if (!Array.isArray(rows)) return null;
    for (const r of rows) by.set(r.raid_id, r.ts);
  }
  return by;
}

async function readLoot(sb, ctx) {
  const { names, floors, cursor, limit } = ctx;
  const rows = await sb.select('opendkp_loot',
    `guild_id=eq.${_enc(_guildId())}&character_name=in.${_enc(inList(names))}&select=id,raid_id,item_name,character_name,dkp,fetched_at`
    + `&${afterKeyset('fetched_at', 'id', cursor.l.u, cursor.l.i)}&order=fetched_at.asc,id.asc&limit=${limit}`);
  if (!Array.isArray(rows)) return null;
  const at = await raidTimes(sb, rows.map(r => r.raid_id));
  if (!at) return null;
  const loot = [];
  for (const r of rows) {
    const ts = at.get(r.raid_id) || null;
    if (!ts || !afterFloor(floors, r.character_name, ts)) continue;
    loot.push({ id: r.id, raid_id: r.raid_id, item: r.item_name, character: r.character_name, dkp: num(r.dkp), at: ts, tier: 'certain' });
  }
  return { loot, full: rows.length >= limit, cursor: advance(cursor.l, rows, 'fetched_at', 'id') };
}

async function readFlags(sb, ctx) {
  const { names, floors, cursor, limit } = ctx;
  const rows = await sb.select('pop_flags',
    `guild_id=eq.${_enc(_guildId())}&character=in.${_enc(inList(names))}&select=id,character,flag_key,zone,stage,earned_at,created_at`
    + `&${afterKeyset('created_at', 'id', cursor.p.u, cursor.p.i)}&order=created_at.asc,id.asc&limit=${limit}`);
  if (!Array.isArray(rows)) return null;
  // A flag has no floor-able time when earned_at is null; the row's own creation stands in (when we learned it).
  const flags = rows.filter(r => afterFloor(floors, r.character, r.earned_at || r.created_at))
    .map(r => ({ id: r.id, character: r.character, flag_key: r.flag_key, zone: r.zone, stage: r.stage, earned_at: r.earned_at, tier: 'certain' }));
  return { flags, full: rows.length >= limit, cursor: advance(cursor.p, rows, 'created_at', 'id') };
}

async function readTicks(sb, ctx) {
  const { names, floors, cursor, limit } = ctx;
  const mine = new Set(names.map(n => n.toLowerCase()));
  const arr = '{' + names.map(n => '"' + n.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',') + '}';
  const rows = await sb.select('opendkp_ticks',
    `guild_id=eq.${_enc(_guildId())}&attendees=ov.${_enc(arr)}&select=tick_id,raid_id,value,attendees,fetched_at`
    + `&${afterKeyset('fetched_at', 'tick_id', cursor.a.u, cursor.a.i)}&order=fetched_at.asc,tick_id.asc&limit=${limit}`);
  if (!Array.isArray(rows)) return null;
  const at = await raidTimes(sb, rows.map(r => r.raid_id));
  if (!at) return null;
  const ticks = [];
  for (const r of rows) {
    const ts = at.get(r.raid_id) || null;
    if (!ts) continue;
    for (const a of r.attendees || []) {
      if (!mine.has(String(a).toLowerCase())) continue;
      const stored = names.find(n => n.toLowerCase() === String(a).toLowerCase());
      if (afterFloor(floors, stored, ts)) ticks.push({ tick_id: r.tick_id, raid_id: r.raid_id, character: stored, at: ts, value: num(r.value), tier: 'certain' });
    }
  }
  return { ticks, full: rows.length >= limit, cursor: advance(cursor.a, rows, 'fetched_at', 'tick_id') };
}

async function readSummary(sb, familyKeys) {
  if (!familyKeys.length) return [];
  const rows = await sb.select('member_attendance_metrics',
    `family_key=in.${_enc(inList(familyKeys))}&select=main_name,ra_30d,ra_60d,ra_90d,ra_lifetime,raids_att_lifetime,raids_lifetime,first_attended,last_attended`);
  if (!Array.isArray(rows)) return null;
  return rows.map(r => ({ main: r.main_name, ra_30d: num(r.ra_30d), ra_60d: num(r.ra_60d), ra_90d: num(r.ra_90d), ra_lifetime: num(r.ra_lifetime),
    raids_attended: num(r.raids_att_lifetime), raids_total: num(r.raids_lifetime), first_attended: r.first_attended, last_attended: r.last_attended, tier: 'certain' }));
}

// ── The route's body ──────────────────────────────────────────────────────────

const NO_ACCOUNT = { status: 403, body: { error: 'no linked account' } };
const UNAVAILABLE = { status: 502, body: { error: 'unavailable' } };

/** Resolves to { status, body } for the route to send. A failed read is a 502, never an empty page that reads as caught up. */
async function serve(sb, discordId, q, now = Date.now()) {
  if (!discordId) return NO_ACCOUNT;
  if (q.bad) return { status: 400, body: { error: 'bad request' } };

  const owned = await sb.rpc('owned_character_names', { p_discord_id: discordId });
  if (!Array.isArray(owned)) return UNAVAILABLE;
  const mine = owned.filter(n => typeof n === 'string' && cleanChar(n));
  const empty = (excluded) => ({ status: 200, body: { ok: true, cursor: encodeCursor(q.cursor), more: false, characters: [], excluded,
    fights: [], kills: [], attendance: { summary: [], ticks: [] }, loot: [], pop_flags: [] } });
  if (!mine.length) return empty(0);

  const floorRows = await sb.select('character_data_floor',
    `character_name=in.${_enc(inList(mine))}&select=character_name,family_key,member_since,exclude_from_stats`);
  if (!Array.isArray(floorRows)) return UNAVAILABLE;
  const f = applyFloorRows(floorRows);
  if (!f.names.length) return empty(f.excluded);

  const ctx = { names: f.names, floors: f.floors, cursor: q.cursor, limit: q.limit, scope: q.scope, now, discordId };
  const [fi, lo, fl, ti, su] = await Promise.all([
    readFights(sb, ctx), readLoot(sb, ctx), readFlags(sb, ctx), readTicks(sb, ctx),
    q.fresh ? readSummary(sb, f.familyKeys) : Promise.resolve([]),
  ]);
  if (!fi || !lo || !fl || !ti || !su) return UNAVAILABLE;

  const cursor = { f: fi.cursor, l: lo.cursor, p: fl.cursor, a: ti.cursor };
  return { status: 200, body: {
    ok: true, cursor: encodeCursor(cursor), more: !!(fi.full || lo.full || fl.full || ti.full),
    characters: f.names, excluded: f.excluded,
    fights: fi.fights, kills: fi.kills,
    attendance: { summary: su, ticks: ti.ticks },
    loot: lo.loot, pop_flags: fl.flags,
  } };
}

module.exports = {
  DEFAULT_LIMIT, MAX_LIMIT, LAG_MS, TIERS,
  fightTier, uploaderStats, applyFloorRows, afterFloor, parseSince, parseQuery, encodeCursor, freshCursor, serve,
  _resetBossCache: () => { _bossCache = null; },
};
