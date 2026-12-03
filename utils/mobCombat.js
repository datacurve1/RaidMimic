// utils/mobCombat.js — how fast and how hard a mob hits, what its spells do to a tank's raid, and which
// class has tanked it before (the guild lead, 2026-12-02: "mob attack speed into the target info ... suggest
// Warrior or knight tank, CH or fast heals ... use our past kills and who tanked").
//
// EVERYTHING HERE IS AN ESTIMATE FROM THE CATALOG, NOT A MEASUREMENT. The numbers are for a glance and a
// threshold; the tank's own avoidance, mitigation, haste and slows are not in them.
//
// attack_delay (eqemu_npc_types) is TENTHS of a second per attack round (PQDI shows Grummus at 18 = 1.8 s;
// the agent's charmPetDps reads it the same way). Measured on the mirror 2026-12-03: the commonest values are
// 20, 18, 16 and 30; raid targets (level 50+, raid_target) sit at a median of 18, 10% at 10 or less and a
// quarter at 13 or less. attack_count is -1 on 18,020 of 18,057 rows and 0 on the rest, so it is passed
// through but never used.
//
// Pure — no I/O — so the bot's mob-info endpoint and the tests share it.

const { parseSpecials } = require('./mobSpecials');

// special_abilities codes (MOB_SPECIAL_CODES): 5 Flurry, 6 Triple Attack, 7 Dual Wield.
const FLURRY = 5, TRIPLE = 6, DUAL = 7;

// Tunable allowances. Rampage is left out on purpose: it and Area Rampage hit people other than the tank.
const TRIPLE_ATTACKS = 3;      // a triple attacker swings up to three times a round
const DUAL_EXTRA = 1;          // dual wield: one more swing
const FLURRY_ALLOWANCE = 0.5;  // flurry: +50% on the round count, a rough average over its rounds

// {attack_delay, attack_count, mindmg, maxdmg, hits_every_s, attacks_per_round, max_dps_est, avg_dps_est}
// null fields where the catalog has no delay or no damage — never a guess.
function attackProfile(row) {
  const r = row || {};
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const delay = num(r.attack_delay);
  const mindmg = num(r.mindmg);
  const maxdmg = num(r.maxdmg);
  const sp = parseSpecials(r.special_abilities);
  let perRound = sp.has(TRIPLE) ? TRIPLE_ATTACKS : 1;
  if (sp.has(DUAL)) perRound += DUAL_EXTRA;
  if (sp.has(FLURRY)) perRound *= (1 + FLURRY_ALLOWANCE);
  const secs = delay != null && delay > 0 ? delay / 10 : null;
  const dps = (dmg) => (secs != null && dmg != null && dmg > 0 ? Math.round(dmg * perRound / secs) : null);
  return {
    attack_delay: delay,
    attack_count: num(r.attack_count),
    mindmg,
    maxdmg,
    hits_every_s: secs,
    attacks_per_round: Math.round(perRound * 100) / 100,
    max_dps_est: dps(maxdmg),
    avg_dps_est: dps(mindmg != null && maxdmg != null ? (mindmg + maxdmg) / 2 : null),
  };
}

// What the mob's castable spells (and procs) do to the people it hits. Rows carry the spell's effect slots as
// `eff` / `base` arrays (raw->eff, raw->base) or as effect_id_N / effect_base_value_N.
//   SPA 11  attack speed: base under 100 is a slow of (100 - base) percent (Tagar's Insects 80 = 20%).
//   SPA 15  mana: a negative base drains it (Mana Drain -10).
//   SPA 92  hate: a negative base cuts the target's hate (Concussion, Jolt) — the mob stops hitting the tank.
//   SPA 63  memory blur (a chance to wipe hate) — skipped when SPA 31 is in the same spell, which is a mez.
function _slots(s) {
  if (Array.isArray(s.eff)) return s.eff.map((e, i) => [Number(e), Number(Array.isArray(s.base) ? s.base[i] : 0)]);
  const out = [];
  for (let i = 1; i <= 12; i++) {
    if (s['effect_id_' + i] != null) out.push([Number(s['effect_id_' + i]), Number(s['effect_base_value_' + i])]);
  }
  return out;
}
function spellFlags(spellRows) {
  const out = { slows: false, slow_pct: null, drains_mana: false, mem_blur: false };
  for (const s of Array.isArray(spellRows) ? spellRows : []) {
    if (!s) continue;
    const slots = _slots(s);
    const detrimental = Number(s.good_effect) !== 1;
    const mez = slots.some(([e]) => e === 31);
    for (const [e, b] of slots) {
      if (e === 11 && detrimental && b > 0 && b < 100) {
        out.slows = true;
        out.slow_pct = Math.max(out.slow_pct || 0, 100 - b);
      } else if (e === 15 && detrimental && b < 0) out.drains_mana = true;
      else if (e === 92 && detrimental && b < 0) out.mem_blur = true;
      else if (e === 63 && !mez && b > 0) out.mem_blur = true;
    }
  }
  return out;
}

