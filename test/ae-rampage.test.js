// How wide is a mob's Area Rampage (the guild lead, 2026-10-15). REAL-IMPORT for the maths in
// utils/aeRampage.js; the last block reads index.js (comments stripped) to prove mob-info carries
// the result. The rule is Project Quarm's server (EQMacEmu, read at 9e21529): combat range = 0.75 x
// (mob radius + player radius 5), at least 14, +2 while the mob stands still, + the difference of the
// two model height offsets, at most 75 (60 if it can never move); Area Rampage reaches that less the
// 10-unit Combat:AERampageAvoidanceDistance (d6d9f44, 2026-10-20). The mob's radius is a per-race base
// (6.0 by default) x size / 5. Player sizes 3..9: the widest mob reach, the shortest player reach.
//
// Worked example, A_Recuso_Degenerate (eqemu_npc_types id 211045): race 237, size 12, ability
// `4,1,5`: radius 14.4, height offset 7.5; mob reach 22.175 standing / 20.175 walking, Area Rampage
// 12.175 / 10.175, player reach 18.425, 5% per round.
//
// Run: npx vitest run test/ae-rampage.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BOT_INDEX, stripJs } from './_source-slice.js';

const require = createRequire(import.meta.url);
const ae = require('../utils/aeRampage.js');

describe('boundingRadius', () => {
  it('scales the default 6.0 by size / 5 (Recuso: race 237, size 12)', () => {
    expect(ae.boundingRadius(237, 12)).toBeCloseTo(14.4, 5);
    expect(ae.boundingRadius(237, 5)).toBeCloseTo(6, 5);
  });

  it('fixes the playable races at radius 5 whatever the catalog size says', () => {
    for (const race of [1, 8, 12, 128, 130]) {
      expect(ae.boundingRadius(race, 12)).toBe(5);
      expect(ae.boundingRadius(race, null)).toBe(5);
    }
  });

  it('uses a different base radius for the races that differ (Velious dragons 9.48)', () => {
    expect(ae.boundingRadius(184, 5)).toBeCloseTo(9.48, 5);
    expect(ae.boundingRadius(184, 10)).toBeCloseTo(18.96, 5);
    expect(ae.boundingRadius(19, 5)).toBeCloseTo(10.48, 5);
  });

  it('replaces the size for a lava dragon (32.5), wurm (16) and bat (5)', () => {
    expect(ae.boundingRadius(49, 1)).toBeCloseTo(39, 5);
    expect(ae.boundingRadius(158, 99)).toBeCloseTo(19.2, 5);
    expect(ae.boundingRadius(34, 20)).toBeCloseTo(6, 5);
  });

  it('is null when the size is unknown rather than a guess', () => {
    expect(ae.boundingRadius(237, null)).toBeNull();
    expect(ae.boundingRadius(237, 0)).toBeNull();
    expect(ae.boundingRadius(237, 'x')).toBeNull();
  });
});

describe('zOffset (Mob::CalcZOffset)', () => {
  it('is size / 5 x 3.125, the size capped at 20', () => {
    expect(ae.zOffset(237, 12)).toBeCloseTo(7.5, 5);
    expect(ae.zOffset(237, 70)).toBeCloseTo(12.5, 5);
  });
  it('is 20 for a lava dragon, wurm and ghost dragon, and 0.45 of it for a tiger', () => {
    for (const race of [49, 158, 196]) expect(ae.zOffset(race, 1)).toBe(20);
    expect(ae.zOffset(63, 10)).toBeCloseTo(2.8125, 5);
  });
  it('is null with no size', () => { expect(ae.zOffset(237, null)).toBeNull(); });
});

