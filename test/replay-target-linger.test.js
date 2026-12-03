// test/replay-target-linger.test.js — recorded targets that outlive being targeted on the raid replay (the guild lead,
// 2026-12-01: "replays capturing other mobs we should continue to persist them for a short time even after someone stopped
// targeting them especially if they're not moving ... display their spawn ID next to them if we hover if they're not moving").
//
// Mutation-check (by hand): make LINGER_STILL_MS equal LINGER_MOVING_MS in web/lib/replayTargetLinger.ts and "a mob that
// stood still lingers 3 minutes" fails; drop the kill test and "a killed mob drops its linger" fails.
//
// Run: npx vitest run test/replay-target-linger.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, stripJs, ROOT } from './_source-slice.js';
import {
  LINGER_MOVING_MS, LINGER_STILL_MS, isStill, trackTargets, targetLabel, lingerKey,
} from '../web/lib/replayTargetLinger.ts';

const T0 = 1_000_000_000_000;
const tg = (name, sid, x, y, extra = {}) => ({ name, sid, x, y, z: 0, n: 1, zone: 'z1', ...extra });
const fr = (sec, targets) => ({ t: T0 + sec * 1000, raiders: [], ...(targets ? { targets } : {}) });
const at = (frames, sec, kills = []) => {
  const t = T0 + sec * 1000;
  let idx = -1;
  frames.forEach((f, i) => { if (f.t <= t) idx = i; });
  const live = idx >= 0 ? (frames[idx].targets ?? []) : [];
  return trackTargets(frames, idx, t, live, kills);
};

describe('lingering', () => {
  it('a target nobody targets any more is still there, not live, with its age', () => {
    const frames = [fr(0, [tg('a gnoll', 11, 100, 100)]), fr(10, [])];
    const r = at(frames, 20);
    expect(r.live).toEqual([]);
    expect(r.lingering).toHaveLength(1);
    expect(r.lingering[0]).toMatchObject({ name: 'a gnoll', sid: 11, age: 20_000 });
    expect(r.lingering[0].fade).toBeCloseTo(1 - 20_000 / LINGER_MOVING_MS);
  });

  it('a mob that was moving lingers about 30 s, then goes', () => {
    const frames = [fr(0, [tg('a gnoll', 11, 100, 100)]), fr(20, [tg('a gnoll', 11, 200, 100)]), fr(21, [])];
    expect(at(frames, 40).lingering).toHaveLength(1);        // 20 s after the last sighting
    expect(at(frames, 20 + 31).lingering).toHaveLength(0);   // 31 s
  });

  it('a mob that stood still lingers 3 minutes, fading all the way', () => {
    const frames = [fr(0, [tg('a gnoll', 11, 100, 100)]), fr(40, [tg('a gnoll', 11, 100, 101)]), fr(41, [])];
    const mid = at(frames, 40 + 120);
    expect(mid.lingering).toHaveLength(1);
    expect(mid.lingering[0].still).toBe(true);
    expect(mid.lingering[0].fade).toBeCloseTo(1 - 120_000 / LINGER_STILL_MS);
    expect(at(frames, 40 + 181).lingering).toHaveLength(0);
  });

  it('standing still needs two samples and a speed under the threshold', () => {
    const s = (sec, x) => ({ t: T0 + sec * 1000, x, y: 0 });
    expect(isStill([s(0, 0)])).toBe(false);
    expect(isStill([s(60, 5), s(0, 0)])).toBe(true);     // 5 units in a minute
    expect(isStill([s(60, 90), s(0, 0)])).toBe(false);   // 90 units in a minute
  });

  it('a live target again drops the linger; the live one carries its still flag', () => {
    const frames = [fr(0, [tg('a gnoll', 11, 100, 100)]), fr(40, [tg('a gnoll', 11, 100, 100)]), fr(50, []), fr(70, [tg('a gnoll', 11, 100, 100)])];
    const r = at(frames, 70);
    expect(r.lingering).toEqual([]);
    expect(r.live).toHaveLength(1);
    expect(r.live[0].still).toBe(true);
  });

  it('a killed mob drops its linger, a kill before the last sighting does not', () => {
    const frames = [fr(0, [tg('Lord Nagafen', 5, 0, 0)]), fr(10, [])];
    expect(at(frames, 30, [{ name: 'Lord_Nagafen', atMs: T0 + 12_000 }]).lingering).toHaveLength(0);
    expect(at(frames, 20, [{ name: 'Lord Nagafen', atMs: T0 - 600_000 }]).lingering).toHaveLength(1);
  });

  it('two same-named mobs with no spawn id at different spots stay two; one that walked is not duplicated', () => {
    const frames = [fr(0, [tg('a bat', null, 0, 0), tg('a bat', null, 1000, 1000)]), fr(5, [])];
    expect(at(frames, 10).lingering).toHaveLength(2);
    const walked = [fr(0, [tg('a bat', null, 0, 0)]), fr(5, [tg('a bat', null, 30, 0)])];
    const r = at(walked, 6);
    expect(r.live).toHaveLength(1);
    expect(r.lingering).toHaveLength(0);
  });

  it('two spawn ids sharing a name stay separate', () => {
    expect(lingerKey(tg('a bat', 1, 0, 0))).not.toBe(lingerKey(tg('a bat', 2, 0, 0)));
  });

  it('only what is up to the playhead lingers: a scrub back shows nothing from the future', () => {
    const frames = [fr(0, []), fr(100, [tg('a gnoll', 11, 0, 0)])];
    expect(at(frames, 50).lingering).toEqual([]);
  });
});

describe('hover label', () => {
  it('adds #spawn id only when hovered, standing still and the recording has one', () => {
    const base = { name: 'a gnoll', n: 1, sid: 77, still: true };
    expect(targetLabel(base, true)).toBe('a gnoll #77');
    expect(targetLabel(base, false)).toBe('a gnoll');
    expect(targetLabel({ ...base, still: false }, true)).toBe('a gnoll');
    expect(targetLabel({ ...base, sid: null }, true)).toBe('a gnoll');
    expect(targetLabel({ ...base, n: 3 }, true)).toBe('a gnoll ×3 #77');
  });
});

describe('the board', () => {
  const BOARD = stripJs(readSource(path.join(ROOT, 'web', 'app', 'spectator', 'replay', 'ReplayBoard.tsx')));
  it('draws lingering targets, hit-tests them for hover and feeds kills in', () => {
    expect(BOARD).toMatch(/for \(const tg of o\.linger\)/);
    expect(BOARD).toMatch(/hitTarget\(p, pt\.x, pt\.y\)/);
    expect(BOARD).toMatch(/trackTargets\(frames, idx, t, glideTargets\(a, b, f, TELEPORT\), killsRef/);
  });
});