// Class name → the short codes the overlay shows. Anything else is dropped (never a character name).
const CLASS_CODES = {
  warrior: 'WAR', 'shadow knight': 'SHD', shadowknight: 'SHD', paladin: 'PAL', ranger: 'RNG', rogue: 'ROG',
  monk: 'MNK', bard: 'BRD', beastlord: 'BST', cleric: 'CLR', druid: 'DRU', shaman: 'SHM', enchanter: 'ENC',
  magician: 'MAG', necromancer: 'NEC', wizard: 'WIZ',
};
const classCode = (name) => CLASS_CODES[String(name || '').trim().toLowerCase()] || null;

// A fight's tank is the character who took the most damage, but only when that is clearly one body: at least
// this share of everything the raid took. A fight with no such body reads as "no tank", not a guess.
const TANK_SHARE_MIN = 0.5;
const TANK_CLASSES = new Set(['WAR', 'PAL', 'SHD']);

// encounters [{id, ended_at, is_wipe, classification}], taken [{encounter_id, character_name, dmg}] (one row
// per uploader — the largest per character wins), classOf(name) → class name or null.
// kills = confirmed kills (ended, not a wipe, not foreign/pvp); wipes = is_wipe or classification 'wipe'.
// by_class counts only the fights whose tank could be read; `read` says how many that was.
function tankHistory(encounters, taken, classOf) {
  let kills = 0, wipes = 0, read = 0;
  const byClass = {};
  const byEnc = new Map();
  for (const t of Array.isArray(taken) ? taken : []) {
    const d = Number(t && t.dmg);
    if (!(d > 0)) continue;
    const m = byEnc.get(t.encounter_id) || new Map();
    m.set(t.character_name, Math.max(m.get(t.character_name) || 0, d));
    byEnc.set(t.encounter_id, m);
  }
  for (const e of Array.isArray(encounters) ? encounters : []) {
    if (!e || e.classification === 'foreign' || e.classification === 'pvp') continue;
    const wipe = !!e.is_wipe || e.classification === 'wipe';
    const kill = !wipe && !!e.ended_at;
    if (!wipe && !kill) continue;   // still open, outcome unknown
    if (wipe) wipes++; else kills++;
    const m = byEnc.get(e.id);
    if (!m) continue;
    let top = null, total = 0;
    for (const [n, d] of m) { total += d; if (!top || d > top[1]) top = [n, d]; }
    if (!top || top[1] / total < TANK_SHARE_MIN) continue;
    const code = classCode(classOf(top[0]));
    // Only a plate tank counts (the guild lead asked "Warrior or knight"): a fight whose top taker is a pet owner,
    // a rampage victim or an off-tank of another class says nothing about which tank type works, so it is skipped.
    if (!code || !TANK_CLASSES.has(code)) continue;
    read++;
    const c = byClass[code] || (byClass[code] = { kills: 0, wipes: 0 });
    if (wipe) c.wipes++; else c.kills++;
  }
  if (!kills && !wipes) return null;
  return { kills, wipes, sample: read, by_class: byClass };
}

module.exports = { attackProfile, spellFlags, tankHistory, classCode, TANK_SHARE_MIN, FLURRY_ALLOWANCE };
