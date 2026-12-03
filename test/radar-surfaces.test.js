// test/radar-surfaces.test.js — the radar's filled, shaded zone surfaces (the first "3D elements" step of the Map).
//
// ⚙ → Mesh look: Lines (default, as before) / Surfaces / Both. The agent's /api/map-mesh answers tris=1 with the nearest
// triangles of the zone mesh (test/radar-mesh.test.js covers that half); map.html projects them with the radar's own camera,
// cuts each to the square drawn around you and to the near plane, drops what cannot be seen, sorts far to near, and fills each
// with flat shading from a light at the camera, a tint by class (floor / wall / ceiling), and fog toward the pane's black.
//
// The helpers run as shipped, from map.html's pure-helpers block (no DOM in there). The mesh's winding is not trustworthy
// (placed models, terrain tiles and zone triangles are wound by different rules), so the tests pin that a triangle is lit and
// classed the same from either side.
//
// 2026-11-30 (the guild lead: "super laggy … capturing all sorts of stuff under the world or far away"): triangles with a corner
// behind the camera are CUT, not dropped (dropping them dropped the ground you stand on, so what lay under it showed through);
// a triangle is cut to the square around you (a big one no longer runs to the horizon); the height band is lopsided (RADAR_FLOOR_Z
// below you, twice that above), for the lines too; and the surfaces are painted once per camera pose, not every frame.
//
// Mutation-check (by hand): make surfShade one-sided (drop the Math.abs) and "lit the same from either side" fails; sort
// near-to-far in surfSelect and "far to near" fails; drop the `out.length = o.max` cap and "keeps the nearest" fails; drop the
// near-plane clipPoly and "the ground you stand on is kept" fails; drop clipPolyBox and "cut to the square" fails.
//
// Run: npx vitest run test/radar-surfaces.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, evalBlock, stripJs, ROOT } from './_source-slice.js';

const MAP_RAW = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
const MAP = stripJs(MAP_RAW);
const H = evalBlock(sliceBlock(MAP_RAW, '// ── pure helpers', '// ── end pure helpers ──'),
  ['surfNormal', 'surfClass', 'surfShade', 'surfFog', 'surfColor', 'surfToScreen', 'surfSelect', 'clipPoly', 'clipPolyBox', 'clipSegBox',
    'SURF_AMBIENT', 'radarCam', 'radarCamSpace', 'radarProj']);

// A camera at the origin looking toward -y (screen frame: y is south, so "ahead" is -y), z up; depth = -y, no pitch.
const cam = { x: 0, y: 0, z: 0 };
const view = {
  near: 2, w: 800, h: 600,
  space: (sx, sy, z) => [sx, -sy, z],
  proj: (q) => [400 + q[0] / q[1] * 300, 300 - q[2] / q[1] * 300, q[1]],
};
const O = { sx: 0, sy: 0, sz: 0, range: 160, below: 60, above: 120, max: 100, minArea: 2 };
// A triangle facing the camera in the plane y = -d, size s.
const facing = (d, s = 10, z = 0) => [0, -d, z, s, -d, z, 0, -d, z + s];

describe('surfNormal', () => {
  it('is the unit normal; a flat triangle wound either way is up or down; a sliver has none', () => {
    expect(Array.from(H.surfNormal([0, 0, 0, 1, 0, 0, 0, 1, 0], 0))).toEqual([0, 0, 1]);
    expect(Array.from(H.surfNormal([0, 0, 0, 0, 1, 0, 1, 0, 0], 0))).toEqual([0, 0, -1]);
    expect(H.surfNormal([0, 0, 0, 1, 1, 1, 2, 2, 2], 0)).toBeNull();
  });
});