describe('aeRampageRadius', () => {
  it('Recuso: its reach less the 10-unit avoidance: 10.175 while moving, 12.175 standing', () => {
    expect(ae.AE_AVOID).toBe(10);
    expect(ae.aeRampageRadius(237, 12, { moving: true })).toBeCloseTo(10.175, 5);
    expect(ae.aeRampageRadius(237, 12, { moving: false })).toBeCloseTo(12.175, 5);
    expect(ae.aeRampageRadius(237, 12)).toBeCloseTo(12.175, 5);   // standing is the default
  });

  it('carries the height term on flat ground: the widest one, against a size-3 player', () => {
    // Recuso's offset 7.5 against a gnome's 1.875 = 5.625; against an ogre's 5.625 it would be 1.875.
    expect(ae.mobMeleeRange(237, 12)).toBeCloseTo(14.55 + 2 + 5.625, 5);
  });

  it('never goes under 14 (+2 standing) before the height term and the avoidance', () => {
    // radius 6 x 1/5 = 1.2 -> 0.75 x 6.2 = 4.65, lifted to 14; offset 0.625 against an ogre's 5.625 = 5
    expect(ae.aeRampageRadius(237, 1, { moving: true })).toBe(9);
    expect(ae.aeRampageRadius(237, 1, { moving: false })).toBe(11);
  });

  it('caps the range at 75, and 60 for a mob that can never move, before taking the 10 off', () => {
    expect(ae.aeRampageRadius(237, 200, { moving: true })).toBe(65);
    expect(ae.aeRampageRadius(237, 200, { moving: false })).toBe(65);
    expect(ae.aeRampageRadius(237, 200, { moving: false, rooted: true })).toBe(50);
  });

  it('a mob of a playable race: 14 + its offset 3.125 against a gnome (2.5 short of the ogre side) - 10', () => {
    expect(ae.aeRampageRadius(1, 5, { moving: true })).toBeCloseTo(6.5, 5);
  });

  it('is null when the size is unknown', () => {
    expect(ae.aeRampageRadius(237, null)).toBeNull();
  });
});

describe('aeRampageParams', () => {
  it('reads chance, targets and damage from ability 4 (Recuso: 4,1,5)', () => {
    expect(ae.aeRampageParams('1,1^4,1,5^31,1')).toEqual({ chance: 5, targets: null, damagePct: 100 });
    expect(ae.aeRampageParams('4,1,10,3,50')).toEqual({ chance: 10, targets: 3, damagePct: 50 });
  });

  it('defaults to 20% / everyone / 100% when the parameters are blank or 0', () => {
    expect(ae.aeRampageParams('4,1')).toEqual({ chance: 20, targets: null, damagePct: 100 });
    expect(ae.aeRampageParams('4,1,0,0,0')).toEqual({ chance: 20, targets: null, damagePct: 100 });
    expect(ae.aeRampageParams('4,1,,,')).toEqual({ chance: 20, targets: null, damagePct: 100 });
  });

  it('is null without ability 4, switched off, or with no string at all', () => {
    expect(ae.aeRampageParams('1,1^3,1')).toBeNull();
    expect(ae.aeRampageParams('4,0,5')).toBeNull();
    expect(ae.aeRampageParams('')).toBeNull();
    expect(ae.aeRampageParams(null)).toBeNull();
  });
});

describe('aeRampageInfo (the mob-info field)', () => {
  const recuso = { race: 237, size: 12, special_abilities: '4,1,5', runspeed: 1.25 };

  it('Recuso: both radii, chance 5, everyone, 100%, and the avoidance it was worked with', () => {
    expect(ae.aeRampageInfo(recuso)).toEqual({
      radius_still: 12.17, radius_moving: 10.17, chance: 5, targets: null, damage_pct: 100, avoid: 10,
    });
  });

  it('is null for a mob without Area Rampage or without a size', () => {
    expect(ae.aeRampageInfo({ ...recuso, special_abilities: '3,1' })).toBeNull();
    expect(ae.aeRampageInfo({ ...recuso, size: null })).toBeNull();
    expect(ae.aeRampageInfo(null)).toBeNull();
  });

  it('caps a rooted mob (runspeed 0) at 60 before the 10 comes off', () => {
    const r = ae.aeRampageInfo({ race: 237, size: 200, special_abilities: '4,1', runspeed: 0 });
    expect(r.radius_still).toBe(50);
    expect(ae.aeRampageInfo({ race: 237, size: 200, special_abilities: '4,1', runspeed: 1 }).radius_still).toBe(65);
  });
});

