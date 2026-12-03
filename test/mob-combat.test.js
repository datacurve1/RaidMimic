// test/mob-combat.test.js — attack speed, spell effects and past tanks on the mob-info row (utils/mobCombat.js).
//
// The guild lead, 2026-12-02: "mob attack speed into the target info ... suggestions on Warrior or knight tank,
// CH or fast heals ... use our past kills and who tanked." Real rows: #Warlord_Gintolaken (npc 222038, delay 11,
// 551-2212, special_abilities with Dual Wield 7); spell effect slots as the eqemu_spells mirror stores them.
//
// Run: npx vitest run test/mob-combat.test.js

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readSource, sliceBlock, BOT_INDEX } from './_source-slice.js';

const nodeRequire = createRequire(import.meta.url);
const mc = nodeRequire('../utils/mobCombat.js');
const ms = nodeRequire('../utils/mobSpecials.js');

const GINTO = { id: 222038, name: '#Warlord_Gintolaken', class: 1, level: 77, mindmg: 551, maxdmg: 2212, attack_delay: 11, attack_count: -1,
  special_abilities: '1,1^2,1^4,1,20^7,1^8,1^13,1^14,1^15,1^16,1^21,1^23,1^31,1^46,1', npc_spells_id: 633 };

describe('attackProfile', () => {
  it('reads attack_delay as tenths of a second', () => {
    const a = mc.attackProfile(GINTO);
    expect(a.hits_every_s).toBe(1.1);
    expect(a.attack_count).toBe(-1);
  });
  it('Gintolaken: dual wield doubles the round, 2212 x 2 / 1.1 s', () => {
    const a = mc.attackProfile(GINTO);
    expect(a.attacks_per_round).toBe(2);
    expect(a.max_dps_est).toBe(4022);
    expect(a.avg_dps_est).toBe(2512);
  });
  it('a plain mob is one swing a round', () => {
    const a = mc.attackProfile({ mindmg: 10, maxdmg: 100, attack_delay: 20, special_abilities: '' });
    expect(a).toMatchObject({ hits_every_s: 2, attacks_per_round: 1, max_dps_est: 50 });
  });
  it('flurry adds the allowance; rampage adds nothing (it hits other people)', () => {
    const f = mc.attackProfile({ maxdmg: 100, attack_delay: 10, special_abilities: '5,1' });
    expect(f.attacks_per_round).toBe(1.5);
    expect(f.max_dps_est).toBe(150);
    expect(mc.attackProfile({ maxdmg: 100, attack_delay: 10, special_abilities: '3,1^4,1' }).attacks_per_round).toBe(1);
  });
  it('triple attack is three swings', () => {
    expect(mc.attackProfile({ maxdmg: 100, attack_delay: 10, special_abilities: '6,1' }).attacks_per_round).toBe(3);
  });
  it('no delay or no damage gives null, never a guess', () => {
    const a = mc.attackProfile({ maxdmg: 100, attack_delay: 0 });
    expect(a.hits_every_s).toBeNull();
    expect(a.max_dps_est).toBeNull();
    expect(mc.attackProfile({ attack_delay: 20 }).max_dps_est).toBeNull();
    expect(mc.attackProfile(null).hits_every_s).toBeNull();
  });
});

