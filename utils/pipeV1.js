// utils/pipeV1.js — the pure core of the `raid-pipe/1` contract (docs/DESIGN-raid-pipe-v1.md).
//
// A third-party client sends summarised fights to POST /api/agent/pipe/v1/fights and reads merged fights back from
// GET /api/agent/pipe/v1/fights. index.js only wires the routes; everything that decides "is this body acceptable" and
// "may this account read" lives here so it can be tested without booting the bot.
//
//   validateFightsBody(body, now)  → { ok, client, uploader_character, fights, error }
//   buildParsed(fight, client)     → the EQLogParser-style summary recordParse stores as raw_parse
//   contributionVerdict({...})     → { ratio, required, grace, allowed }   (the give-to-get rule)
//   pipeConfig(tune)               → the tuning keys, defaulted and clamped
//
// Body-level faults (schema, unknown top-level key, bad client, bad uploader, fights not a list, more than 25) fail the
// whole request: `ok: false` with an `error` { status, code, detail }. A fault inside ONE fight rejects only that fight:
// its entry in `fights` carries `ok: false` and a `reason`, and the others still go through.
'use strict';

const SCHEMA = 'raid-pipe.fights/1';

const LIMITS = Object.freeze({
  maxBodyBytes:   256 * 1024,
  maxFights:      25,
  maxCombatants:  120,
  maxHealers:     120,
  minDurationSec: 5,
  maxDurationSec: 1800,
  maxAgeMs:       30 * 24 * 3600 * 1000,
  maxFutureMs:    5 * 60 * 1000,
  maxNumber:      2e9,
});

