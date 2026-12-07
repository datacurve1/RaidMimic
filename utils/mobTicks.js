// utils/mobTicks.js — the raid's shared mob tick phases (POST/GET /api/agent/mob-ticks).
//
// The guild lead, 2026-12-07: "start collecting them now, ship to beta. key it to both [spawn id and name], persist past memory
// by holding in DB for some time, a week at most for the longest spawns. it gives us a common pulse on mobs as well to work
// together." Every NPC ticks on its own 6000 ms timer from its spawn (DoTs, buff fades, charm-break rolls land on it); one
// agent that has measured a mob's phase tells the rest of the zone copy. A zone empty for 10+ minutes goes idle and re-phases
// its mobs at the next zone-in, so a phase is only trusted for the 30 minutes after its last report (LIVE_MS).
//
// A ROW is one mob in one zone copy: { key, spawn_id, name, at, half, n, src, updated_at, by }.
//   key        'id:<spawn id>' when the spawn id is known, else 'n:<lowercased name>'; a spawn id means something inside one copy
//   at/half    epoch ms of one tick boundary (phase = at mod 6000) and its ± uncertainty
//   n/src      observations behind it, and where it came from ('dot' | 'break' | 'remote')
// Merge rule (mergeTick): the more precise observation (smaller half) wins; a stored row older than LIVE_MS loses to anything
// (the copy may have idled and re-phased); equal precision, the newer `at` wins; n is the larger of the two.
//
// The zone copy token (`inst`) is a server address. It is hashed on arrival (instKey), so neither memory, the database, a
// query string nor a log line ever holds the raw value.
//
// Where it lives: bot memory (ONE bot replica, CLAUDE.md) written through, batched every FLUSH_MS, to mob_ticks and
// mob_tick_copies (migration 20261207070000). A zone copy is read from the database once per process, before its first merge
// (a failed read is retried, and a flush never runs for a copy that was not read). Rows are served for LIVE_MS; the database
// keeps them RETAIN_MS (7 days) for analysis, swept by prune() from the midnight chain, never per request.

'use strict';

const crypto = require('crypto');
const { ZONE_RE } = require('./mapSync');

const LIVE_MS = 30 * 60 * 1000;
const RETAIN_MS = 7 * 24 * 60 * 60 * 1000;
const FLUSH_MS = 10_000;
const MAX_TICKS_PER_POST = 100;
const MAX_ROWS_PER_COPY = 500;
const MAX_COPIES = 64;
const NAME_MAX = 64;
const INST_MAX = 64;
const FUTURE_SLACK_MS = 60_000;
const HALF_MAX = 3000;
const N_MAX = 10000;
const INT4_MAX = 2147483647;
const SRCS = new Set(['dot', 'break', 'remote']);
const LOAD_LIMIT = 600;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// '' for "copy unknown"; otherwise a short hash of the token. null = the token is not acceptable.
function instKey(inst) {
  if (inst == null || inst === '') return '';
  if (typeof inst !== 'string' || !/^[\x21-\x7e]{1,64}$/.test(inst) || inst.length > INST_MAX) return null;
  return crypto.createHash('sha256').update(inst).digest('hex').slice(0, 24);
}

function cleanName(v) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, '').trim().toLowerCase();
  return t && t.length <= NAME_MAX ? t : null;
}

// One incoming tick → the checked shape, or null (a bad tick is dropped, never an error for the batch).
function cleanTick(t, now) {
  if (!isObj(t)) return null;
  const name = cleanName(t.name);
  const sid = Number.isInteger(t.spawn_id) && t.spawn_id > 0 && t.spawn_id <= INT4_MAX ? t.spawn_id : null;
  if (!name) return null;
  const key = sid ? 'id:' + sid : 'n:' + name;
  if (t.dead === true) return { key, spawn_id: sid, name, dead: true };
  if (!isNum(t.at) || t.at < now - RETAIN_MS || t.at > now + FUTURE_SLACK_MS) return null;
  if (!isNum(t.half) || t.half < 0 || t.half > HALF_MAX) return null;
  if (!Number.isInteger(t.n) || t.n < 1 || t.n > N_MAX) return null;
  if (!SRCS.has(t.src)) return null;
  return { key, spawn_id: sid, name, at: Math.round(t.at), half: Math.round(t.half), n: t.n, src: t.src, dead: false };
}

