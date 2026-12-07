// FB-141: a HUD ring window restored tiny grows to a readable square; Box-shaped and big-enough windows are untouched.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { ROOT, readSource, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const src = readSource(path.join(ROOT, 'apps', 'mimic', 'main.js'));
const block = sliceBlock(src, 'const _ME_RING_MIN = 240;', '\n}\n');
const { _ringFloorBounds: floor } = evalBlock(block, ['_ringFloorBounds']);

describe('FB-141 ring HUD floor', () => {
  it('grows a 120x120 ring to 240x240 at the same top-left', () => {
    expect(floor({ x: 2500, y: -300, width: 120, height: 120 })).toEqual({ x: 2500, y: -300, width: 240, height: 240 });
  });
  it('leaves a 600x90 box-shaped window alone', () => {
    const b = { x: 10, y: 20, width: 600, height: 90 };
    expect(floor(b)).toBe(b);
  });
  it('leaves a short, narrow Box (200x110) alone', () => {
    const b = { x: 10, y: 20, width: 200, height: 110 };
    expect(floor(b)).toBe(b);
  });
  it('leaves a 300x300 ring alone', () => {
    const b = { x: 0, y: 0, width: 300, height: 300 };
    expect(floor(b)).toBe(b);
  });
  it('leaves a ring that is big enough on one side (250x230) alone', () => {
    const b = { x: 0, y: 0, width: 250, height: 230 };
    expect(floor(b)).toBe(b);
  });
  it('is applied where the HUD window is built', () => {
    const code = stripJs(src);
    expect(code).toMatch(/_ringFloorBounds\(b0\)/);
  });
});

// FB-141: a screen waking up asks "put them back", which restores remembered sizes directly; the ring HUD gets the floor there too.
describe('the screen-change "put them back" path', () => {
  it('passes the HUD window\'s remembered rect through the ring floor', () => {
    const code = readSource(path.join(ROOT, 'apps', 'mimic', 'main.js')).replace(/^\s*\/\/.*$/gm, '');
    expect(code).toMatch(/const to = bk === 'meBounds' \? _ringFloorBounds\(plan\.moves\[bk\]\) : plan\.moves\[bk\];/);
  });
});