const TOP_KEYS = new Set(['schema', 'client', 'uploader_character', 'fights']);
const CLIENT_NAME_RX   = /^[A-Za-z0-9._-]{1,40}$/;
const CLIENT_VER_RX    = /^[A-Za-z0-9._+-]{1,40}$/;
const UPLOADER_RX      = /^[A-Za-z]{3,24}$/;
const FIGHT_ID_RX      = /^[A-Za-z0-9._:-]{1,64}$/;
const ZONE_RX          = /^[A-Za-z0-9_]{1,32}$/;
const COMBATANT_RX     = /^[A-Za-z][A-Za-z '`]{0,39}$/;
const CLASS_RX         = /^[A-Za-z ]{1,20}$/;
const ISO_RX           = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const CONTROL_RX       = /[\u0000-\u001f\u007f]/;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isCount = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= LIMITS.maxNumber;
const fail = (status, code, detail) => ({ ok: false, error: { status, code, ...(detail ? { detail } : {}) } });

function _isName(v) { return typeof v === 'string' && COMBATANT_RX.test(v) && v === v.trimEnd(); }

function _validateFight(f, now) {
  if (!isPlainObject(f)) return { ok: false, reason: 'bad_fight' };
  const out = {};
  const id = f.client_fight_id;
  if (typeof id !== 'string' || !FIGHT_ID_RX.test(id)) return { ok: false, reason: 'bad_fight_id' };
  out.client_fight_id = id;
  const bad = (reason) => ({ ok: false, client_fight_id: id, reason });

  if (f.zone_short === undefined || f.zone_short === null) out.zone_short = null;
  else if (typeof f.zone_short === 'string' && ZONE_RX.test(f.zone_short)) out.zone_short = f.zone_short.toLowerCase();
  else return bad('bad_zone');

  const target = typeof f.target === 'string' ? f.target.trim() : '';
  if (!target || target.length > 64 || CONTROL_RX.test(target)) return bad('bad_target');
  out.target = target;

  if (typeof f.started_at !== 'string' || typeof f.ended_at !== 'string'
      || !ISO_RX.test(f.started_at) || !ISO_RX.test(f.ended_at)) return bad('bad_time');
  const startMs = Date.parse(f.started_at);
  const endMs   = Date.parse(f.ended_at);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return bad('bad_time');
  if (startMs < now - LIMITS.maxAgeMs) return bad('too_old');
  if (startMs > now + LIMITS.maxFutureMs || endMs > now + LIMITS.maxFutureMs) return bad('in_future');
  const duration = (endMs - startMs) / 1000;
  if (duration < LIMITS.minDurationSec || duration > LIMITS.maxDurationSec) return bad('bad_duration');
  out.started_at = new Date(startMs).toISOString();
  out.ended_at   = new Date(endMs).toISOString();
  out.startMs    = startMs;
  out.duration   = Math.round(duration);

  if (f.killed === undefined || f.killed === null) out.killed = null;
  else if (typeof f.killed === 'boolean') out.killed = f.killed;
  else return bad('bad_killed');

  if (!Array.isArray(f.combatants) || f.combatants.length === 0) return bad('bad_combatants');
  if (f.combatants.length > LIMITS.maxCombatants) return bad('too_many_combatants');
  const seen = new Set();
  out.combatants = [];
  for (const c of f.combatants) {
    if (!isPlainObject(c) || !_isName(c.name) || typeof c.is_pet !== 'boolean') return bad('bad_combatant');
    if (!(c.owner === undefined || c.owner === null || _isName(c.owner))) return bad('bad_combatant');
    if (!(c.class === undefined || c.class === null || (typeof c.class === 'string' && CLASS_RX.test(c.class)))) return bad('bad_combatant');
    if (!isCount(c.damage) || !isCount(c.hits) || !isCount(c.max_hit)) return bad('bad_number');
    const k = c.name.toLowerCase();
    if (seen.has(k)) return bad('duplicate_combatant');
    seen.add(k);
    out.combatants.push({
      name: c.name, is_pet: c.is_pet, owner: c.owner || null, class: c.class || null,
      damage: c.damage, hits: c.hits, max_hit: c.max_hit,
    });
  }
  if (!out.combatants.some(c => c.damage > 0)) return bad('no_damage');

  const healers = f.healers === undefined || f.healers === null ? [] : f.healers;
  if (!Array.isArray(healers)) return bad('bad_healers');
  if (healers.length > LIMITS.maxHealers) return bad('too_many_healers');
  out.healers = [];
  for (const h of healers) {
    if (!isPlainObject(h) || !_isName(h.name)) return bad('bad_healer');
    if (!isCount(h.healing)) return bad('bad_number');
    out.healers.push({ name: h.name, healing: h.healing });
  }
  return { ok: true, client_fight_id: id, fight: out };
}

// `now` is injectable so the 30-day and 5-minute edges are testable.
function validateFightsBody(body, now = Date.now()) {
  if (!isPlainObject(body)) return fail(400, 'bad_body');
  if (body.schema !== SCHEMA) return fail(400, 'bad_schema');
  for (const k of Object.keys(body)) if (!TOP_KEYS.has(k)) return fail(400, 'unknown_key', k.slice(0, 40));

  const c = body.client;
  if (!isPlainObject(c) || typeof c.name !== 'string' || !CLIENT_NAME_RX.test(c.name)
      || typeof c.version !== 'string' || !CLIENT_VER_RX.test(c.version)) return fail(400, 'bad_client');
  if (typeof body.uploader_character !== 'string' || !UPLOADER_RX.test(body.uploader_character)) return fail(400, 'bad_uploader');
  if (!Array.isArray(body.fights) || body.fights.length === 0) return fail(400, 'bad_fights');
  if (body.fights.length > LIMITS.maxFights) return fail(400, 'too_many_fights');

  const ids = new Set();
  const fights = body.fights.map((f) => {
    const r = _validateFight(f, now);
    if (r.ok) {
      if (ids.has(r.client_fight_id)) return { ok: false, client_fight_id: r.client_fight_id, reason: 'duplicate_fight_id' };
      ids.add(r.client_fight_id);
    }
    return r;
  });
  return {
    ok: true,
    client: { name: c.name, version: c.version },
    uploader_character: body.uploader_character,
    fights,
  };
}

// The summary recordParse stores (and merge_encounter_players reads: name, damage, dps, duration, hasPets).
// A pet's damage folds into its owner (as the agent does); a pet with no owner is noise and is dropped.
function buildParsed(fight, client) {
  const by = new Map();
  const row = (name, cls) => {
    const k = name.toLowerCase();
    let r = by.get(k);
    if (!r) { r = { name, class: cls || null, direct: 0, pet: 0, hits: 0, maxHit: 0 }; by.set(k, r); }
    else if (!r.class && cls) r.class = cls;
    return r;
  };
  for (const c of fight.combatants) {
    if (c.is_pet) {
      if (!c.owner) continue;
      const r = row(c.owner, null);
      r.pet += c.damage; r.hits += c.hits; r.maxHit = Math.max(r.maxHit, c.max_hit);
    } else {
      const r = row(c.name, c.class);
      r.direct += c.damage; r.hits += c.hits; r.maxHit = Math.max(r.maxHit, c.max_hit);
    }
  }
  const duration = fight.duration;
  const players = [...by.values()]
    .map(r => {
      const damage = r.direct + r.pet;
      return {
        name: r.name, damage, directDamage: r.direct, petDamage: r.pet, hasPets: r.pet > 0,
        hits: r.hits, maxHit: r.maxHit, ...(r.class ? { class: r.class } : {}),
        duration, dps: duration > 0 ? Math.round(damage / duration) : 0,
      };
    })
    .filter(p => p.damage > 0)
    .sort((a, b) => b.damage - a.damage)
    .map((p, i) => ({ ...p, rank: i + 1 }));
  const totalDamage = players.reduce((s, p) => s + p.damage, 0);
  return {
    bossName: fight.target,
    duration,
    totalDamage,
    totalDps: duration > 0 ? Math.round(totalDamage / duration) : 0,
    players,
    healers: fight.healers.map(h => ({ name: h.name, healed: h.healing })),
    // Provenance rides inside the row too (the column `source` is the key the merge and the dedup index use).
    source: 'pipe_v1',
    client: { name: client.name, version: client.version },
    clientFightId: fight.client_fight_id,
    killed: fight.killed,
  };
}

// Tuning keys (the 60 s overlay_tuning map), defaulted and clamped. A bad value falls back to the default, never throws.
function pipeConfig(tune) {
  const t = tune || {};
  const num = (v, def, lo, hi) => {
    if (v === undefined || v === null || v === '') return def;
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
  };
  return {
    // Dark until switched on (flag_pipe_on = 1): the merge keeps the highest number per player from ANY source, so a
    // client's figures can outrank our agent's until source precedence lands. flag_pipe_off still wins over on.
    off:        Number(t.flag_pipe_off) >= 1 || !(Number(t.flag_pipe_on) >= 1),
    windowDays: num(t.pipe_window_days, 14, 1, 90),
    graceDays:  num(t.pipe_grace_days, 7, 0, 90),
    min:        num(t.pipe_min_contribution, 0.5, 0, 1),
  };
}

// The give-to-get rule. ratio = contributed / present, and 1 when there is nothing to contribute to. An account in its
// grace period (its first contribution of any kind is newer than graceDays, or it has none yet) is always allowed.
function contributionVerdict({ present, contributed, firstAt, now = Date.now(), min = 0.5, graceDays = 7 }) {
  const p = Math.max(0, Number(present) || 0);
  const c = Math.min(p, Math.max(0, Number(contributed) || 0));
  const ratio = p === 0 ? 1 : c / p;
  const firstMs = firstAt === null || firstAt === undefined || firstAt === '' ? NaN : (typeof firstAt === 'number' ? firstAt : Date.parse(firstAt));
  const grace = !Number.isFinite(firstMs) || (now - firstMs) < graceDays * 86400000;
  return { ratio, required: min, grace, allowed: grace || ratio >= min };
}

module.exports = { SCHEMA, LIMITS, validateFightsBody, buildParsed, pipeConfig, contributionVerdict };