describe('spellFlags', () => {
  const sp = (eff, base, extra = {}) => ({ good_effect: 0, eff, base, ...extra });
  it('a slow is attack speed under 100, strongest wins', () => {
    const f = mc.spellFlags([sp([10, 11, 35], [0, 80, 9]), sp([3, 11, 79, 116], [10, 10, -3000, 36])]);
    expect(f).toMatchObject({ slows: true, slow_pct: 90 });
  });
  it('haste (over 100) is not a slow', () => {
    expect(mc.spellFlags([sp([11], [130])]).slows).toBe(false);
  });
  it('mana drain is a negative SPA 15; a positive one is not', () => {
    expect(mc.spellFlags([sp([15], [-10])]).drains_mana).toBe(true);
    expect(mc.spellFlags([sp([15], [10], { good_effect: 1 })]).drains_mana).toBe(false);
  });
  it('a hate cut (SPA 92 negative) and memory blur (63) set mem_blur; a mez does not', () => {
    expect(mc.spellFlags([sp([92], [-500])]).mem_blur).toBe(true);
    expect(mc.spellFlags([{ good_effect: 1, eff: [63], base: [15] }]).mem_blur).toBe(true);
    expect(mc.spellFlags([sp([31, 63], [2, 1])]).mem_blur).toBe(false);
    expect(mc.spellFlags([sp([92], [100])]).mem_blur).toBe(false);
  });
  it('reads proc rows that carry effect_id_N / effect_base_value_N', () => {
    const f = mc.spellFlags([{ effect_id_1: 11, effect_base_value_1: 70, effect_id_2: 254, effect_base_value_2: 0 }]);
    expect(f).toMatchObject({ slows: true, slow_pct: 30 });
  });
  it('nothing in, nothing flagged', () => {
    expect(mc.spellFlags([])).toEqual({ slows: false, slow_pct: null, drains_mana: false, mem_blur: false });
    expect(mc.spellFlags(undefined).slows).toBe(false);
  });
});

describe('tankHistory', () => {
  const cls = { Aa: 'Warrior', Bb: 'Shadow Knight', Cc: 'Cleric', Dd: 'Warrior' };
  const classOf = (n) => cls[n];
  const done = (id, extra = {}) => ({ id, ended_at: '2026-11-01T00:00:00Z', is_wipe: false, classification: null, ...extra });
  const t = (id, n, dmg) => ({ encounter_id: id, character_name: n, dmg: String(dmg) });

  it('counts the top damage taker by class, kills and wipes apart', () => {
    const h = mc.tankHistory(
      [done(1), done(2), done(3), done(4, { is_wipe: true })],
      [t(1, 'Aa', 9000), t(1, 'Cc', 500), t(2, 'Aa', 8000), t(3, 'Bb', 7000), t(4, 'Aa', 5000)],
      classOf);
    expect(h).toEqual({ kills: 3, wipes: 1, sample: 4, by_class: { WAR: { kills: 2, wipes: 1 }, SHD: { kills: 1, wipes: 0 } } });
  });
  it('the largest row per character wins when several uploaders reported', () => {
    const h = mc.tankHistory([done(1)], [t(1, 'Aa', 100), t(1, 'Aa', 9000), t(1, 'Cc', 4000)], classOf);
    expect(h.by_class).toEqual({ WAR: { kills: 1, wipes: 0 } });
  });
  it('no clear main target (under half) reads no tank, the fight still counts as a kill', () => {
    const h = mc.tankHistory([done(1)], [t(1, 'Aa', 400), t(1, 'Bb', 400), t(1, 'Cc', 400)], classOf);
    expect(h).toEqual({ kills: 1, wipes: 0, sample: 0, by_class: {} });
  });
  it('only a plate tank counts: a cleric (or pet owner, rampage victim) on top reads no tank', () => {
    const h = mc.tankHistory([done(1), done(2)], [t(1, 'Cc', 9000), t(1, 'Aa', 500), t(2, 'Bb', 9000)], classOf);
    expect(h).toEqual({ kills: 2, wipes: 0, sample: 1, by_class: { SHD: { kills: 1, wipes: 0 } } });
  });
  it('a fight with no damage-taken rows still counts, with no class', () => {
    expect(mc.tankHistory([done(1)], [], classOf)).toEqual({ kills: 1, wipes: 0, sample: 0, by_class: {} });
  });
  it('open, pvp and foreign fights are not kills; a wipe classification is a wipe', () => {
    const h = mc.tankHistory(
      [done(1, { ended_at: null }), done(2, { classification: 'pvp' }), done(3, { classification: 'foreign' }), done(4, { classification: 'wipe' })],
      [t(4, 'Dd', 100)], classOf);
    expect(h).toMatchObject({ kills: 0, wipes: 1, by_class: { WAR: { kills: 0, wipes: 1 } } });
  });
  it('an unknown class is dropped, and no name ever appears in the result', () => {
    const h = mc.tankHistory([done(1)], [t(1, 'Zz', 100)], classOf);
    expect(h.by_class).toEqual({});
    const full = mc.tankHistory([done(1)], [t(1, 'Aa', 100)], classOf);
    expect(JSON.stringify(full)).not.toMatch(/Aa/);
  });
  it('null when the mob has no finished fight', () => {
    expect(mc.tankHistory([], [], classOf)).toBeNull();
    expect(mc.tankHistory([done(1, { ended_at: null })], [], classOf)).toBeNull();
  });
});