describe('surfClass: floor, wall or ceiling', () => {
  it('flat ground is a floor whichever way it is wound; flat and above the camera is a ceiling', () => {
    expect(H.surfClass(1, -20)).toBe('floor');
    expect(H.surfClass(-1, -20)).toBe('floor');
    expect(H.surfClass(1, 15)).toBe('ceil');
    expect(H.surfClass(-0.9, 15)).toBe('ceil');
  });
  it('upright is a wall at any height; a ramp or stair face reads as the ground it is', () => {
    expect(H.surfClass(0, -20)).toBe('wall');
    expect(H.surfClass(0.1, 40)).toBe('wall');
    expect(H.surfClass(0.5, -5)).toBe('floor');
    expect(H.surfClass(0.5, 5)).toBe('ceil');
  });
});

describe('surfShade and surfFog', () => {
  it('full light facing the camera, only ambient edge-on, lit the same from either side', () => {
    expect(H.surfShade([0, 0, 1], 0, 0, 5)).toBeCloseTo(1, 6);
    expect(H.surfShade([0, 0, 1], 5, 0, 0)).toBeCloseTo(H.SURF_AMBIENT, 6);
    expect(H.surfShade([0, 0, 1], 0, 0, -5)).toBeCloseTo(H.surfShade([0, 0, 1], 0, 0, 5), 9);
    const slant = H.surfShade([0, 0, 1], 1, 0, 1);
    expect(slant).toBeGreaterThan(H.SURF_AMBIENT);
    expect(slant).toBeLessThan(1);
  });
  it('fog is 1 at the camera, 0 at the range and beyond', () => {
    expect(H.surfFog(0, 100)).toBe(1);
    expect(H.surfFog(50, 100)).toBe(0.5);
    expect(H.surfFog(100, 100)).toBe(0);
    expect(H.surfFog(900, 100)).toBe(0);
    expect(H.surfFog(-5, 100)).toBe(1);
  });
});

describe('surfColor', () => {
  const rgb = [120, 200, 255];
  it('floors, walls and ceilings take different tints of the one style colour', () => {
    const f = H.surfColor(rgb, 'floor', 1, 1), w = H.surfColor(rgb, 'wall', 1, 1), c = H.surfColor(rgb, 'ceil', 1, 1);
    expect(f).toBe('rgb(72,130,191)');
    expect(new Set([f, w, c]).size).toBe(3);
  });
  it('fogged out it is the background black; the gain dims it; shade and fog come in steps', () => {
    expect(H.surfColor(rgb, 'floor', 1, 0)).toBe('rgb(0,0,0)');
    expect(H.surfColor(rgb, 'floor', 1, 1, 0.5)).toBe('rgb(36,65,96)');
    expect(H.surfColor(rgb, 'floor', 0.5, 1)).toBe(H.surfColor(rgb, 'floor', 0.51, 1));
  });
  it('the server frame to the screen frame: x and y negated, z kept', () => {
    expect(Array.from(H.surfToScreen([1, 2, 3, 4, 5, 6, 7, 8, 9]))).toEqual([-1, -2, 3, -4, -5, 6, -7, -8, 9]);
  });
});

describe('clipPoly, clipPolyBox, clipSegBox', () => {
  it('a polygon is cut at a plane, the cut points interpolated in every coordinate', () => {
    const out = H.clipPoly([[0, 0, 0], [10, 0, 10], [0, 10, 0]], (p) => 5 - p[0]);
    expect(out).toHaveLength(4);
    expect(out).toContainEqual([5, 0, 5]);
    expect(out).toContainEqual([5, 5, 5]);
  });
  it('the square keeps what is inside it and gives [] for what is outside', () => {
    const big = [[-500, -500, 0], [500, -500, 0], [0, 500, 0]];
    const cut = H.clipPolyBox(big, 0, 0, 100);
    expect(cut.length).toBeGreaterThanOrEqual(3);
    for (const p of cut) { expect(Math.abs(p[0])).toBeLessThanOrEqual(100 + 1e-9); expect(Math.abs(p[1])).toBeLessThanOrEqual(100 + 1e-9); }
    expect(H.clipPolyBox([[200, 200, 0], [300, 200, 0], [200, 300, 0]], 0, 0, 100)).toEqual([]);
  });
  it('a segment is cut to the square, its height carried along; one wholly outside is null', () => {
    expect(H.clipSegBox([-300, 0, 0], [300, 0, 60], 0, 0, 100)).toEqual([[-100, 0, 20], [100, 0, 40]]);
    expect(H.clipSegBox([200, 0, 0], [300, 0, 0], 0, 0, 100)).toBeNull();
    expect(H.clipSegBox([-10, 0, 0], [10, 0, 0], 0, 0, 100)).toEqual([[-10, 0, 0], [10, 0, 0]]);
  });
});

