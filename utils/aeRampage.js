// utils/aeRampage.js — how wide is a mob's Area Rampage, and how often does it fire.
//
// WHY THIS FILE EXISTS (the guild lead, 2026-10-15: "how wide is area rampage for this mob?
// ... can we mark that area rampage on the map"). The catalog only says THAT a mob has Area
// Rampage (special ability 4); the reach is not stored anywhere, it falls out of the server's
// rules. Project Quarm runs EQMacEmu, so this re-implements, in our own words, the four rules
// that decide it:
//
//   1. Who is hit. When the mob rampages it walks its hate list and hits every member that is
//      inside its combat range — except the mob's current target, unless that target is the only
//      one on the list (so the tank is spared, a lone tank is not). Feigned players are skipped.
//      The distance is measured from the MOB, centre to centre, and the server's
//      Combat:AERampageAvoidanceDistance is added to it before the test: 10 since Quarm's
//      2026-10-20 change (EQMacEmu d6d9f44, "AE rampage avoidance rule"; zone/hate_list.cpp
//      HateList::AreaRampage), 0.5 before it. So Area Rampage reaches 10 short of the mob's melee
//      range, and melee standing in that last 10 can hit without being rampaged (the guild lead,
//      2026-12-09: "a green band for range where melee can hit the target but not get hit").
//      This file said 0.5 until 2026-12-09.
//   2. What "combat range" is (zone/aggro.cpp NPC::CombatRange). 0.75 × (the mob's bounding
//      radius + the victim's), never under 14, plus 2 when the mob is standing still, plus the
//      difference of the two MODEL height offsets (Mob::CalcZOffset: size, capped at 20, / 5 ×
//      3.125; 20 for a lava dragon, wurm or ghost dragon), never over 75 (60 for a mob that cannot
//      move at all). That height term is part of the range on flat ground too; until 2026-12-09
//      this file mistook it for the difference in where they stand and left it out.
//      A PLAYER's reach on the mob is Client::CombatRange: the same, but the +2 always applies.
//      Players are radius 5 whatever their size, but their height offset follows their size, so
//      the figures here take the playable sizes 3 (gnome) to 9 (ogre) and give the answer that is
//      safe for all of them: the widest Area Rampage and mob reach, the shortest player reach.
//   3. Bounding radius. A base figure by race (6.0 unless the race table below says otherwise),
//      then scaled by size / 5. The twelve classic playable races, Iksar and Vah Shir are fixed
//      at radius 5 and size 5 whatever the catalog says; a bat, a lava dragon and a wurm have
//      their size replaced; a few dragon bodies carry a larger base radius.
//   4. How often. Ability 4's first parameter is the chance per attack round in percent (blank
//      or 0 means 20), the second the most people it hits (blank or 0 means everyone in range),
//      the third the damage as a percent of a normal round (blank or 0 means 100).
//
// Worked example: A_Recuso_Degenerate (race 237, size 12, ability `4,1,5`): radius 6 × 12 / 5 =
// 14.4, height offset 12 / 5 × 3.125 = 7.5; a size-3 player's offset is 1.875, a size-9 one's
// 5.625, so the height term is 1.875 to 5.625. Its reach on a player: 0.75 × (14.4 + 5) = 14.55,
// + 2 standing, + 5.625 = 22.175 (20.175 walking). Area Rampage: that less 10 = 12.175 (10.175
// walking). A player reaches it from 14.55 + 2 + 1.875 = 18.425: the band is 12.175 to 18.425.
//
// REGULAR RAMPAGE sits in the same file (the guild lead, 2026-10-15: "show regular rampage range
// too"). It is a different animal: it hits ONE entity per round, the first on the mob's rampage
// list who is not its current target, not feigned, and within `range` of the mob (plain distance,
// no radii, no height term). Ability 3's first parameter is the chance per attack round in percent
// (blank or 0 means 20), the second the range (blank or under 1 means 75), the third the damage
// as a percent of a normal round (blank or 0 means 100).
//
// Pure — no I/O — so the bot's mob-info endpoint and the tests share it.

const { parseSpecials } = require('./mobSpecials');