// The real _buildMobInfo, so the wiring is tested and not just the helpers.
const SRC = readSource(BOT_INDEX);
const slice = sliceBlock(SRC, 'async function _buildMobInfo(supabase, {', '\n  return mob;\n}');
const helpers = [
  sliceBlock(SRC, 'function _mobCaseKey(n) {', '\n}'),
  sliceBlock(SRC, 'function _mobRowsForCase(rows, caseKey) {', '\n}'),
].join('\n');
const build = new Function('mobSpecials', 'factionAssist', '_factionRowsFor', 'npcProcs', 'process', 'console', 'namedBosses',
  `${helpers}\nconst _GENDER_NAMES = { 0: 'male', 1: 'female', 2: 'neuter' };\nconst _MOB_CLASS_NAMES = { 1:'Warrior' };\n${slice}\nreturn _buildMobInfo;`)(
  ms, { getIndex: async () => null, assistFor: () => null }, async () => null,
  nodeRequire('../utils/npcProcs.js'), process, console, nodeRequire('../utils/namedBosses.js'));

const ask = async (tables) => {
  const sb = { guildId: () => 'wolfpack', select: async (table) => tables[table] || [], selectAllPaged: async (table) => tables[table] || [] };
  return build(sb, { name: 'Warlord_Gintolaken', norm: 'warlord_gintolaken', caseKey: 'Warlord_Gintolaken', reqZoneId: null, reqGender: null });
};

describe('mob-info row', () => {
  const tables = {
    eqemu_npc_types: [GINTO],
    eqemu_npc_spells: [{ parent_list: 0 }],
    eqemu_npc_spells_entries: [{ spellid: 1042, manacost: -1, recast_delay: 0, priority: 1, minlevel: 0, maxlevel: 0, type: 1, npc_spells_id: 633 }],
    eqemu_spells: [{ id: 1042, name: 'Storm Comet', good_effect: 0, targettype: 8, eff: [3, 11, 79, 116], base: [10, 10, -3000, 36] }],
    encounters: [{ id: 'e1', ended_at: 'x', is_wipe: false, classification: null }, { id: 'e2', ended_at: 'x', is_wipe: false, classification: null }],
    encounter_combat_rollup: [{ encounter_id: 'e1', character_name: 'Aa', dmg: '9000' }, { encounter_id: 'e2', character_name: 'Aa', dmg: '7000' }],
    characters: [{ name: 'Aa', class: 'Warrior' }],
  };
  it('carries the attack profile, spell flags and the tank history', async () => {
    const mob = await ask(tables);
    expect(mob).toMatchObject({ attack_delay: 11, hits_every_s: 1.1, max_dps_est: 4022, slows: true, slow_pct: 90, drains_mana: false, mem_blur: false });
    expect(mob.tank_history).toEqual({ kills: 2, wipes: 0, sample: 2, by_class: { WAR: { kills: 2, wipes: 0 } } });
  });
  it('has no tank_history key when there is no fight on record', async () => {
    const mob = await ask({ ...tables, encounters: [] });
    expect('tank_history' in mob).toBe(false);
  });
  it('a failed history read costs only that key', async () => {
    const sb = { guildId: () => 'wolfpack', select: async (t) => { if (t === 'encounters') throw new Error('boom'); return tables[t] || []; }, selectAllPaged: async () => [] };
    const mob = await build(sb, { name: 'Warlord_Gintolaken', norm: 'warlord_gintolaken', caseKey: 'Warlord_Gintolaken', reqZoneId: null, reqGender: null });
    expect(mob.hits_every_s).toBe(1.1);
    expect('tank_history' in mob).toBe(false);
  });
});
