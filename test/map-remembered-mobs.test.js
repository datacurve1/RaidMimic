// test/map-remembered-mobs.test.js — the Map's remembered mobs (ghosts).
//
// The guild lead, 2026-12-01: "in blind mode if you are tab targeting to get mob position we should capture and keep that on the
// map and if the mob was moving towards the player or not, or stationary, and continue the path towards the player's position at
// that time, but if the player is moving have it move towards the player at constant speed."
//
// map.html's pure helpers (rmNote / rmMotion / rmAt / rmSweep / rmClear...), run as written:
//   - the sample history is capped, a long gap starts a new stretch, a stale row never refreshes a mob;
//   - stationary stays; approaching keeps walking toward where you were; homes on a MOVING you at constant speed; stops at
//     melee reach; moving away holds its last spot with its heading; expiry (60 s, still ones 3 min); a fresh sample replaces
//     the ghost; a death clears it and a stale row cannot bring it back.
// Then the wiring (text, comments stripped): the feed hooks, the ⚙ option (default on), both draws.
//
// Mutation-checked (by hand, 2026-12-01): see the end of the file.
//
// Run: npx vitest run test/map-remembered-mobs.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, ROOT } from './_source-slice.js';

const MAP_RAW = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
const MAP = stripJs(MAP_RAW);
const helpers = sliceBlock(MAP_RAW, '// ── pure helpers', '// ── end pure helpers ──');
const H = new Function(helpers + '\nreturn { RM, rmMem, rmKey, rmNorm, rmNote, rmMotion, rmPlayerAt, rmMeNote, rmAt, rmSweep, rmClear, rmClearNear, rmAgo };')();

const T0 = 1_000_000;
const SPEED = 25;   // units/s: a mob at a run (the server's NPC run speeds are in this range)