describe('surfSelect: what is drawn, and in what order', () => {
  const flat = (t) => t.flat();
  it('drops a triangle wholly behind the camera; one partly behind is cut at the near plane and kept', () => {
    expect(H.surfSelect(flat([facing(-20)]), cam, view, O)).toHaveLength(0);
    const ground = [-20, 30, -10, 20, 30, -10, 0, -60, -10];   // runs from behind you to ahead: the ground you stand on
    const out = H.surfSelect(ground, cam, view, O);
    expect(out).toHaveLength(1);
    expect(Math.min(...out[0].p.filter((_, i) => i % 2 === 1))).toBeGreaterThan(300);   // all below the horizon line, as ground
    expect(H.surfSelect(flat([facing(20)]), cam, view, O)).toHaveLength(1);
  });
  it('drops what is past the range; a big triangle reaching far away is cut to the square around you', () => {
    expect(H.surfSelect(flat([facing(200)]), cam, view, O)).toHaveLength(0);
    const far = [-30, -20, -10, 30, -20, -10, 0, -900, -10];
    const out = H.surfSelect(far, cam, view, { ...O, minArea: 0 });
    expect(out).toHaveLength(1);
    expect(out[0].far).toBeLessThanOrEqual(160 + 1e-6);
  });
  it('the height band: down to `below` under you, up to `above` over you', () => {
    // 150 ahead, so all of these would be on the screen: only the band decides.
    expect(H.surfSelect(flat([facing(150, 10, 110)]), cam, view, O)).toHaveLength(1);
    expect(H.surfSelect(flat([facing(150, 10, 130)]), cam, view, O)).toHaveLength(0);
    expect(H.surfSelect(flat([facing(150, 10, -50)]), cam, view, O)).toHaveLength(1);
    expect(H.surfSelect(flat([facing(150, 10, -80)]), cam, view, O)).toHaveLength(0);   // under your floor: not your room
  });
  it('drops a triangle wholly off one side of the screen', () => {
    expect(H.surfSelect([100, -20, 0, 110, -20, 0, 100, -20, 10], cam, view, O)).toHaveLength(0);
  });
  it('drops a triangle seen edge-on, and one too small on screen to see', () => {
    const wall = [0, -30, 0, 0, -40, 0, 0, -30, 10];   // in the plane x = 0, straight ahead: edge-on to a camera on that plane
    expect(H.surfSelect(wall, cam, view, { ...O, minArea: 0 })).toHaveLength(0);
    expect(H.surfSelect(flat([facing(20, 0.01)]), cam, view, O)).toHaveLength(0);
    expect(H.surfSelect(flat([facing(20, 0.01)]), cam, view, { ...O, minArea: 0 })).toHaveLength(1);
  });
  it('is sorted far to near (painter\'s order), each with its class and shade', () => {
    const out = H.surfSelect(flat([facing(30), facing(70), facing(10)]), cam, view, O);
    expect(out.map((s) => Math.round(s.depth))).toEqual([70, 30, 10]);
    expect(out[0].p).toHaveLength(6);
    expect(out[0].cls).toBe('wall');
    expect(out[0].shade).toBeGreaterThan(0.9);   // faces the camera
  });
  it('a big ground triangle reaching far away is painted before a nearer rock standing on it', () => {
    const ground = [-20, -5, -10, 20, -5, -10, 0, -100, -10], rock = [-5, -50, -10, 5, -50, -10, 0, -50, 5];
    const out = H.surfSelect(ground.concat(rock), cam, view, { ...O, minArea: 0 });
    expect(out.map((s) => s.cls)).toEqual(['floor', 'wall']);
  });
  it('a triangle on the ground is a floor and one overhead a ceiling', () => {
    const ground = [-5, -20, -10, 5, -20, -10, 0, -40, -10], over = [-5, -20, 15, 5, -20, 15, 0, -40, 15];
    expect(H.surfSelect(ground, cam, view, { ...O, minArea: 0 })[0].cls).toBe('floor');
    expect(H.surfSelect(over, cam, view, { ...O, minArea: 0 })[0].cls).toBe('ceil');
  });
  it('past the cap it keeps the nearest, still far to near', () => {
    const tris = [];
    for (let d = 10; d <= 100; d += 10) tris.push(facing(d));
    const out = H.surfSelect(tris.flat(), cam, view, { ...O, max: 3 });
    expect(out.map((s) => Math.round(s.depth))).toEqual([30, 20, 10]);
  });
  it('works with the radar\'s own camera and projection', () => {
    const c = H.radarCam({ x: 0, y: 0, z: 0 }, 0), w = 800, h = 600;
    const rv = { near: 2, w, h, space: (sx, sy, z) => { const q = H.radarCamSpace(c, sx, sy, z); return [q.right, q.depth, q.up]; },
      proj: (q) => H.radarProj({ right: q[0], depth: q[1], up: q[2] }, w, h) };
    const at = (k) => Float32Array.from([-5, k * 100, -10, 5, k * 100, -10, 0, k * 120, -10]);   // the ground 100-120 units one side of you
    // one side is ahead of the camera and drawn, the other is behind it and dropped (which is which depends on the heading)
    expect(H.surfSelect(at(-1), c, rv, { ...O, minArea: 0 }).length + H.surfSelect(at(1), c, rv, { ...O, minArea: 0 }).length).toBe(1);
  });
});