// { zone, inst (hashed), copySeenAt, ticks } or { error }.
function validatePost(body, now = Date.now()) {
  if (!isObj(body)) return { error: 'body must be an object' };
  if (typeof body.zone !== 'string' || !ZONE_RE.test(body.zone)) return { error: 'invalid zone' };
  const inst = instKey(body.inst);
  if (inst === null) return { error: 'invalid inst' };
  if (!Array.isArray(body.ticks)) return { error: 'ticks must be an array' };
  if (body.ticks.length > MAX_TICKS_PER_POST) return { error: 'too many ticks' };
  const cs = body.copy_seen_at;
  const copySeenAt = isNum(cs) && cs >= now - RETAIN_MS && cs <= now + FUTURE_SLACK_MS ? Math.round(cs) : null;
  const ticks = [];
  for (const t of body.ticks) { const c = cleanTick(t, now); if (c) ticks.push(c); }
  return { zone: body.zone, inst, copySeenAt, ticks };
}

// The stored row `cur` (or undefined) with the incoming, checked tick `inc` folded in. Pure; never edits its inputs.
function mergeTick(cur, inc, now, by = null) {
  if (!cur) return { key: inc.key, spawn_id: inc.spawn_id, name: inc.name, at: inc.at, half: inc.half, n: inc.n, src: inc.src, updated_at: now, by };
  const stale = now - cur.updated_at > LIVE_MS;
  const better = inc.half < cur.half || (inc.half === cur.half && inc.at > cur.at);
  const n = Math.max(cur.n, inc.n);
  if (stale || better) return { ...cur, name: inc.name, at: inc.at, half: inc.half, n, src: inc.src, updated_at: now, by };
  if (n !== cur.n) return { ...cur, n, updated_at: now };   // a less precise report still counts as another observation
  return cur;
}

// The rows served to a reader: updated within LIVE_MS, public shape.
function liveRows(rows, now = Date.now()) {
  return rows.filter(r => isObj(r) && isNum(r.updated_at) && now - r.updated_at <= LIVE_MS)
    .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    .map(r => ({ spawn_id: r.spawn_id ?? null, name: r.name, at: r.at, half: r.half, n: r.n, src: r.src, updated_at: r.updated_at }));
}

const rowToDb = (g, zone, inst, r) => ({ guild_id: g, zone, inst, key: r.key, spawn_id: r.spawn_id ?? null, name: r.name,
  tick_at: new Date(r.at).toISOString(), half_ms: r.half, n: r.n, src: r.src, observed_by: r.by ?? null, updated_at: new Date(r.updated_at).toISOString() });
const rowFromDb = (d) => {
  if (!d || typeof d.key !== 'string') return null;
  const at = Date.parse(d.tick_at), up = Date.parse(d.updated_at);
  if ( !Number.isFinite(at) || !Number.isFinite(up)) return null;
  return { key: d.key, spawn_id: d.spawn_id ?? null, name: String(d.name || ''), at, half: d.half_ms, n: d.n, src: d.src, updated_at: up, by: d.observed_by ?? null };
};
const inList = (keys) => '(' + keys.map(k => '"' + k.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',') + ')';

