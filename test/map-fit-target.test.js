// Map toolbar -> Fit target (the guild lead, 2026-12-02, pick A: "a toolbar toggle beside Fit group that zooms out just enough
// to keep you and your target in view, then goes back to your zoom when the target clears. Damped so it doesn't jitter while the
// mob walks").
//
// Runs the real helpers (fitTargetScale / fitTargetGoal / fitTargetStep) and the real per-frame fitTargetApply from
// apps/mimic/map.html against a stub view. Text assertions strip comments first.
//
// Mutation-checked: (1) changing `Math.max(FT_FLOOR, ...)` in fitTargetK to `Math.max(0, ...)` turns "stops at the floor"
// red; (2) removing the `if (fitTargetK(... FT_COMFORT) >= 1) return 1;` hysteresis line turns "goes back to 1 only once it fits
// comfortably" red.
//
// Run: npx vitest run test/map-fit-target.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, ROOT } from './_source-slice.js';

const MAP = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
const CODE = stripJs(MAP);
const helpers = sliceBlock(MAP, '  var FT_MARGIN = 48,', '    return curK + (goalK - curK) * FT_EASE;\n  }');
const H = new Function(helpers + '\nreturn { fitTargetScale, fitTargetK, fitTargetGoal, fitTargetStep, FT_FLOOR, FT_MARGIN, FT_MARGIN_MINI };')();

const W = 800, HT = 400, M = 48;
const C = [W / 2, HT / 2];

describe('fitTargetScale', () => {
  it('never zooms IN: both points already inside returns the raider\'s own scale', () => {
    expect(H.fitTargetScale(2, C, [C[0] + 100, C[1] + 50], W, HT, M, false)).toBe(2);
    expect(H.fitTargetScale(2, C, C, W, HT, M, false)).toBe(2);
  });
  it('a target past the edge zooms out just far enough to sit on the inset margin', () => {
    const t = [C[0] + 800, C[1]];                        // 800 px right of you at scale 1; the room is 400 - 48 = 352
    const s = H.fitTargetScale(1, C, t, W, HT, M, false);
    expect(s).toBeCloseTo(352 / 800, 6);
    expect(C[0] + (t[0] - C[0]) * s).toBeCloseTo(W - M, 6);   // lands on the margin, not beyond
  });
  it('the tighter axis decides', () => {
    const s = H.fitTargetScale(1, C, [C[0] + 100, C[1] - 600], W, HT, M, false);   // 600 up, room 200 - 48 = 152
    expect(s).toBeCloseTo(152 / 600, 6);
  });
  it('scales with the raider\'s own zoom', () => {
    const a = H.fitTargetScale(1, C, [C[0] + 800, C[1]], W, HT, M, false);
    const b = H.fitTargetScale(4, C, [C[0] + 800, C[1]], W, HT, M, false);
    expect(b / a).toBeCloseTo(4, 6);
  });
  it('stops at the floor (userScale / 40) for a target far away', () => {
    expect(H.fitTargetScale(1, C, [C[0] + 1e7, C[1]], W, HT, M, false)).toBeCloseTo(1 / 40, 9);
    expect(H.FT_FLOOR).toBe(1 / 40);
  });
  it('either point can be the one outside (you off centre, the target inside)', () => {
    const s = H.fitTargetScale(1, [C[0] - 1000, C[1]], C, W, HT, M, false);
    expect(s).toBeCloseTo(352 / 1000, 6);
  });
  it('a Follow pivot that is not the middle: the pivot stays put while the picture shrinks about it', () => {
    const pv = [C[0] - 200, C[1]];                       // you sit left of centre
    const t = [pv[0] + 900, C[1]];
    const s = H.fitTargetScale(1, pv, t, W, HT, M, false, pv);
    expect(pv[0] + (t[0] - pv[0]) * s).toBeCloseTo(W - M, 6);
  });
  it('mini mode uses the circle: a point in the box corner but outside the circle still zooms out', () => {
    const w = 200, h = 200, mc = [100, 100], margin = H.FT_MARGIN_MINI, R = 100 - margin;
    const corner = [100 + 70, 100 + 70];                 // |d| = 99 > R = 76, inside a rectangle with the same margin
    expect(H.fitTargetScale(1, mc, corner, w, h, margin, false)).toBe(1);
    const s = H.fitTargetScale(1, mc, corner, w, h, margin, true);
    expect(s).toBeCloseTo(R / Math.hypot(70, 70), 6);
  });
});

