// test/ext-target-hit-tanks.test.js — the Extended Target row names who its melee is hitting (2026-12-03).
// The Command Center's engaged boss shows its tank to a raider out of range of the fight, so the bot hands the
// agent hit_tanks on a single-instance row. Rules: most-reported first, at most three, and a row nobody is
// engaged with carries no field at all (the K=1 payload stays byte-identical when quiet).
// Run: npx vitest run test/ext-target-hit-tanks.test.js

import { describe, it, expect } from 'vitest';
import { readSource, BOT_INDEX, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const src = readSource(BOT_INDEX);
const { _extHitTanks } = evalBlock(sliceBlock(src, 'function _extHitTanks(engaged) {', '\n}\n'), ['_extHitTanks']);

describe('_extHitTanks', () => {
  it('most reports first, at most three', () => {
    const e = [{ tank: 'Brackwyn', n: 1 }, { tank: 'Corvale', n: 4 }, { tank: 'Rethlan', n: 2 }, { tank: 'Zarrin', n: 1 }];
    expect(_extHitTanks(e)).toEqual(['Corvale', 'Rethlan', 'Brackwyn']);
  });
  it('an entry with no count counts once, and the input is not reordered', () => {
    const e = [{ tank: 'Brackwyn' }, { tank: 'Corvale', n: 2 }];
    expect(_extHitTanks(e)).toEqual(['Corvale', 'Brackwyn']);
    expect(e[0].tank).toBe('Brackwyn');
  });
  it('nothing engaged gives an empty list', () => {
    expect(_extHitTanks([])).toEqual([]);
    expect(_extHitTanks(undefined)).toEqual([]);
  });
});

describe('the handler wiring', () => {
  const code = stripJs(src);
  it('adds hit_tanks only to a single-instance row that has engaged tanks, and counts each report', () => {
    expect(code).toMatch(/\.\.\.\(!multi && engaged\.length \? \{ hit_tanks: _extHitTanks\(engaged\) \} : \{\}\)/);
    expect(code).toMatch(/prev\.n = \(prev\.n \|\| 1\) \+ 1;/);
    expect(code).toMatch(/mobDisplay, n: 1,/);
  });
});