function create(deps = {}) {
  const sbOf = () => deps.supabase || require('./supabase');
  const copies = new Map();   // 'zone|inst' -> { zone, inst, rows: Map(key -> row), loaded, loading, dirty: Set, dead: Set, copyDirty, firstSeen, touched }
  const flushMs = deps.flushMs == null ? FLUSH_MS : deps.flushMs;
  const nowFn = () => (deps.now || Date.now)();
  let timer = null;
  let lastFailLog = 0;
  // stdout, rate-limited: an expected outage is not an error line. The message names the zone only, never the copy token.
  const logOnce = (msg, now) => { if (now - lastFailLog > 10 * 60 * 1000) { lastFailLog = now; console.log(msg); } };

  function copyOf(zone, inst, now) {
    const id = zone + '|' + inst;
    let c = copies.get(id);
    if (!c) {
      if (copies.size >= MAX_COPIES) {
        let oldest = null;
        for (const [k, v] of copies) if (!v.dirty.size && !v.dead.size && !v.copyDirty && (!oldest || v.touched < copies.get(oldest).touched)) oldest = k;
        if (oldest === null) return null;
        copies.delete(oldest);
      }
      c = { zone, inst, rows: new Map(), loaded: false, loading: null, dirty: new Set(), dead: new Set(), copyDirty: false, firstSeen: null, touched: now };
      copies.set(id, c);
    }
    c.touched = now;
    return c;
  }

  const minSeen = (a, b) => (a == null ? b : b == null ? a : Math.min(a, b));

  // Reads the stored copy once and folds memory over it (memory is newer than anything stored).
  async function ensureLoaded(c, now) {
    if (c.loaded) return;
    const sb = sbOf();
    if (!sb.isEnabled()) { c.loaded = true; return; }
    if (!c.loading) {
      c.loading = (async () => {
        try {
          const g = encodeURIComponent(sb.guildId());
          const where = `guild_id=eq.${g}&zone=eq.${encodeURIComponent(c.zone)}&inst=eq.${encodeURIComponent(c.inst)}`;
          const since = encodeURIComponent(new Date(now - LIVE_MS).toISOString());
          const rows = await sb.select('mob_ticks', `${where}&updated_at=gte.${since}&select=key,spawn_id,name,tick_at,half_ms,n,src,observed_by,updated_at&limit=${LOAD_LIMIT}`);
          if (!Array.isArray(rows)) return;
          const cp = await sb.select('mob_tick_copies', `${where}&select=first_seen_at&limit=1`);
          if (!Array.isArray(cp)) return;
          for (const d of rows) {
            const s = rowFromDb(d);
            if (!s || c.dead.has(s.key)) continue;
            const mine = c.rows.get(s.key);
            c.rows.set(s.key, mine ? mergeTick(s, mine, mine.updated_at, mine.by) : s);
          }
          const fs = cp[0] && cp[0].first_seen_at ? Date.parse(cp[0].first_seen_at) : null;
          c.firstSeen = minSeen(c.firstSeen, Number.isFinite(fs) ? fs : null);
          trim(c);
          c.loaded = true;
        } catch { /* a failed read: not loaded, tried again */ }
      })().finally(() => { c.loading = null; });
    }
    await c.loading;
  }

  function trim(c) {
    while (c.rows.size > MAX_ROWS_PER_COPY) {
      const k = c.rows.keys().next().value;
      c.rows.delete(k); c.dirty.delete(k);
    }
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; flushAll().catch(() => {}); }, flushMs);
    if (timer.unref) timer.unref();
  }

  async function flushCopy(c) {
    if (!c.dirty.size && !c.dead.size && !c.copyDirty) return false;
    const sb = sbOf();
    if (!sb.isEnabled()) { c.dirty.clear(); c.dead.clear(); c.copyDirty = false; return false; }
    const now = nowFn();
    await ensureLoaded(c, now);
    if (!c.loaded) { schedule(); return false; }   // never write a copy we have not read
    const g = sb.guildId();
    const deads = [...c.dead]; c.dead.clear();
    const dirtyKeys = [...c.dirty]; c.dirty.clear();
    const copyDirty = c.copyDirty; c.copyDirty = false;
    let ok = true;
    try {
      if (deads.length) await sb.del('mob_ticks', `guild_id=eq.${encodeURIComponent(g)}&zone=eq.${encodeURIComponent(c.zone)}&inst=eq.${encodeURIComponent(c.inst)}&key=in.${encodeURIComponent(inList(deads))}`);
      const rows = dirtyKeys.map(k => c.rows.get(k)).filter(Boolean).map(r => rowToDb(g, c.zone, c.inst, r));
      if (rows.length && !(await sb.upsert('mob_ticks', rows, 'guild_id,zone,inst,key', { minimal: true, confirm: true }))) ok = false;
      if (ok && copyDirty) {
        const cr = [{ guild_id: g, zone: c.zone, inst: c.inst, first_seen_at: c.firstSeen == null ? null : new Date(c.firstSeen).toISOString(), last_seen_at: new Date(now).toISOString() }];
        if (!(await sb.upsert('mob_tick_copies', cr, 'guild_id,zone,inst', { minimal: true, confirm: true }))) ok = false;
      }
    } catch { ok = false; }
    if (!ok) {
      for (const k of dirtyKeys) if (c.rows.has(k)) c.dirty.add(k);
      c.copyDirty = c.copyDirty || copyDirty;
      logOnce(`[mob-ticks] ${c.zone}: could not save — kept in memory, trying again`, now);
      schedule();
      return false;
    }
    return true;
  }

  // Folds a validated POST in. Returns { stored, live } or null when the copy table is full.
  async function post(zone, inst, copySeenAt, ticks, by = null, now = Date.now()) {
    const c = copyOf(zone, inst, now);
    if (!c) return null;
    await ensureLoaded(c, now);
    let stored = 0;
    for (const t of ticks) {
      if (t.dead) {
        c.rows.delete(t.key); c.dirty.delete(t.key); c.dead.add(t.key); stored++;
        continue;
      }
      const cur = c.rows.get(t.key);
      const next = mergeTick(cur, t, now, by);
      if (next !== cur) { c.rows.delete(t.key); c.rows.set(t.key, next); c.dirty.add(t.key); c.dead.delete(t.key); }
      stored++;
    }
    trim(c);
    c.firstSeen = minSeen(c.firstSeen, copySeenAt);
    c.copyDirty = true;
    schedule();
    return { stored, live: liveRows([...c.rows.values()], now).length };
  }

  // The live rows of one zone copy, public shape, and the earliest first-seen the raid reported for it.
  async function get(zone, inst, now = Date.now()) {
    const c = copyOf(zone, inst, now);
    if (!c) return { copy_first_seen: null, ticks: [] };
    await ensureLoaded(c, now);
    return { copy_first_seen: c.firstSeen, ticks: liveRows([...c.rows.values()], now) };
  }

  // Retention: rows and copies untouched for RETAIN_MS leave the database (and memory). Called from the midnight chain.
  async function prune(now = Date.now()) {
    const sb = sbOf();
    for (const c of copies.values()) for (const [k, r] of c.rows) if (now - r.updated_at > RETAIN_MS) c.rows.delete(k);
    if (!sb.isEnabled()) return false;
    const cutoff = encodeURIComponent(new Date(now - RETAIN_MS).toISOString());
    await sb.del('mob_ticks', `updated_at=lt.${cutoff}`);
    await sb.del('mob_tick_copies', `last_seen_at=lt.${cutoff}`);
    return true;
  }

  async function flushAll() { for (const c of [...copies.values()]) { try { await flushCopy(c); } catch { /* best effort */ } } }
  function reset() { if (timer) clearTimeout(timer); timer = null; copies.clear(); }

  return { post, get, prune, flushAll, reset, _copies: copies };
}

let _inst = null;
const instance = () => _inst || (_inst = create());
const flushAll = () => (_inst ? _inst.flushAll() : Promise.resolve());
const prune = (now) => instance().prune(now);

module.exports = { create, instance, flushAll, prune, validatePost, mergeTick, liveRows, instKey, LIVE_MS, RETAIN_MS, FLUSH_MS,
  MAX_TICKS_PER_POST, MAX_ROWS_PER_COPY, MAX_COPIES };
