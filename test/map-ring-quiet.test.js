// Map ⚙ → Rings (the guild lead, 2026-12-02: "All of these untargettable mobs on xegony's island show their draw distance
// and it makes it impossible to see anything - those spawns are important to note their distance but if they're
// untargettable or not up by default they shouldn't show as opaque. The map menu needs those distinctions called out as
// options. Options menu needs collapsed sections instead of a long list").
//
// ringQuiet() decides a point's ring is QUIET (untargetable mob, or a respawn window with nothing seen up); aggroRing()
// then draws a quiet ring per ⚙ → Rings → Untargetable / not up (outline | faint | off) and the rest per Up (fill |
// outline | off). Both run as written against a recording canvas.
//
// Mutation-checked: making ringQuiet ignore `untarget` turns "an untargetable point is quiet" red; dropping the
// `if (idle) as = 0` line turns "no dashed social ring on a quiet one" red.
//
// Run: npx vitest run test/map-ring-quiet.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, ROOT } from './_source-slice.js';

const MAP_HTML = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
const CODE = stripJs(MAP_HTML);

const S = { cfg: { ringUp: 'fill', ringUntarget: 'faint', ringNotUp: 'outline', col: { aggro: '#e5534b' }, ink: 1.75 }, view: { scale: 1 } };
const helpers = sliceBlock(MAP_HTML, '  var AGGRO_TARGET_COL = (function () {', '(hidden && hidden[zone + \'|\' + p.id]));\n  }');
const H = new Function('CLASS_HEX', 'S', helpers + '\nreturn { ringQuiet };')({ enchanter: '#a371f7' }, S);

function ringRun(look, ar = 100, as = 0) {
  const calls = [];
  const ctx = new Proxy({}, {
    get: (_, k) => (k === 'lineWidth' || k === 'strokeStyle' || k === 'fillStyle' ? undefined : (...a) => calls.push([k, ...a])),
    set: (_, k, v) => { if (k === 'strokeStyle' || k === 'fillStyle') calls.push([k, v]); return true; },
  });
  const src = sliceBlock(MAP_HTML, 'function aggroRing(x, y, ar, as, kind, cc, now, look) {', '    if (rs && rs.mez) mezZzz(x, y, now);\n  }');
  const fn = new Function('ctx', 'S', 'AGGRO_COL', 'AGGRO_TARGET_COL', 'inkStyle', 'ringState', 'calmRadius', 'hexA', 'calmBand', 'mezZzz',
    src + '\nreturn aggroRing;')(
    ctx, S, { kos: 'aggro' }, '#a371f7',
    () => ({ ringFill: 0.1, ringLine: 0.8, ringW: 2 }), () => null, (r) => r, (hex, a) => hex + '@' + a, () => {}, () => {});
  fn(50, 50, ar, as, 'kos', null, 0, look);
  return calls;
}
const fills = (c) => c.filter(x => x[0] === 'fillStyle').map(x => x[1]);
const strokes = (c) => c.filter(x => x[0] === 'strokeStyle').map(x => x[1]);
const look0 = { target: false, hover: false };

describe('ringQuiet: which rings are quiet', () => {
  it('an untargetable point is quiet (its seen mob, or every mob that can spawn there)', () => {
    expect(H.ringQuiet(look0, { npcs: [{ untarget: true }] }, { untarget: true }, { name: 'x' }, null).idle).toBe('faint');
    expect(H.ringQuiet(look0, { npcs: [{ untarget: true }, { untarget: true }] }, null, null, null).idle).toBe('faint');
  });
  it('a point where a targetable mob can spawn is not quiet', () => {
    expect(H.ringQuiet(look0, { npcs: [{ untarget: true }, {}] }, null, null, null).idle).toBe(null);
    expect(H.ringQuiet(look0, { npcs: [{}] }, {}, { name: 'x' }, null).idle).toBe(null);
  });
  it('a respawn window with nothing seen up is quiet, on its own setting; seen up, it is not', () => {
    expect(H.ringQuiet(look0, { npcs: [{}] }, null, null, 'window').idle).toBe('outline');
    expect(H.ringQuiet(look0, { npcs: [{ untarget: true }] }, null, null, 'window').idle).toBe('faint');   // untargetable wins
    expect(H.ringQuiet(look0, { npcs: [{}] }, {}, { name: 'x' }, 'window').idle).toBe(null);
  });
  it('carries target/hover through and the Up choice', () => {
    expect(H.ringQuiet({ target: true, hover: true }, { npcs: [{}] }, null, null, null)).toMatchObject({ target: true, hover: true, up: 'fill', idle: null, idleKind: null });
  });
});

describe('aggroRing draws per ⚙ → Rings', () => {
  it('a normal ring: fill by default, no fill on Outline, nothing on Off', () => {
    expect(fills(ringRun({ ...look0, up: 'fill', idle: null }))).toEqual(['#e5534b@0.1']);
    expect(fills(ringRun({ ...look0, up: 'outline', idle: null }))).toEqual([]);
    expect(strokes(ringRun({ ...look0, up: 'outline', idle: null }))).toEqual(['#e5534b@0.8']);
    expect(ringRun({ ...look0, up: 'off', idle: null })).toEqual([]);
  });
  it('a quiet ring never fills; Faint is a thin line, Outline the normal one, Off nothing', () => {
    expect(fills(ringRun({ ...look0, up: 'fill', idle: 'faint' }))).toEqual([]);
    expect(strokes(ringRun({ ...look0, up: 'fill', idle: 'faint' }))).toEqual(['#e5534b@0.3']);
    expect(strokes(ringRun({ ...look0, up: 'fill', idle: 'outline' }))).toEqual(['#e5534b@0.8']);
    expect(ringRun({ ...look0, up: 'fill', idle: 'off' })).toEqual([]);
  });
  it('no dashed social ring on a quiet one', () => {
    expect(ringRun({ ...look0, up: 'fill', idle: null }, 100, 150).some(x => x[0] === 'setLineDash' && x[1].length)).toBe(true);
    expect(ringRun({ ...look0, up: 'fill', idle: 'faint' }, 100, 150).some(x => x[0] === 'setLineDash' && x[1].length)).toBe(false);
  });
  it('the spawn-point ring call site passes ringQuiet', () => {
    expect(CODE).toMatch(/ringQuiet\(ringLook\(ap\.id, S\.hoverPid, tgtPid\), ap, aun, aup, at && timerState\(at, now\)\)/);
  });
});

describe('⚙ sections fold', () => {
  it('every heading folds the rows under it, remembered per heading', () => {
    expect(CODE).toContain("cfgEl.querySelectorAll(':scope > .grp')");
    expect(CODE).toContain("lsSet('wp-map-cfg-open', JSON.stringify(openSet))");
  });
  it('Show folds again by kind, and every Show switch is in exactly one sub-section', () => {
    const subs = new Function(sliceBlock(MAP_HTML, '  var SHOW_SUBS = [', '];') + '\nreturn SHOW_SUBS;')();
    const show = new Function(sliceBlock(MAP_HTML, 'var CFG_SHOW = [', '];') + '\nreturn CFG_SHOW;')().map(r => r[0]);
    const placed = subs.flatMap(s => s[1]);
    expect([...placed].sort()).toEqual([...show].sort());
    expect(new Set(placed).size).toBe(placed.length);
  });
  it('Rings has its three settings', () => {
    for (const id of ['cfgRingUp', 'cfgRingUntarget', 'cfgRingNotUp']) expect(MAP_HTML).toContain('id="' + id + '"');
  });
});