describe('fitTargetGoal: hysteresis', () => {
  const near = [C[0] + 300, C[1]];                       // inside the inset area (needs <= 352)
  const out = [C[0] + 700, C[1]];
  it('at the raider\'s zoom it stays 1 until a point passes the inset edge', () => {
    expect(H.fitTargetGoal(1, C, near, W, HT, M, false)).toBe(1);
    expect(H.fitTargetGoal(1, C, out, W, HT, M, false)).toBeCloseTo(352 / 700, 6);
  });
  it('zoomed out, it goes back to 1 only once it fits comfortably (85% of the bounds)', () => {
    // 330 px fits the 352 bounds but not 85% of them (299), so a zoomed-out map holds its zoom...
    const edge = [C[0] + 330, C[1]];
    expect(H.fitTargetGoal(0.5, C, edge, W, HT, M, false)).toBeLessThan(1);
    // ...and 290 fits comfortably, so it returns.
    expect(H.fitTargetGoal(0.5, C, [C[0] + 290, C[1]], W, HT, M, false)).toBe(1);
  });
  it('in between it only zooms further out: a mob pacing nearer does not breathe the map, one walking away is followed at once', () => {
    const cur = 352 / 700;
    expect(H.fitTargetGoal(cur, C, [C[0] + 690, C[1]], W, HT, M, false)).toBe(cur);              // a little nearer: held
    expect(H.fitTargetGoal(cur, C, [C[0] + 600, C[1]], W, HT, M, false)).toBe(cur);              // much nearer but not comfortable: still held
    expect(H.fitTargetGoal(cur, C, [C[0] + 710, C[1]], W, HT, M, false)).toBeCloseTo(352 / 710, 6);   // further out: at once
  });
});

describe('fitTargetStep: damping', () => {
  it('moves a fifth of the gap per frame', () => {
    expect(H.fitTargetStep(1, 0.5)).toBeCloseTo(0.9, 9);
  });
  it('snaps when within 1%, so it settles', () => {
    expect(H.fitTargetStep(0.504, 0.5)).toBe(0.5);
    let k = 1; for (let i = 0; i < 80 && k !== 0.5; i++) k = H.fitTargetStep(k, 0.5);
    expect(k).toBe(0.5);
  });
});

// fitTargetApply as written, against a stub: wpt is a plain scale about the canvas middle with you at world 0.
function rig(over) {
  const S = Object.assign({
    view: { cx: 0, cy: 0, scale: 1, rot: 0 }, w: W, h: HT, miniOn: false, blind: null, follow: false, drag: null,
    p: { self: { x: 0, y: 0 }, target: { x: -700, y: 0 } }, ft: { on: true, k: 1, base: 0, applied: null, moving: false },
  }, over || {});
  const src = sliceBlock(MAP, '  function fitTargetApply(rt) {', '    else { v.scale = base * ft.k; ft.applied = v.scale; ft.base = base; }\n  }');
  const fn = new Function('S', 'H', 'FT_MARGIN', 'FT_MARGIN_MINI', 'fitTargetGoal', 'fitTargetStep', 'followTo', 'followSubject', 'drawn', 'targetKey', 'wpt',
    src + '\nreturn fitTargetApply;')(
    S, H, H.FT_MARGIN, H.FT_MARGIN_MINI, H.fitTargetGoal, H.fitTargetStep, () => {}, () => null, (k, m) => m, () => 't',
    (x, y) => [(-x - S.view.cx) * S.view.scale + S.w / 2, (-y - S.view.cy) * S.view.scale + S.h / 2]);
  return { S, run: () => fn(0) };
}

