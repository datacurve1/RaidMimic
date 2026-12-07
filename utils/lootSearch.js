// utils/lootSearch.js — "has anyone looted <item>?" (the Mimic Loot tab's search field).
//
// The guild lead, 2026-12-06: "add a search field for loot to find if anyone has looted a specific item."
//
// Searches ALL recorded loot, not a window: looted_items (what a raider's own log saw; `source: 'log'`) and
// opendkp_loot (what OpenDKP awarded; `source: 'dkp'`). Guild-scope data shown by name on night-loot already, so
// the same rule applies: no exclude_from_stats filter on read. Lines the looter's own agent flagged from_own_pet
// are not loot and never appear.
//
// The query text goes into a PostgREST ilike filter, so it is validated BEFORE it is quoted: letters, digits, space
// and the punctuation EQ item names use (' ` - , . : ( ) ). Wildcards (% _ *), backslash, double quote and control
// characters are refused rather than escaped, so the filter value is always one literal contains-match.
// Everything returned is plain polarity: nodrop: true = NO DROP (lookupItemValues inverts the mirror's column).

'use strict';

const { lookupItemValues } = require('./lootValue');

const Q_MIN = 3;
const Q_MAX = 60;
const LIMIT_DEFAULT = 50;
const LIMIT_MAX = 200;
const DISTINCT_MAX = 10;
const Q_OK = /^[\p{L}\p{N} '`\-,.:()]+$/u;

// → { q } (trimmed, whitespace collapsed) or { error: 'too_short' | 'too_long' | 'bad_chars' }
function normalizeLootQuery(raw) {
  const q = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (q.length < Q_MIN) return { error: 'too_short' };
  if (q.length > Q_MAX) return { error: 'too_long' };
  if (!Q_OK.test(q)) return { error: 'bad_chars' };
  return { q };
}

function clampLootLimit(v) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 1) return LIMIT_DEFAULT;
  return Math.min(n, LIMIT_MAX);
}

// The PostgREST contains-match value for an already-validated q: *q* with the text percent-encoded.
function ilikeContains(q) {
  return '*' + encodeURIComponent(q) + '*';
}

// supabase: utils/supabase (injected for tests). Returns the route body; throws when a read fails, so the caller's
// 60 s cache never holds a hollow answer ("nobody has looted it" must mean the read worked).
async function searchLoot(supabase, guildId, qRaw, limitRaw, { nowMs = Date.now() } = {}) {
  const n = normalizeLootQuery(qRaw);
  if (n.error) { const e = new Error('loot-search: ' + n.error); e.code = n.error; throw e; }
  const q = n.q;
  const limit = clampLootLimit(limitRaw);
  const g = encodeURIComponent(guildId);
  const match = ilikeContains(q);
  // One extra row each so `truncated` is exact.
  const [logRows, dkpRows] = await Promise.all([
    supabase.select('looted_items',
      `guild_id=eq.${g}&item_name=ilike.${match}&or=(from_own_pet.is.null,from_own_pet.eq.false)`
      + `&select=looter_character,item_name,zone,looted_at&order=looted_at.desc&limit=${limit + 1}`),
    supabase.select('opendkp_loot',
      `guild_id=eq.${g}&item_name=ilike.${match}`
      + `&select=raid_id,item_name,character_name,dkp&order=raid_id.desc&limit=${limit + 1}`),
  ]);
  if (!Array.isArray(logRows) || !Array.isArray(dkpRows)) throw new Error('loot-search: looted_items / opendkp_loot fetch failed');

  // The raid date for a DKP award. A failed read leaves `at` null, it does not take the answer down.
  const raidIds = [...new Set(dkpRows.map(r => r?.raid_id).filter(id => Number.isFinite(Number(id))).map(Number))];
  const raidTs = new Map();
  if (raidIds.length) {
    const raids = await supabase.select('opendkp_raids',
      `guild_id=eq.${g}&raid_id=in.(${raidIds.join(',')})&select=raid_id,ts&limit=${raidIds.length}`);
    if (Array.isArray(raids)) for (const r of raids) raidTs.set(Number(r.raid_id), r.ts || null);
  }

  const rows = [];
  for (const l of logRows) {
    if (!l?.item_name || !l?.looter_character) continue;
    rows.push({ item: l.item_name, character: l.looter_character, zone: l.zone || null, at: l.looted_at || null, source: 'log' });
  }
  for (const d of dkpRows) {
    if (!d?.item_name || !d?.character_name) continue;
    rows.push({ item: d.item_name, character: d.character_name, zone: null, at: raidTs.get(Number(d.raid_id)) || null, source: 'dkp', dkp: Number(d.dkp) || 0 });
  }
  // Newest first across both sources; a record with no date sorts last.
  const t = (r) => { const ms = Date.parse(r.at); return Number.isFinite(ms) ? ms : -Infinity; };
  rows.sort((a, b) => t(b) - t(a));
  const truncated = rows.length > limit;
  const results = rows.slice(0, limit);

  const { values } = await lookupItemValues(supabase, results.map(r => r.item), { nowMs });
  const out = results.map(r => {
    const v = values.get(r.item) || null;
    return { ...r, value_cp: v ? v.value_cp : null, nodrop: v ? v.nodrop === true : false };
  });
  const distinct_items = [...new Set(out.map(r => r.item))].slice(0, DISTINCT_MAX);
  return { ok: true, q, results: out, distinct_items, truncated };
}

module.exports = { Q_MIN, Q_MAX, LIMIT_DEFAULT, LIMIT_MAX, normalizeLootQuery, clampLootLimit, ilikeContains, searchLoot };