// A mob that walks `vx, vy` units/s for `secs`, sampled every 250 ms (the poll), while you stand at (mx, my).
function walk(mem, key, x0, y0, vx, vy, secs, me, extra) {
  let t = T0;
  for (let i = 0; i <= secs * 4; i++) {
    t = T0 + i * 250;
    H.rmNote(mem, key, Object.assign({ x: x0 + vx * i / 4, y: y0 + vy * i / 4, z: 0, name: 'a gnoll', mx: me.x, my: me.y }, extra || {}), t, false);
  }
  return t;   // the time of the last sample
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const still = (p) => [{ t: 0, x: p.x, y: p.y }];

describe('sample history', () => {
  it('keeps the newest RM.SAMPLES samples', () => {
    const mem = H.rmMem();
    walk(mem, 'i:7', 0, 0, 1, 0, 30, { x: 500, y: 0 });
    expect(mem.mobs['i:7'].s.length).toBe(H.RM.SAMPLES);
  });
  it('a long gap starts a new stretch: speed is never read across it', () => {
    const mem = H.rmMem();
    H.rmNote(mem, 'i:7', { x: 0, y: 0, mx: 100, my: 0 }, T0, false);
    H.rmNote(mem, 'i:7', { x: 400, y: 0, mx: 100, my: 0 }, T0 + H.RM.GAP_MS + 1, false);
    expect(mem.mobs['i:7'].s.length).toBe(1);
    expect(H.rmMotion(mem.mobs['i:7']).kind).toBe('still');
  });
  it('a row that has not moved adds no sample when it may be stale, so it never looks fresh', () => {
    const mem = H.rmMem();
    H.rmNote(mem, 'i:7', { x: 5, y: 5 }, T0, true);
    H.rmNote(mem, 'i:7', { x: 5, y: 5 }, T0 + 4000, true);
    expect(mem.mobs['i:7'].s.length).toBe(1);
    H.rmNote(mem, 'i:7', { x: 9, y: 5 }, T0 + 4250, true);
    expect(mem.mobs['i:7'].s.length).toBe(2);
  });
  it('keys by spawn id, else by name', () => {
    expect(H.rmKey(1234, 'a gnoll')).toBe('i:1234');
    expect(H.rmKey(0, 'A Gnoll')).toBe('n:a gnoll');
    expect(H.rmKey(null, '')).toBeNull();
  });
  it('is capped at RM.MAX mobs, the longest unseen goes first', () => {
    const mem = H.rmMem();
    for (let i = 1; i <= H.RM.MAX + 5; i++) H.rmNote(mem, 'i:' + i, { x: i, y: 0 }, T0 + i, false);
    expect(Object.keys(mem.mobs).length).toBe(H.RM.MAX);
    expect(mem.mobs['i:1']).toBeUndefined();
    expect(mem.mobs['i:' + (H.RM.MAX + 5)]).toBeDefined();
  });
});

describe('motion', () => {
  it('under the threshold is still; toward you is approach; across or away is away', () => {
    const me = { x: 500, y: 0 };
    let mem = H.rmMem(); walk(mem, 'a', 0, 0, 1, 0, 4, me);
    expect(H.rmMotion(mem.mobs.a).kind).toBe('still');
    mem = H.rmMem(); walk(mem, 'b', 0, 0, SPEED, 0, 4, me);
    expect(H.rmMotion(mem.mobs.b).kind).toBe('approach');
    expect(H.rmMotion(mem.mobs.b).speed).toBeCloseTo(SPEED, 1);
    mem = H.rmMem(); walk(mem, 'c', 0, 0, 0, SPEED, 4, me);   // sideways to the line to you
    expect(H.rmMotion(mem.mobs.c).kind).toBe('away');
    mem = H.rmMem(); walk(mem, 'd', 0, 0, -SPEED, 0, 4, me);
    expect(H.rmMotion(mem.mobs.d).kind).toBe('away');
  });
  it('uses only the last few seconds: a mob that stopped is still', () => {
    const mem = H.rmMem(), me = { x: 500, y: 0 };
    walk(mem, 'a', 0, 0, SPEED, 0, 2, me);   // walked 2 s ...
    const g = mem.mobs.a, last = g.s[g.s.length - 1];
    for (let i = 1; i <= 24; i++) H.rmNote(mem, 'a', { x: last.x, y: 0, mx: me.x, my: me.y }, last.t + i * 250, false);   // ... then stood 6 s
    expect(H.rmMotion(g).kind).toBe('still');
  });
});

describe('ghost position', () => {
  const me = { x: 500, y: 0 };

  it('a fresh mob is not a ghost yet', () => {
    const mem = H.rmMem(), t = walk(mem, 'a', 0, 0, SPEED, 0, 3, me);
    expect(H.rmAt(mem.mobs.a, t + H.RM.LOST_MS - 1, still(me))).toBeNull();
    expect(H.rmAt(mem.mobs.a, t + H.RM.LOST_MS, still(me))).not.toBeNull();
  });

  it('stationary stays where it was', () => {
    const mem = H.rmMem(), t = walk(mem, 'a', 40, 60, 0, 0, 3, me);
    const g = H.rmAt(mem.mobs.a, t + 30000, still(me));
    expect(g.kind).toBe('still');
    expect([g.x, g.y]).toEqual([40, 60]);
    expect(g.moved).toBe(false);
    expect(g.ageMs).toBe(30000);
  });

  it('approaching keeps walking toward where you were, at the measured speed', () => {
    const mem = H.rmMem(), t = walk(mem, 'a', 0, 0, SPEED, 0, 3, me);   // lost at x = 75, you stand at x = 500
    const last = mem.mobs.a.s[mem.mobs.a.s.length - 1];
    const g = H.rmAt(mem.mobs.a, t + 10000, still(me));
    expect(g.kind).toBe('approach');
    expect(g.x).toBeCloseTo(last.x + SPEED * 10, 0);
    expect(g.y).toBeCloseTo(0, 5);
    expect(g.moved).toBe(true);
    expect(g.from).toEqual({ x: last.x, y: last.y });
  });

  it('homes on where you are NOW, at the same constant speed, when you have moved', () => {
    const mem = H.rmMem(), t = walk(mem, 'a', 0, 0, SPEED, 0, 3, me);
    // You walk north from (500, 0) at 10 u/s starting when it was lost: after 10 s you are at (500, 100).
    const track = [{ t: t, x: 500, y: 0 }, { t: t + 10000, x: 500, y: 100 }];
    const g = H.rmAt(mem.mobs.a, t + 10000, track);
    const last = mem.mobs.a.s[mem.mobs.a.s.length - 1];
    // It never went to the old spot: it is off the x-axis, on the way to you.
    expect(g.y).toBeGreaterThan(5);
    // Constant speed: it covered SPEED * 10 units of ground in 10 s (the path bends, so check the length walked, not the chord).
    let len = 0, x = last.x, y = last.y, tt = t;
    while (tt < t + 10000) {
      tt += 250;
      const p = H.rmPlayerAt(track, tt), d = Math.hypot(p.x - x, p.y - y), s = SPEED * 0.25;
      x += (p.x - x) / d * s; y += (p.y - y) / d * s; len += s;
    }
    expect(len).toBeCloseTo(SPEED * 10, 5);
    expect(g.x).toBeCloseTo(x, 3);
    expect(g.y).toBeCloseTo(y, 3);
  });

  it('stops at melee reach (RM.MELEE, or the target\'s own reach) and says it arrived', () => {
    let mem = H.rmMem(), t = walk(mem, 'a', 0, 0, SPEED, 0, 3, me);
    let g = H.rmAt(mem.mobs.a, t + 60000, still(me));   // long enough to cross the whole gap
    expect(g.arrived).toBe(true);
    expect(dist(g, me)).toBeCloseTo(H.RM.MELEE, 3);
    mem = H.rmMem(); t = walk(mem, 'b', 0, 0, SPEED, 0, 3, me, { melee: 22 });
    g = H.rmAt(mem.mobs.b, t + 60000, still(me));
    expect(dist(g, me)).toBeCloseTo(22, 3);
  });

  it('never overshoots in one step: a mob 20 units out with melee 15 ends at 15, not past you', () => {
    const mem = H.rmMem(), near = { x: 100, y: 0 };
    const t = walk(mem, 'a', 0, 0, SPEED, 0, 3, near);   // lost at x = 75, 25 from you
    const g = H.rmAt(mem.mobs.a, t + 5000, still(near));
    expect(g.x).toBeLessThanOrEqual(near.x - H.RM.MELEE + 1e-6);
  });

  it('you stepping up to it inside reach: it stands where it is, it does not back off', () => {
    const mem = H.rmMem(), t = walk(mem, 'a', 0, 0, SPEED, 0, 3, me);   // lost at x = 75
    // You stand at x = 300 for 2 s (it walks to x = 125), then close to x = 135: 10 units from it, inside its reach of 15.
    const track = [{ t: t, x: 300, y: 0 }, { t: t + 2000, x: 300, y: 0 }, { t: t + 2001, x: 135, y: 0 }];
    const g = H.rmAt(mem.mobs.a, t + 2250, track);
    expect(g.x).toBeCloseTo(125, 5);
    expect(g.arrived).toBe(true);
  });

  it('moving away or across holds its last position and says which way it was going', () => {
    const mem = H.rmMem(), t = walk(mem, 'a', 0, 0, 0, SPEED, 3, me);
    const last = mem.mobs.a.s[mem.mobs.a.s.length - 1];
    const g = H.rmAt(mem.mobs.a, t + 20000, still(me));
    expect(g.kind).toBe('away');
    expect([g.x, g.y]).toEqual([last.x, last.y]);
    expect(g.moved).toBe(false);
    expect(g.dx).toBeCloseTo(0, 5);
    expect(g.dy).toBeCloseTo(1, 5);
  });

  it('expires: moving ones after 60 s, standing ones after 3 min', () => {
    const mem = H.rmMem(), t = walk(mem, 'm', 0, 0, SPEED, 0, 3, me);
    walk(mem, 's', 9, 9, 0, 0, 3, me);
    expect(H.rmAt(mem.mobs.m, t + H.RM.EXPIRE_MS, still(me)).gone).toBeUndefined();
    expect(H.rmAt(mem.mobs.m, t + H.RM.EXPIRE_MS + 1, still(me)).gone).toBe(true);
    expect(H.rmAt(mem.mobs.s, t + H.RM.EXPIRE_MS + 1, still(me)).gone).toBeUndefined();
    expect(H.rmAt(mem.mobs.s, t + H.RM.STILL_EXPIRE_MS + 1, still(me)).gone).toBe(true);
    const list = H.rmSweep(mem, t + H.RM.EXPIRE_MS + 1, still(me));
    expect(list.map(g => g.key)).toEqual(['s']);
    expect(mem.mobs.m).toBeUndefined();   // swept
  });

  it('a fresh sample is the real position and replaces the ghost', () => {
    const mem = H.rmMem(), t = walk(mem, 'a', 0, 0, SPEED, 0, 3, me);
    const later = t + 10000;
    expect(H.rmAt(mem.mobs.a, later, still(me))).not.toBeNull();
    H.rmNote(mem, 'a', { x: 200, y: 50, z: 0, name: 'a gnoll', mx: me.x, my: me.y }, later, false);
    expect(H.rmAt(mem.mobs.a, later + 500, still(me))).toBeNull();   // fresh again: drawn as the real thing
    expect(mem.mobs.a.s.length).toBe(1);                              // the old stretch is not read across the gap
    const g = H.rmAt(mem.mobs.a, later + 6000, still(me));
    expect(g.kind).toBe('still');
    expect([g.x, g.y]).toEqual([200, 50]);
  });
});

describe('death, and your own track', () => {
  it('a death clears the ghost and a stale row cannot bring it back', () => {
    const mem = H.rmMem(), t = walk(mem, 'i:9', 0, 0, SPEED, 0, 3, { x: 500, y: 0 });
    H.rmClear(mem, 'i:9', t + 3000);
    expect(mem.mobs['i:9']).toBeUndefined();
    H.rmNote(mem, 'i:9', { x: 90, y: 0 }, t + 4000, true);
    expect(mem.mobs['i:9']).toBeUndefined();
    H.rmNote(mem, 'i:9', { x: 90, y: 0 }, t + 3000 + H.RM.EXPIRE_MS, false);   // an id reused a minute later is a new mob
    expect(mem.mobs['i:9']).toBeDefined();
  });
  it('a kill timer clears the nearest ghost of that name to its spawn point, and only that', () => {
    const mem = H.rmMem();
    H.rmNote(mem, 'i:1', { x: 0, y: 0, name: 'a gnoll' }, T0, false);
    H.rmNote(mem, 'i:2', { x: 300, y: 0, name: 'a gnoll' }, T0, false);
    H.rmNote(mem, 'i:3', { x: 10, y: 0, name: 'a bat' }, T0, false);
    expect(H.rmClearNear(mem, 'A_Gnoll', 290, 5, T0 + 100)).toBe('i:2');
    expect(Object.keys(mem.mobs).sort()).toEqual(['i:1', 'i:3']);
    expect(H.rmClearNear(mem, 'a wolf', 0, 0, T0 + 100)).toBeNull();
  });
  it('your track: blended between samples, held at the ends, trimmed to what a ghost needs', () => {
    const tr = [];
    H.rmMeNote(tr, T0, { x: 0, y: 0 });
    H.rmMeNote(tr, T0 + 1000, { x: 10, y: 0 });
    expect(H.rmPlayerAt(tr, T0 + 500).x).toBeCloseTo(5, 5);
    expect(H.rmPlayerAt(tr, T0 - 5).x).toBe(0);
    expect(H.rmPlayerAt(tr, T0 + 9999).x).toBe(10);
    expect(H.rmPlayerAt([], T0)).toBeNull();
    H.rmMeNote(tr, T0 + H.RM.ME_KEEP_MS + 5000, { x: 99, y: 0 });
    expect(tr.length).toBe(1);
  });
  it('how long ago reads as 12s / 1m05s', () => {
    expect(H.rmAgo(12400)).toBe('12s');
    expect(H.rmAgo(65000)).toBe('1m05s');
  });
});

describe('wiring in map.html', () => {
  it('records your target and the raiders\' targets, only-when-moved for the latter', () => {
    expect(MAP).toMatch(/function noteGhosts\(/);
    expect(MAP).toMatch(/\(p\.aims \|\| \[\]\)\.forEach\([^\n]*rmNote\([^\n]*, true\)/);
    expect(MAP).toMatch(/rmNote\(S\.ghosts, tk, [^\n]*, now - rAge, !!T\.raid\)/);   // yours is live (rAge 0, not only-moved); a raid-borrowed one is stamped when read
    expect(MAP).toMatch(/if \(!PART_TIMERS\) noteGhosts\(p, now, dm\)/);
  });
  it('clears on a corpse, 0 health, a kill timer, and a zone change', () => {
    expect(MAP).toMatch(/CORPSE_RE\.test\(String\(T\.name\)\) \|\| T\.hp_pct === 0\) \{ rmClear/);
    expect(MAP).toMatch(/rmClearNear\(S\.ghosts, t\.name/);
    expect(MAP).toMatch(/S\.zone = p\.zone;[^\n]*\n\s*S\.ghosts = rmMem\(\)/);
  });
  it('⚙ → Remembered mobs is in the Show list, and on by default', () => {
    expect(MAP).toMatch(/\['ghosts', 'Remembered mobs/);
    // every CFG_SHOW key defaults to true (defaultCfg), so a new key is on until switched off
    expect(MAP).toMatch(/for \(var i = 0; i < CFG_SHOW\.length; i\+\+\) show\[CFG_SHOW\[i\]\[0\]\] = true/);
  });
  it('draws on the Map and on the radar, from the same list', () => {
    expect(MAP.match(/currentGhosts\(rt\)\.forEach/g).length).toBe(2);
  });
});

// Mutation checks (2026-12-01, by hand):
//   - rmAt's `d <= reach` guard removed -> "you stepping up to it inside reach" fails (the first draft of the suite let this one SURVIVE: stopping and overshoot tests pass without the guard, so that test was added).
//   - rmAt using the loss-time spot (b.mx, b.my) instead of rmPlayerAt(track, t) -> "homes on where you are NOW" fails.
//   - rmAt's expiry using EXPIRE_MS for still mobs too -> "expires: ... standing ones after 3 min" fails.
//   - rmNote's `onlyMoved` early return dropped -> "a row that has not moved adds no sample" fails.
