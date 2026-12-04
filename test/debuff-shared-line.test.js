// test/debuff-shared-line.test.js — two debuffs that print one landing line are one landing (the guild lead, 2026-12-04,
// on Gintolaken: "malo and malosini don't stack, it's whatever the highest level one is", and "i think target info logic
// also has the individuals shown").
//
// What the raid's rows showed: every "Malosini" was a BYSTANDER's (self_cast false) landing within a second of the
// shaman's own Malo / Malos (self_cast true) on the same spawn. Both print "looks very uncomfortable.", so a bystander is
// crowned the family's longest spell (Malosini) and the same landing was listed twice.
// - Target Info: the debuffer's landing takes precedence over a bystander's of the same effect (_applyDebufferPrecedence).
//   That covered only slow families; _sameLandingLine now covers every debuff family sharing a line.
// - Command Center (engaged boss): the bot's rows carry no caster flag, so two that cannot both be on the mob are one
//   row: the server's overwrite rule, or the later end for two that share a line.
// Runs the real _rebuildBuffMatchers (on a small catalog), _sameLandingLine, _slowSameFamily,
// _applyDebufferPrecedence and engagedUpdate.
//
// Run: npx vitest run test/debuff-shared-line.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, ROOT, sliceBlock, evalBlock } from './_source-slice.js';

const src = readSource(path.join(ROOT, 'packages', 'wolfpack-logsync', 'index.js'));

// eqemu_spells rows (names, landing text, durations as the catalog carries them).
const CATALOG = [
  { id: 1577, name: 'Malosini',  other: 'looks very uncomfortable.', dur: 205, durf: 10, good: 0 },
  { id: 1578, name: 'Malo',      other: 'looks very uncomfortable.', dur: 140, durf: 9,  good: 0 },
  { id: 3395, name: 'Malos',     other: 'looks very uncomfortable.', dur: 140, durf: 9,  good: 0 },
  { id: 3387, name: 'Malosinia', other: 'looks very uncomfortable.', dur: 205, durf: 10, good: 0 },
  { id: 1702, name: 'Tashanian', other: 'glances nervously about.',  dur: 140, durf: 9,  good: 0 },
  { id: 676,  name: 'Tashani',   other: 'glances nervously about.',  dur: 140, durf: 9,  good: 0 },
  { id: 1926, name: 'Wrath of Nature', other: "has been gripped by nature's wrath.", dur: 30, durf: 1, good: 0 },
];

const lib = evalBlock(`
  const _spellByNameLower = new Map();
  for (const e of ${JSON.stringify(CATALOG)}) _spellByNameLower.set(e.name.toLowerCase(), e);
  let _buffLandingBySuffix = new Map();
  let _debuffLandingBySuffix = new Map();
  let _npcSelfBuffBySuffix = new Map();
  function _isTrackedBuffName() { return false; }
  function _isSlowSpell() { return false; }
  ${sliceBlock(src, 'function _isTimedDurationFormula(f)', '\n}')}
  ${sliceBlock(src, 'let _debuffLineByName = new Map();', '\n}')}
  ${sliceBlock(src, 'function _rebuildBuffMatchers()', '\n}\n')}
  ${sliceBlock(src, 'const SLOW_AMBIG_FAMILIES = [', '\n];')}
  ${sliceBlock(src, 'function _slowSameFamily(casterName, row)', '\n}')}
  ${sliceBlock(src, 'function _applyDebufferPrecedence(local, remote)', '\n}')}
  _rebuildBuffMatchers();
`, ['_sameLandingLine', '_slowSameFamily', '_applyDebufferPrecedence']);
const { _sameLandingLine, _slowSameFamily, _applyDebufferPrecedence } = lib;

describe('_sameLandingLine', () => {
  it('the Malo family shares one line; Tash is another; a spell alone on its line has none', () => {
    expect(_sameLandingLine('Malo', 'Malosini')).toBe(true);
    expect(_sameLandingLine('malos', 'MALOSINIA')).toBe(true);
    expect(_sameLandingLine('Malo', 'Tashanian')).toBe(false);
    expect(_sameLandingLine('Wrath of Nature', 'Wrath of Nature')).toBe(false);
    expect(_sameLandingLine('Malo', 'Not A Spell')).toBe(false);
  });
  it('the precedence check now covers any shared-line family, not only slows', () => {
    expect(_slowSameFamily('Malo', { name: 'Malosini' })).toBe(true);
    expect(_slowSameFamily('Tashani', { name: 'Tashanian' })).toBe(true);
    expect(_slowSameFamily('Malo', { name: 'Tashanian' })).toBe(false);
  });
});

