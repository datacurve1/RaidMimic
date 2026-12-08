// test/retarget-hp-attribution.test.js — a same-named retarget must not file one mob's HP under another's spawn id.
//
// Seen live 2026-12-06 on twelve identically named council mobs: one mob's descent (61, 53, 39, 32) was recorded under
// a neighbour's id for a minute, and a stray 0 made the Command Center call a live mob dead. Mimic assembles the
// target from two pipe messages (id on the player message, name + HP on the gauge message), so right after a tab the
// new id can sit beside the old target's HP. The agent holds that HP. Runs the agent's real _holdRetargetHp.
// Names are invented. Run: npx vitest run test/retarget-hp-attribution.test.js

import { describe, it, expect } from 'vitest';
import { readSource, sliceBlock, evalBlock, AGENT_INDEX } from './_source-slice.js';

const src = readSource(AGENT_INDEX);
const mk = () => evalBlock(
  sliceBlock(src, 'const RETARGET_HP_HOLD_MS = 1500;', '\n// Extended Target "Self" scope (FB-88'),
  ['RETARGET_HP_HOLD_MS', '_holdRetargetHp']);

const T0 = 1_700_000_000_000;
const NAME = 'a rathe councilman';
const snap = (id, hp, extra) => ({ target_name: NAME, target_id: id, target_hp_pct: hp, gauges: [{ slot: 6, hp_pct: hp, text: NAME }], ...extra });

// Feeds a sequence of [snapshot, ms offset] through the hold the way the zeal-state handler does:
// each call sees the previous (already-held) snapshot as `prev`. Returns the HP each sample ends with.
function run(seq) {
  const { _holdRetargetHp } = mk();
  let prev = {};
  return seq.map(([st, dt]) => {
    _holdRetargetHp('Aldenmar', prev, st, T0 + dt);
    prev = st;
    return st;
  });
}

describe('same-named retarget', () => {
  it('does not give the new id the old target\'s HP', () => {
    const out = run([[snap(124, 67), 0], [snap(126, 67), 1000], [snap(126, 61), 2000]]);
    expect(out[0].target_hp_pct).toBe(67);
    expect(out[1].target_hp_pct).toBeNull();                       // the stale 67 is held back
    expect(out[1].gauges.find(g => g.slot === 6)).toBeUndefined(); // and not smuggled through the gauge copy
    expect(out[2].target_hp_pct).toBe(61);                         // the gauge caught up
  });

  it('keeps holding across polls while the stale reading repeats, then lets it go', () => {
    const out = run([[snap(124, 67), 0], [snap(126, 67), 100], [snap(126, 67), 600], [snap(126, 67), 1700]]);
    expect(out.map(s => s.target_hp_pct)).toEqual([67, null, null, 67]);   // 1.5 s is the most a hold lasts
  });

  it('holds through a second tab before the gauge catches up', () => {
    const out = run([[snap(124, 67), 0], [snap(126, 67), 100], [snap(128, 67), 300]]);
    expect(out[2].target_hp_pct).toBeNull();
  });

  it('keeps recording a steady target', () => {
    const out = run([[snap(124, 94), 0], [snap(124, 86), 1000], [snap(124, 86), 2000], [snap(124, 79), 3000]]);
    expect(out.map(s => s.target_hp_pct)).toEqual([94, 86, 86, 79]);
  });

  it('does not touch a retarget to a differently named mob (the gauge name proves its HP is fresh)', () => {
    const { _holdRetargetHp } = mk();
    const prev = snap(124, 67);
    const next = snap(300, 67, { target_name: 'a gnoll' });
    _holdRetargetHp('Aldenmar', prev, next, T0);
    expect(next.target_hp_pct).toBe(67);
  });

  it('records nothing when the target is cleared (id 0 is no target, never spawn zero)', () => {
    const { _holdRetargetHp } = mk();
    const prev = snap(124, 67);
    const cleared = { target_name: null, target_id: 0, target_hp_pct: null, gauges: [] };
    _holdRetargetHp('Aldenmar', prev, cleared, T0);
    expect(cleared.target_hp_pct).toBeNull();
    // and a hold left from before does not outlive the clear
    const again = snap(126, 67);
    _holdRetargetHp('Aldenmar', cleared, again, T0 + 100);
    expect(again.target_hp_pct).toBe(67);
  });

  it('is wired into the zeal-state handler before the snapshot is stored', () => {
    const handler = sliceBlock(src, '_holdRetargetHp(character, prevState, st, Date.now())', '_zealState[character] = { ...st, updatedAt');
    expect(handler.length).toBeGreaterThan(0);
  });
});