describe('reachInfo (the mob-info `reach` field: size and melee reach, for the Mimic radar)', () => {
  it('Recuso: radius 14.4, hits at 22.17 standing and 20.17 walking, a player hits it from 18.42', () => {
    const want = { radius: 14.4, melee: 22.17, melee_moving: 20.17, player_melee: 18.42, z_offset: 7.5 };
    expect(ae.reachInfo({ race: 237, size: 12, runspeed: 1.25 })).toEqual(want);
    expect(ae.reachInfo({ race: 237, size: 12, special_abilities: '4,1,5', runspeed: 1.25 })).toEqual(want);
  });
  it('leaves a band where every player size hits and Area Rampage does not reach (10 less the size spread)', () => {
    const r = ae.reachInfo({ race: 237, size: 12, runspeed: 1 });
    const a = ae.aeRampageInfo({ race: 237, size: 12, special_abilities: '4,1', runspeed: 1 });
    expect(r.player_melee - a.radius_still).toBeCloseTo(6.25, 1);   // 10 - (5.625 - 1.875)
  });
  it('a player needs no height term against a mob whose offset sits among the players\' (size 7)', () => {
    expect(ae.reachInfo({ race: 237, size: 7 }).player_melee).toBe(16);
  });
  it('a playable race is radius 5 whatever its size; the height term follows the size', () => {
    expect(ae.reachInfo({ race: 1, size: 30 })).toEqual({ radius: 5, melee: 26.63, melee_moving: 24.63, player_melee: 22.88, z_offset: 12.5 });
  });
  it('a player\'s reach is capped at 75 too (Client::CombatRange), rooted mob or not', () => {
    expect(ae.reachInfo({ race: 237, size: 200, runspeed: 0 }).player_melee).toBe(75);
    expect(ae.playerMeleeRange(237, 200)).toBe(75);
  });
  it('a rooted mob is capped at 60, a mobile one at 75', () => {
    expect(ae.reachInfo({ race: 237, size: 200, runspeed: 0 }).melee).toBe(60);
    expect(ae.reachInfo({ race: 237, size: 200, runspeed: 1 }).melee).toBe(75);
  });
  it('is null with no size or no row', () => {
    expect(ae.reachInfo({ race: 237, size: null })).toBeNull();
    expect(ae.reachInfo(null)).toBeNull();
  });
});

describe('rampageParams (regular Rampage, ability 3)', () => {
  it('reads chance, range and damage from the parameters', () => {
    expect(ae.rampageParams('1,1^3,1,10,40,50^31,1')).toEqual({ chance: 10, range: 40, damagePct: 50 });
  });

  it('defaults a blank or zero parameter: 20% chance, range 75, 100% damage', () => {
    expect(ae.rampageParams('3,1')).toEqual({ chance: 20, range: 75, damagePct: 100 });
    expect(ae.rampageParams('3,1,0,0,0')).toEqual({ chance: 20, range: 75, damagePct: 100 });
    expect(ae.rampageParams('3,1,,,')).toEqual({ chance: 20, range: 75, damagePct: 100 });
    expect(ae.rampageParams('3,1,30')).toEqual({ chance: 30, range: 75, damagePct: 100 });
  });

  it('treats a negative range as the 75 default', () => {
    expect(ae.rampageParams('3,1,20,-5').range).toBe(75);
  });

  it('is null without ability 3 (Area Rampage alone does not count)', () => {
    expect(ae.rampageParams('1,1^4,1,5')).toBeNull();
    expect(ae.rampageParams('3,0,10')).toBeNull();
    expect(ae.rampageParams('')).toBeNull();
    expect(ae.rampageParams(null)).toBeNull();
  });

  it('rampageInfo is the mob-info shape, and needs no size', () => {
    expect(ae.rampageInfo({ special_abilities: '3,1,15,60,80', size: null })).toEqual({ range: 60, chance: 15, damage_pct: 80 });
    expect(ae.rampageInfo({ special_abilities: '4,1,5' })).toBeNull();
    expect(ae.rampageInfo(null)).toBeNull();
  });
});

describe('mob-info wiring', () => {
  const src = stripJs(fs.readFileSync(BOT_INDEX, 'utf8'));

  it('mobSpecials hands the bot the same answer', () => {
    const ms = require('../utils/mobSpecials.js');
    expect(ms.aeRampageInfo({ race: 237, size: 12, special_abilities: '4,1,5', runspeed: 1 }).radius_still).toBe(12.17);
  });

  it('selects size with the race and builds ae_rampage from the picked row', () => {
    expect(src).toMatch(/see_improved_hide,race,size,gender(,[a-z_]+)*&limit=200/);
    expect(src).toMatch(/const aeRampage = mobSpecials\.aeRampageInfo\(r\);/);
    expect(src).toMatch(/\.\.\.\(aeRampage \? \{ ae_rampage: aeRampage \} : \{\}\)/);
    expect(src).toMatch(/const rampage = mobSpecials\.rampageInfo\(r\);/);
    expect(src).toMatch(/\.\.\.\(rampage \? \{ rampage \} : \{\}\)/);
  });

  it('mobSpecials hands the bot the regular Rampage answer too', () => {
    const ms = require('../utils/mobSpecials.js');
    expect(ms.rampageInfo({ special_abilities: '3,1,10,45' })).toEqual({ range: 45, chance: 10, damage_pct: 100 });
  });
});