describe('fitTargetApply', () => {
  it('eases out toward the fit and never past it, then holds', () => {
    const { S, run } = rig();
    const seen = [];
    for (let i = 0; i < 60; i++) { run(); seen.push(S.view.scale); }
    expect(seen[0]).toBeLessThan(1);
    expect(seen[0]).toBeGreaterThan(352 / 700);                // one step, not a jump
    expect(seen[59]).toBeCloseTo(352 / 700, 6);
    expect(S.ft.moving).toBe(false);
    expect(S.ft.base).toBe(1);                                  // the raider's own zoom is kept apart
  });
  it('turning it off puts the raider\'s zoom back EXACTLY', () => {
    const { S, run } = rig({ view: { cx: 0, cy: 0, scale: 0.7321, rot: 0 } });
    for (let i = 0; i < 60; i++) run();
    expect(S.view.scale).toBeLessThan(0.7321);
    S.ft.on = false; run();
    expect(S.view.scale).toBe(0.7321);
    expect(S.ft.applied).toBeNull();
  });
  it('a target that clears eases back to the raider\'s zoom', () => {
    const { S, run } = rig();
    for (let i = 0; i < 60; i++) run();
    S.p.target = null;
    run();
    expect(S.view.scale).toBeGreaterThan(352 / 700); expect(S.view.scale).toBeLessThan(1);
    expect(S.ft.moving).toBe(true);
    for (let i = 0; i < 80; i++) run();
    expect(S.view.scale).toBe(1);
    expect(S.ft.moving).toBe(false);
  });
  it('a scale someone else set (wheel, Fit) becomes the new base instead of being fought', () => {
    const { S, run } = rig();
    for (let i = 0; i < 60; i++) run();
    S.view.scale = 3;                                           // the raider zoomed in by hand
    run();
    expect(S.ft.base).toBe(3);
    for (let i = 0; i < 80; i++) run();
    expect(S.view.scale).toBeCloseTo(352 / 700, 6);             // still fits the same mob: 3 x (352 / 2100)
  });
  it('blind is never touched: the base comes back and the blind zoom owns the scale', () => {
    const { S, run } = rig();
    for (let i = 0; i < 60; i++) run();
    S.blind = { auto: true };
    run();
    expect(S.view.scale).toBe(1);
    expect(S.ft.applied).toBeNull();
  });
  it('mini mode measures against the circle', () => {
    const { S, run } = rig({ w: 200, h: 200, miniOn: true, p: { self: { x: 0, y: 0 }, target: { x: -90, y: -90 } } });
    for (let i = 0; i < 80; i++) run();
    expect(S.view.scale).toBeCloseTo((100 - H.FT_MARGIN_MINI) / Math.hypot(90, 90), 5);
  });
});

describe('wiring', () => {
  it('has a toolbar button beside Fit, off by default, remembered', () => {
    expect(MAP).toMatch(/<button class="tb" id="fitBtn"[^\n]*<\/button>\s*<button class="tb" id="fitTgtBtn" type="button"[^\n]*>Fit target<\/button>/);
    expect(CODE).toContain("S.ft.on = lsGet('wp-map-fit-target') === '1'");
    expect(CODE).toMatch(/lsSet\('wp-map-fit-target', S\.ft\.on \? 1 : 0\)/);
  });
  it('runs before blindZoom, which a blind map keeps to itself', () => {
    const at = CODE.indexOf('fitTargetApply(rt);');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(CODE.indexOf('blindZoom(rt);', at));
    expect(CODE).toMatch(/if \(ft\.on && !S\.blind && tgt/);
  });
  it('keeps frames coming while it settles', () => {
    expect(CODE).toMatch(/function anyMoving\(now\) \{[^\n]*!!S\.ft\.moving/);
  });
  it('the wheel moves the raider\'s own zoom while zoomed out', () => {
    expect(CODE).toMatch(/S\.userScale = nb;/);
    expect(CODE).toMatch(/if \(ftm\) \{ S\.ft\.base = nb; S\.ft\.applied = ns; \}/);
  });
  it('the mini map has its dot, which clicks the toolbar twin', () => {
    expect(CODE).toContain("miniClick('mdFitT', viaBtn('fitTgtBtn'))");
  });
});