describe('Target Info: the caster\'s Malo replaces a bystander\'s "Malosini"', () => {
  it('drops the bystander guess, local and relayed; keeps other effects', () => {
    const remote = [
      { name: 'Malo', by_caster: true, owner: 'Rethlan' },
      { name: 'Malosini' },                       // a bystander's crown of the same landing
      { name: 'Tashanian' },
    ];
    const local = [{ name: 'Malosini' }, { name: 'Wrath of Nature' }];
    const out = _applyDebufferPrecedence(local, remote);
    expect(out.remote.map(b => b.name)).toEqual(['Malo', 'Tashanian']);
    expect(out.local.map(b => b.name)).toEqual(['Wrath of Nature']);
  });
  it('with no caster report the bystander guess stays (nothing better is known)', () => {
    const out = _applyDebufferPrecedence([{ name: 'Malosini' }], [{ name: 'Malosini' }]);
    expect(out.local).toHaveLength(1);
    expect(out.remote).toHaveLength(1);
  });
});

describe('Command Center engaged boss: one row per mob effect', () => {
  const agent = evalBlock(sliceBlock(src, 'const ENGAGED_LOST_S = 150;', '// ── end engaged boss'), ['_engagedFresh', 'engagedUpdate']);
  const T0 = 1_800_000_000_000;
  const npc = { name: 'Xegony', kind: 'npc', raider_count: 8, hp_pct: 90, is_named: true, ambiguous: false, debuffs: [] };
  const d = (name, secs) => ({ name, kind: null, end_ms: T0 + secs * 1000 });
  // The server's rule for the two that collide: the stronger overwrites, the weaker is blocked.
  const STRENGTH = { malo: 45, malosini: 60 };
  const stackDecide = (o, n) => {
    const so = STRENGTH[o.toLowerCase()], sn = STRENGTH[n.toLowerCase()];
    if (so != null && sn != null) return sn >= so ? 'overwrite' : 'blocked';
    return _sameLandingLine(o, n) ? 'same' : null;
  };
  const run = (st, list, now = T0, rule = stackDecide) =>
    agent.engagedUpdate(st, { rows: [npc], at: now, isBoss: (n) => n === 'Xegony', debuffsFor: () => list, stackDecide: rule }, now);

  it('Malo and Malosini both reported: one row, the stronger one, in either order', () => {
    expect(run(agent._engagedFresh(), [d('Malo', 100), d('Malosini', 150)]).debuffs.map(x => x.name)).toEqual(['Malosini']);
    expect(run(agent._engagedFresh(), [d('Malosini', 150), d('Malo', 100)]).debuffs.map(x => x.name)).toEqual(['Malosini']);
  });
  it('the row holds across polls (no flip-flop), and an unrelated debuff still gets its own row', () => {
    const st = agent._engagedFresh();
    run(st, [d('Malo', 100), d('Malosini', 150), d('Tashanian', 80)]);
    const c = run(st, [d('Malo', 99), d('Malosini', 149), d('Tashanian', 79)], T0 + 1000);
    expect(c.debuffs.map(x => x.name).sort()).toEqual(['Malosini', 'Tashanian']);
  });
  it('a stronger one past its end gives way to a fresh weaker cast', () => {
    const st = agent._engagedFresh();
    run(st, [d('Malosini', 10)]);
    const c = run(st, [d('Malo', 200)], T0 + 20_000);
    expect(c.debuffs.map(x => x.name)).toEqual(['Malo']);
  });
  it('two names on one line with no overwrite rule: one row, the later end', () => {
    const st = agent._engagedFresh();
    const c = run(st, [d('Malos', 140), d('Malosinia', 120)]);
    expect(c.debuffs.map(x => x.name)).toEqual(['Malos']);
  });
  it('without the rule (an older wiring) both rows show, as before', () => {
    const c = run(agent._engagedFresh(), [d('Malo', 100), d('Malosini', 150)], T0, null);
    expect(c.debuffs.map(x => x.name).sort()).toEqual(['Malo', 'Malosini']);
  });
});
