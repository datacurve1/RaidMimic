// The Models window's light rig (FB-140): full bright, and one light per compass point. The math is a pure block in
// apps/mimic/models.html; it is evaluated here, not text-matched.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { ROOT, readSource, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const src = readSource(path.join(ROOT, 'apps', 'mimic', 'models.html'));
const block = sliceBlock(src, '// lighting:start', '// lighting:end');
const { COMPASS, LIGHT_PRESETS, LIGHT_DEFAULT, lightPos, lightRig } =
  evalBlock(block, ['COMPASS', 'LIGHT_PRESETS', 'LIGHT_DEFAULT', 'lightPos', 'lightRig']);

describe('Models window lights', () => {
  it('N is in front of the model (toward the camera, +Z), S behind, E to the viewer\'s right', () => {
    expect(lightPos('N')[2]).toBeGreaterThan(0);
    expect(Math.abs(lightPos('N')[0])).toBeLessThan(1e-9);
    expect(lightPos('S')[2]).toBeLessThan(0);
    expect(lightPos('E')[0]).toBeGreaterThan(0);
    expect(lightPos('W')[0]).toBeLessThan(0);
    expect(lightPos('NE')[0]).toBeGreaterThan(0);
    expect(lightPos('NE')[2]).toBeGreaterThan(0);
    expect(lightPos('SW')[0]).toBeLessThan(0);
    expect(lightPos('SW')[2]).toBeLessThan(0);
    expect(lightPos('nope')).toBe(null);
  });

  it('every compass point sits at the same distance, above the model', () => {
    for (const d of COMPASS) {
      const p = lightPos(d);
      expect(Math.hypot(p[0], p[2])).toBeCloseTo(4, 6);
      expect(p[1]).toBeGreaterThan(0);
    }
    expect(COMPASS).toHaveLength(8);
  });

  it('full bright is flat: strong fill, no directional lights', () => {
    const rig = lightRig({ bright: true, dirs: ['N', 'S'] });
    expect(rig.lights).toHaveLength(0);
    expect(rig.fill).toBeGreaterThan(lightRig({ bright: false, dirs: ['N'] }).fill);
  });

  it('each direction toggles on its own, and unknown ones are ignored', () => {
    const rig = lightRig({ bright: false, dirs: ['W', 'N', 'bogus'] });
    expect(rig.lights.map((l) => l.id)).toEqual(['N', 'W']);
    expect(lightRig({ bright: false, dirs: [] }).lights).toHaveLength(0);
    expect(lightRig(null).lights).toHaveLength(0);
  });

  it('a model is never black: the fill stays on with every light off, and total light stays steady', () => {
    expect(lightRig({ bright: false, dirs: [] }).fill).toBeGreaterThan(0);
    const total = (n) => lightRig({ bright: false, dirs: COMPASS.slice(0, n) }).lights.reduce((s, l) => s + l.intensity, 0);
    expect(total(8)).toBeLessThanOrEqual(3.6 + 1e-9);
    expect(total(2)).toBeGreaterThan(total(1) - 1e-9);
  });

  it('the presets are Front, Back and Sides, all real compass points, and the default lights something', () => {
    expect(LIGHT_PRESETS.front).toEqual(['N']);
    expect(LIGHT_PRESETS.back).toEqual(['S']);
    expect(LIGHT_PRESETS.sides.sort()).toEqual(['E', 'W']);
    for (const d of LIGHT_DEFAULT.dirs) expect(COMPASS).toContain(d);
  });

  it('the pick is remembered inside try/catch', () => {
    const code = stripJs(src);
    expect(code).toMatch(/try\s*\{[^}]*localStorage\.getItem\('wp\.models\.light'/);
    expect(code).toMatch(/try\s*\{\s*localStorage\.setItem\('wp\.models\.light'/);
  });
});