const AREA_RAMPAGE_CODE = 4;
const RAMPAGE_CODE = 3;
const DEFAULT_RAMPAGE_RANGE = 75;
const PLAYER_RADIUS = 5;          // a player is always radius 5 (a playable race, size 5)
const AE_AVOID = 10;              // Combat:AERampageAvoidanceDistance (rule default, ruletypes.h)
const PLAYER_SIZES = [3, 9];      // gnome .. ogre: the playable sizes a player's height offset runs between
const Z_SIZE_MAX = 20;            // Map:BestZSizeMax
const Z_FIXED_RACES = new Set([49, 158, 196]);   // lava dragon, wurm, ghost dragon: offset 20 whatever the size

const DEFAULT_RADIUS = 6.0;
const DEFAULT_CHANCE = 20;
const DEFAULT_DAMAGE_PCT = 100;

// Races whose radius AND size are fixed: the playable ones (human .. gnome, Iksar, Vah Shir).
const FIXED_PLAYABLE_RACES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 128, 130]);
// Races whose catalog size is ignored in favour of one figure.
const SIZE_OVERRIDE = { 34: 5.0, 49: 32.5, 158: 16.0 };
// Races whose base radius is not the default 6.0.
const BASE_RADIUS = { 19: 10.48, 184: 9.48, 192: 10.48, 195: 9.48, 196: 9.48, 198: 9.48 };

// The mob's bounding radius, or null when the size is unknown (we do not guess a size).
function boundingRadius(race, size) {
  const r = Number(race);
  if (FIXED_PLAYABLE_RACES.has(r)) return PLAYER_RADIUS;
  const s = SIZE_OVERRIDE[r] != null ? SIZE_OVERRIDE[r] : (size == null ? NaN : Number(size));
  if (!Number.isFinite(s) || s <= 0) return null;
  const base = BASE_RADIUS[r] != null ? BASE_RADIUS[r] : DEFAULT_RADIUS;
  return base * s / 5;
}

// A model's height offset (Mob::CalcZOffset). A tiger's is scaled by 0.45 (the server does the same for a genderless
// wolf, whose gender the catalog row here does not carry). Null when the size is unknown.
function zOffset(race, size) {
  const r = Number(race);
  if (Z_FIXED_RACES.has(r)) return 20;
  let s = size == null ? NaN : Number(size);
  if (!Number.isFinite(s) || s <= 0) return null;
  if (s > Z_SIZE_MAX) s = Z_SIZE_MAX;
  return r === 63 ? s / 5 * 3.125 * 0.45 : s / 5 * 3.125;
}
// The height term against a player of any playable size: { min, max }.
function playerZDiff(mobZ) {
  const pz = PLAYER_SIZES.map(s => s / 5 * 3.125);
  const lo = Math.min(...pz), hi = Math.max(...pz);
  const max = Math.max(Math.abs(mobZ - lo), Math.abs(mobZ - hi));
  const min = mobZ >= lo && mobZ <= hi ? 0 : Math.min(Math.abs(mobZ - lo), Math.abs(mobZ - hi));
  return { min, max };
}
// The mob's combat range against a player (NPC::CombatRange), safe for every playable size. Null without a size.
function mobMeleeRange(race, size, opts) {
  const o = opts || {};
  const mob = boundingRadius(race, size), z = zOffset(race, size);
  if (mob == null || z == null) return null;
  let range = 0.75 * (mob + PLAYER_RADIUS);
  if (range < 14) range = 14;
  if (!o.moving) range += 2;
  range += playerZDiff(z).max;
  const cap = o.rooted ? 60 : 75;
  if (range > cap) range = cap;
  return range;
}
// How far a player can stand and still hit the mob (Client::CombatRange: +2 always, cap 75), safe for every playable size.
function playerMeleeRange(race, size) {
  const mob = boundingRadius(race, size), z = zOffset(race, size);
  if (mob == null || z == null) return null;
  let range = 0.75 * (mob + PLAYER_RADIUS);
  if (range < 14) range = 14;
  range += 2 + playerZDiff(z).min;
  return range > 75 ? 75 : range;
}
// How far from the mob a player can stand and still be hit by its Area Rampage, in map units: its combat range less
// the avoidance distance (rule 1). opts.moving: true while the mob is walking (no +2); opts.rooted: the mob can never
// move (cap 60). Never under 0. Null when the mob's size is unknown.
function aeRampageRadius(race, size, opts) {
  const range = mobMeleeRange(race, size, opts);
  return range == null ? null : Math.max(0, range - AE_AVOID);
}