describe('map.html: ⚙ → Mesh look and the drawing', () => {
  it('Lines is the default and the choice is remembered', () => {
    expect(MAP).toMatch(/<select id="cfgRadarLook"><option value="lines">Lines<\/option><option value="surfaces">Surfaces<\/option><option value="both">Both<\/option><\/select>/);
    expect(MAP).toMatch(/S\.radarLook = \(function \(\) \{ var v = lsGet\('wp-map-radar-look'\); return v === 'surfaces' \|\| v === 'both' \? v : 'lines'; \}\)\(\);/);
    expect(MAP).toMatch(/lsSet\('wp-map-radar-look', S\.radarLook\);/);
  });
  it('the triangles are asked for only when the look is not Lines', () => {
    expect(MAP).toMatch(/'&r=' \+ MESH_R \+ \(S\.radarLook !== 'lines' \? '&tris=1' : ''\)/);
  });
  it('the draw is capped at 3,000 triangles, and the surfaces go down before the lines', () => {
    expect(MAP).toMatch(/SURF_MAX = 3000/);
    expect(MAP).toMatch(/max: SURF_MAX/);
    const r = MAP.slice(MAP.indexOf('var surfs = meshSegs'));
    expect(r.indexOf('drawSurfaces(g, c, surfs')).toBeGreaterThan(-1);
    expect(r.indexOf('drawSurfaces(g, c, surfs')).toBeLessThan(r.indexOf('drawMesh(g, c, meshSegs'));
    expect(MAP).toMatch(/if \(meshSegs && !\(surfs && S\.radarLook === 'surfaces'\)\) drawMesh\(/);   // Surfaces alone: no lines, once triangles are here
  });
  it('the surfaces use the radar\'s own camera space, the lopsided band, and are painted once per camera pose', () => {
    const d = sliceBlock(MAP, '  function drawSurfaces(g, c, tris, ms, sz, w, h, rgb, dpr) {', '\n  }\n');
    expect(d).toMatch(/radarCamSpace\(c, sx, sy, z\)/);
    expect(d).toMatch(/surfSelect\(tris, c, view,/);
    expect(d).toMatch(/below: RADAR_FLOOR_Z, above: RADAR_FLOOR_Z \* 2/);
    expect(d).toMatch(/if \(key !== surfCacheKey \|\| tris !== surfCacheTris\) \{/);
    expect(d).toMatch(/g\.drawImage\(surfCache, 0, 0, w, h\)/);
  });
  it('the lines keep the same band and are cut to the square around you', () => {
    const d = sliceBlock(MAP, '  function drawMesh(', '\n  }\n');
    expect(d).toMatch(/if \(mz - sz > RADAR_FLOOR_Z \* 2 \|\| sz - mz > RADAR_FLOOR_Z\) continue;/);
    expect(d).toMatch(/clipSegBox\(\[segs\[i\], segs\[i \+ 1\], segs\[i \+ 2\]\], \[segs\[i \+ 3\], segs\[i \+ 4\], segs\[i \+ 5\]\], ms\.sx, ms\.sy, RADAR_DRAW_R\)/);
    // walls draw out to RADAR_DRAW_R (240, past the 160 fog) and the agent must have sent that far: fetched 400, refetched every 120
    const consts = stripJs(MAP);
    const num = (re) => Number(consts.match(re)[1]);
    const drawR = num(/RADAR_DRAW_R = (\d+)/), meshR = num(/MESH_R = (\d+)/), move = num(/MESH_MOVE = (\d+)/);
    expect(drawR).toBeGreaterThan(num(/RADAR_R = (\d+)/));
    expect(meshR - move).toBeGreaterThanOrEqual(drawR);
  });
});

describe('the radar over EverQuest leaves mouse look alone', () => {
  const PRE = stripJs(readSource(path.join(ROOT, 'apps', 'mimic', 'preload.js')));
  it('the corner map\'s dots never take the mouse while the radar shows', () => {
    expect(MAP_RAW).toMatch(/#mapPane\.blind-split \.hit,#mapPane\.blind-inset \.hit\{pointer-events:none\}/);
  });
  it('covering EverQuest (blind), the Map asks for an arm dwell; not blind, it does not', () => {
    expect(MAP).toMatch(/if \(cover\) document\.body\.setAttribute\('data-wp-arm-dwell', String\(ARM_DWELL_MS\)\); else document\.body\.removeAttribute\('data-wp-arm-dwell'\);/);
  });
  it('the stand-in arrow and the Map\'s cursor readout update once per screen frame, from the newest move (2026-11-30)', () => {
    expect(PRE).toMatch(/_wpGhostEv = \{ target: ev\.target, clientX: ev\.clientX, clientY: ev\.clientY \};\s*if \(_wpGhostRaf\) return;/);
    expect(PRE).toMatch(/_wpGhostRaf = requestAnimationFrame\(_wpGhostDraw\);/);
    expect(MAP).toMatch(/cursorMove = \{ clientX: e\.clientX, clientY: e\.clientY \};\s*if \(cursorRaf\) return;/);
    expect(MAP).toMatch(/cursorRaf = requestAnimationFrame\(cursorFrame\);/);
    expect(sliceBlock(MAP, '  function cursorFrame() {', '\n  }\n')).toMatch(/updateLocBar\(Date\.now\(\)\);/);
  });
  it('the preload arms such a page only once the pointer has rested on a control, and never while a button is held', () => {
    expect(PRE).toMatch(/const dwell = want && !_wpHoverArmed && !dragging \? _wpDwellMs\(\) : 0;/);
    expect(PRE).toMatch(/const dragging = \(ev\.buttons \| 0\) !== 0;/);
    expect(PRE).toMatch(/_wpDwellTimer = setTimeout\(function \(\) \{/);
    expect(PRE).toMatch(/if \(!want && _wpDwellTimer\) \{ clearTimeout\(_wpDwellTimer\); _wpDwellTimer = null; \}/);
    expect(PRE).toMatch(/if \(dragging && !_wpHoverArmed && _wpDwellMs\(\)\) \{ if \(_wpDwellTimer\) \{ clearTimeout\(_wpDwellTimer\); _wpDwellTimer = null; \} return; \}/);
  });
});
