// test/map-distance-onscreen.test.js — the target line's distance stays on screen while any of the line is (the guild
// lead, 2026-12-02: "in full mode it is at the halfway point on the line between player and mob, even if it falls off the
// screen. It should always be on the screen if the line itself is on the screen").
//
// Runs the real onScreenMid from apps/mimic/map.html. Mutation-checked: returning the plain midpoint (the old placement)
// fails "a line running off the top".
//
// Run: npx vitest run test/map-distance-onscreen.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, evalBlock, stripJs, ROOT } from './_source-slice.js';

const MAP = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
const { onScreenMid } = evalBlock(sliceBlock(MAP, '  function onScreenMid(a, b, w, h, pad) {', '\n  }\n'), ['onScreenMid']);
const W = 1000, H = 500, PAD = 28;
const inside = (p) => p[0] >= PAD && p[0] <= W - PAD && p[1] >= PAD && p[1] <= H - PAD;

describe('onScreenMid', () => {
  it('a line wholly on screen keeps its own middle', () => {
    expect(onScreenMid([100, 100], [300, 300], W, H, PAD)).toEqual([200, 200]);
  });
  it('a line running off the top puts the label on the visible part, not off screen', () => {
    const you = [650, 250], mob = [690, -3000];              // the old midpoint is y = -1375
    const p = onScreenMid(you, mob, W, H, PAD);
    expect(inside(p)).toBe(true);
    expect(p[1]).toBeLessThan(you[1]);                        // between you and the edge, on the line
    const t = (p[1] - you[1]) / (mob[1] - you[1]);
    expect(p[0]).toBeCloseTo(you[0] + (mob[0] - you[0]) * t, 6);
  });
  it('both ends off screen but the line crossing it: on the crossing', () => {
    expect(inside(onScreenMid([-500, 250], [1500, 250], W, H, PAD))).toBe(true);
  });
  it('a line nowhere on screen: no label', () => {
    expect(onScreenMid([-100, -100], [-50, -400], W, H, PAD)).toBeNull();
  });
  it('the full-mode label uses it', () => {
    expect(stripJs(MAP)).toMatch(/onScreenMid\(sq, tq, w, h, 28\)/);
  });
});