// Ability 4's parameters from an `eqemu_npc_types.special_abilities` string, or null when the mob
// has no Area Rampage. targets is null for "everyone in range".
function aeRampageParams(specialAbilities) {
  const ab = parseSpecials(specialAbilities).get(AREA_RAMPAGE_CODE);
  if (!ab) return null;
  const n = (i) => { const v = parseInt(ab.params[i], 10); return Number.isFinite(v) && v > 0 ? v : null; };
  return {
    chance: n(0) != null ? n(0) : DEFAULT_CHANCE,
    targets: n(1),
    damagePct: n(2) != null ? n(2) : DEFAULT_DAMAGE_PCT,
  };
}

// The mob-info field: { radius_still, radius_moving, chance, targets, damage_pct }, or null when
// the row has no Area Rampage or no usable size. Radii are rounded to 2 places.
function aeRampageInfo(row) {
  const p = aeRampageParams(row && row.special_abilities);
  if (!p) return null;
  const rooted = row.runspeed != null && Number(row.runspeed) === 0;
  const still = aeRampageRadius(row.race, row.size, { moving: false, rooted });
  const moving = aeRampageRadius(row.race, row.size, { moving: true, rooted });
  if (still == null || moving == null) return null;
  const r2 = (x) => Math.round(x * 100) / 100;
  return { radius_still: r2(still), radius_moving: r2(moving), chance: p.chance, targets: p.targets, damage_pct: p.damagePct,
    avoid: AE_AVOID };
}

// The mob-info field `reach` (the guild lead, 2026-11-25: "show where the mob is with the target info, how large it is and its
// attack range"): { radius, melee, melee_moving }, or null when the size is unknown. `radius` is its bounding radius (how big
// it is); `melee` is how far from its centre it can hit a player while it stands, `melee_moving` while it walks: rule 2 above,
// the combat range an Area Rampage is measured against, so every NPC has one whether or not it rampages. `player_melee` is
// how far out a player still hits it (2026-12-09, for the Map's band between Area Rampage and melee), `z_offset` its model
// height offset. Rounded to 2 places.
function reachInfo(row) {
  if (!row) return null;
  const radius = boundingRadius(row.race, row.size);
  const rooted = row.runspeed != null && Number(row.runspeed) === 0;
  const still = mobMeleeRange(row.race, row.size, { moving: false, rooted });
  const moving = mobMeleeRange(row.race, row.size, { moving: true, rooted });
  const player = playerMeleeRange(row.race, row.size);
  if (radius == null || still == null || moving == null || player == null) return null;
  const r2 = (x) => Math.round(x * 100) / 100;
  return { radius: r2(radius), melee: r2(still), melee_moving: r2(moving), player_melee: r2(player),
    z_offset: r2(zOffset(row.race, row.size)) };
}

// Ability 3 (regular Rampage) from a `special_abilities` string, or null when the mob has none.
function rampageParams(specialAbilities) {
  const ab = parseSpecials(specialAbilities).get(RAMPAGE_CODE);
  if (!ab) return null;
  const n = (i) => { const v = parseInt(ab.params[i], 10); return Number.isFinite(v) && v > 0 ? v : null; };
  return {
    chance: n(0) != null ? n(0) : DEFAULT_CHANCE,
    range: n(1) != null ? n(1) : DEFAULT_RAMPAGE_RANGE,
    damagePct: n(2) != null ? n(2) : DEFAULT_DAMAGE_PCT,
  };
}

// The mob-info field for regular Rampage: { range, chance, damage_pct }, or null without the ability.
function rampageInfo(row) {
  const p = rampageParams(row && row.special_abilities);
  return p ? { range: p.range, chance: p.chance, damage_pct: p.damagePct } : null;
}

module.exports = { boundingRadius, zOffset, mobMeleeRange, playerMeleeRange, aeRampageRadius, aeRampageParams, aeRampageInfo,
  rampageParams, rampageInfo, reachInfo, PLAYER_RADIUS, AE_AVOID };
