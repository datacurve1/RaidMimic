// test/rathe-council-clock.test.js — the Rathe Council: clock position + mez / no mez for twelve identical mobs.
//
// The guild lead, 2026-12-04: "we need the spawn id mixed with mob position to denote which are mezzable and which are
// not ... a note as to which position they're in based on a 'clock' with North heading. 12 North, 1, 2, 3 clockwise".
// Twelve mobs named "A Rathe Councilman" share a look; which NPC type spawns (mezzable 222003, not 222039) is fixed by
// spawn point (poearthb RatheCouncil.lua). The agent maps a position on a home point to its clock + mez, remembers the
// spawn id from there, and the overlays draw a chip. Server frame: +Y north, +X WEST.
//
// Behaviour, not text: the real ring functions from the agent and the real ringChipHtml from both overlays, with the
// collaborators that live elsewhere in the monolith (_zealState, zone names, the shared-target store) stubbed.
//
// Run: npx vitest run test/rathe-council-clock.test.js

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readSource, AGENT_INDEX, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const agent = readSource(AGENT_INDEX);
const mobinfo = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'mobinfo.html'), 'utf8');
const extarget = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'extarget.html'), 'utf8');

const NAME = 'A Rathe Councilman';
const ZONE = 'poearthb';

function load(shared = { rows: [], pulledAt: 0 }, zealState = {}) {
  const ring = sliceBlock(agent, 'const RING_ENCOUNTERS = [', '\n// ── Live character state → bot');
  const rpos = sliceBlock(agent, 'const MAP_RAID_POS_MAX_MS = 30 * 1000;', '\n}\n');
  const swap = sliceBlock(agent, 'function _mapServerXY(loc) {', '\n}\n');
  const harness = `
    const _zealState = ${JSON.stringify(zealState)};
    const _mapSync = { targets: { poearthb: ${JSON.stringify(shared)} } };
    function _mapNormName(n){ return String(n == null ? '' : n).toLowerCase().replace(/_/g, ' ').trim(); }
    function _mapZoneShort(z){ return Number(z) === 222 ? 'poearthb' : (Number(z) === 71 ? 'airplane' : null); }
    ${swap}
    ${rpos}
  `;
  return evalBlock(harness + ring, [
    'RING_ENCOUNTERS', 'ringEncounterFor', 'ringHomeFor', 'ringClockNow', 'ringNote', 'ringInfoFor',
    'ringZoneTick', '_ringForTarget', '_attachRingToExtRows', '_ringMem',
  ]);
}

// The twelve home points as the guild lead's verified table gives them: clock, spawn2, x, y, mez.
const TABLE = [
  [12, 369381, 2051, 475, false], [1, 369382, 2019, 464, true], [2, 369383, 1996, 437, false],
  [3, 369384, 1984, 408, true], [4, 369385, 1996, 377, false], [5, 369386, 2018, 352, true],
  [6, 369387, 2051, 340, true], [7, 369376, 2084, 353, false], [8, 369377, 2107, 376, true],
  [9, 369378, 2119, 408, false], [10, 369379, 2106, 439, false], [11, 369380, 2083, 463, true],
];

let R;
beforeEach(() => { R = load(); });

describe('the twelve home points', () => {
  it('each point maps to its clock and mez, by the real function', () => {
    const enc = R.ringEncounterFor(ZONE, NAME);
    expect(enc).toBeTruthy();
    expect(enc.points).toHaveLength(12);
    for (const [clock, spawn2, x, y, mez] of TABLE) {
      const home = R.ringHomeFor(enc, { x, y });
      expect(home, 'point ' + clock).toBeTruthy();
      expect(home.clock).toBe(clock);
      expect(home.mez).toBe(mez);
      expect(home.spawn2).toBe(spawn2);
      expect(R.ringInfoFor(ZONE, NAME, null, { x, y })).toMatchObject({ clock, mez, src: 'home' });
    }
    expect(TABLE.filter(r => r[4])).toHaveLength(6);   // six mezzable, six not
  });

  it('every point agrees with its own live clock around the centre (table and maths cannot drift apart)', () => {
    const enc = R.ringEncounterFor(ZONE, NAME);
    for (const [clock, , x, y] of TABLE) expect(R.ringClockNow(enc, { x, y }), 'clock ' + clock).toBe(clock);
  });

  it('10 units off a point still matches; 25 units off does not', () => {
    const enc = R.ringEncounterFor(ZONE, NAME);
    expect(R.ringHomeFor(enc, { x: 2051 + 10, y: 475 }).clock).toBe(12);
    expect(R.ringHomeFor(enc, { x: 2051, y: 475 - 10 }).clock).toBe(12);
    // 25 off, straight out from the ring and straight in (sideways, 25 units would be nearer its neighbour: 34 apart)
    expect(R.ringHomeFor(enc, { x: 2051, y: 475 + 25 })).toBe(null);
    expect(R.ringHomeFor(enc, { x: 2051, y: 475 - 25 })).toBe(null);
    expect(R.ringHomeFor(enc, null)).toBe(null);
    expect(R.ringHomeFor(enc, { x: NaN, y: 1 })).toBe(null);
  });
});

describe('the live clock', () => {
  it('north is 12, and +X is west: a mob EAST of centre (lower X) is 3 o\'clock', () => {
    const enc = R.ringEncounterFor(ZONE, NAME);
    const c = enc.center;
    expect(R.ringClockNow(enc, { x: c.x, y: c.y + 60 })).toBe(12);
    expect(R.ringClockNow(enc, { x: c.x - 60, y: c.y })).toBe(3);   // east
    expect(R.ringClockNow(enc, { x: c.x, y: c.y - 60 })).toBe(6);   // south
    expect(R.ringClockNow(enc, { x: c.x + 60, y: c.y })).toBe(9);   // west
  });

  it('is null at the centre, where a direction means nothing', () => {
    const enc = R.ringEncounterFor(ZONE, NAME);
    expect(R.ringClockNow(enc, { x: enc.center.x + 3, y: enc.center.y - 2 })).toBe(null);
  });

  it('a mob off every point and never identified gets position only, with no mez claim', () => {
    const c = R.ringEncounterFor(ZONE, NAME).center;
    const info = R.ringInfoFor(ZONE, NAME, 777001, { x: c.x - 40, y: c.y + 2 });   // between points, east side
    expect(info).toMatchObject({ clock: 3, mez: null, src: 'pos' });
  });

  it('shows nothing at all with no position and no remembered id', () => {
    expect(R.ringInfoFor(ZONE, NAME, 777002, null)).toBe(null);
    expect(R.ringInfoFor(ZONE, NAME, null, null)).toBe(null);
  });
});

describe('a spawn id learned at home', () => {
  it('keeps its clock and mez after the mob moves away', () => {
    expect(R.ringInfoFor(ZONE, NAME, 555100, { x: 2018, y: 352 })).toMatchObject({ clock: 5, mez: true, src: 'home' });
    // pulled, now far from the ring: the id still answers with its HOME clock + mez
    const away = R.ringInfoFor(ZONE, NAME, 555100, { x: 2300, y: 100 });
    expect(away).toMatchObject({ clock: 5, mez: true, src: 'id' });
    // with no position at all, the id alone is enough
    expect(R.ringInfoFor(ZONE, NAME, 555100, null)).toMatchObject({ clock: 5, mez: true, src: 'id' });
    // a different id that was never at home is not guessed from it
    expect(R.ringInfoFor(ZONE, NAME, 555101, { x: 2300, y: 100 })?.mez ?? null).toBe(null);
  });

  it('is learned by ringNote from any source that pairs an id with a position, and a no-mez point is remembered as no mez', () => {
    R.ringNote(ZONE, NAME, 555200, { x: 2051, y: 475 });
    expect(R.ringInfoFor(ZONE, NAME, 555200, null)).toMatchObject({ clock: 12, mez: false, src: 'id' });
    R.ringNote(ZONE, NAME, 0, { x: 2051, y: 340 });   // 0 is "no target", never an id
    R.ringNote(ZONE, NAME, 555201, { x: 2300, y: 100 });   // not on a point: nothing learned
    expect(R.ringInfoFor(ZONE, NAME, 555201, null)).toBe(null);
  });

  it('is dropped when the zone changes', () => {
    R.ringNote(ZONE, NAME, 555300, { x: 2084, y: 353 });
    expect(R.ringInfoFor(ZONE, NAME, 555300, null)).toMatchObject({ clock: 7, mez: false });
    R.ringZoneTick('airplane');
    R.ringZoneTick(ZONE);   // back again: the old ids are gone
    expect(R.ringInfoFor(ZONE, NAME, 555300, null)).toBe(null);
  });
});

describe('no chip for anything else', () => {
  it('other mob names and other zones get nothing, even on a home point', () => {
    const p = { x: 2018, y: 352 };
    expect(R.ringInfoFor(ZONE, 'a rathe guard', 1, p)).toBe(null);
    expect(R.ringInfoFor('airplane', NAME, 1, p)).toBe(null);
    expect(R.ringEncounterFor('airplane', NAME)).toBe(null);
    R.ringNote('airplane', NAME, 4242, p);
    expect(R.ringInfoFor(ZONE, NAME, 4242, null)).toBe(null);
  });

  it('name spelling from Zeal or the catalog still matches (underscores, #, case)', () => {
    expect(R.ringInfoFor(ZONE, 'a_rathe_councilman', 1, { x: 1984, y: 408 })).toMatchObject({ clock: 3, mez: true });
    expect(R.ringInfoFor(ZONE, '#A Rathe Councilman', 1, { x: 1984, y: 408 })).toMatchObject({ clock: 3, mez: true });
  });

  it('Target Info payload: null for another mob or zone, a ring for a councilman (own position, or the raid\'s)', () => {
    // pipe frame is swapped: server x = pipe y, server y = pipe x. Home point 6 is server (2051, 340).
    const own = { zone: 222, target_name: NAME, target_id: 6001, target_loc: { x: 340, y: 2051, z: 0 } };
    expect(R._ringForTarget(own)).toMatchObject({ clock: 6, mez: true, src: 'home' });
    expect(R._ringForTarget({ ...own, target_name: 'a rathe guard' })).toBe(null);
    expect(R._ringForTarget({ ...own, zone: 71 })).toBe(null);
    expect(R._ringForTarget({ zone: 222 })).toBe(null);
    // no own position: the raid's reading of that spawn id (server frame, age on the bot's clock)
    const R2 = load({ rows: [{ id: 6002, name: NAME, x: 1996, y: 437, z: 0, age: 1000 }], pulledAt: Date.now() });
    const far = { zone: 222, target_name: NAME, target_id: 6002 };
    expect(R2._ringForTarget(far)).toMatchObject({ clock: 2, mez: false, src: 'home' });
  });

  it('Extended Target rows: only councilmen get a ring, learned ids answer without a position', () => {
    const zs = { Aldenmar: { zone: 222, target_id: 7001, target_name: NAME, target_loc: { x: 352, y: 2018, z: 0 } } };
    const E = load({ rows: [{ id: 7002, name: NAME, x: 2106, y: 439, z: 0, age: 0 }], pulledAt: Date.now() }, zs);
    const rows = [
      { name: NAME, kind: 'npc', spawn_id: 7001 },   // my own target, on point 5
      { name: NAME, kind: 'npc', spawn_id: 7002 },   // the raid's reading, on point 10
      { name: NAME, kind: 'npc', spawn_id: 7003 },   // nobody has a position for it
      { name: 'a rathe guard', kind: 'npc', spawn_id: 7004 },
      { name: NAME, kind: 'player', spawn_id: 7005 },
    ];
    const out = E._attachRingToExtRows(rows, 'aldenmar', Date.now());
    expect(out[0].ring).toMatchObject({ clock: 5, mez: true });
    expect(out[1].ring).toMatchObject({ clock: 10, mez: false });
    expect(out[2].ring).toBeUndefined();
    expect(out[3].ring).toBeUndefined();
    expect(out[4].ring).toBeUndefined();
    // id 7001 was learned just now; once it is off its point, the id still answers
    E._ringMem.m.set(7003, { clock: 8, mez: true });
    expect(E._attachRingToExtRows(rows, 'Aldenmar', Date.now())[2].ring).toMatchObject({ clock: 8, mez: true, src: 'id' });
    // another zone: rows come back untouched
    const other = load({ rows: [] }, { Aldenmar: { zone: 71 } });
    expect(other._attachRingToExtRows(rows, 'Aldenmar', Date.now())).toBe(rows);
  });
});

describe('where the agent learns', () => {
  it('feeds the ring from your own target frame and from the raid\'s shared targets', () => {
    const noteState = stripJs(sliceBlock(agent, 'function _mapNoteState(character, prev, next, now) {', '\n  // The mob in your target window died'));
    expect(noteState).toMatch(/ringNote\(zone, next\.target_name, next\.target_id, tl\)/);
    const shared = stripJs(sliceBlock(agent, 'function _mapApplyShared(zone, j, now) {', '_mapSync.targets[zone] = { rows, pulledAt: now };')
      + agent.slice(agent.indexOf('_mapSync.targets[zone] = { rows, pulledAt: now };'), agent.indexOf('_mapSync.targets[zone] = { rows, pulledAt: now };') + 400));
    expect(shared).toMatch(/for \(const r of rows\) ringNote\(zone, r\.name, r\.id, r\)/);
  });

  it('Target Info and both Extended Target paths carry the ring', () => {
    const mi = stripJs(sliceBlock(agent, 'function buildMobInfo() {', '\n}\n'));
    expect(mi).toMatch(/target_ring:\s*_ringForTarget\(st, selfChar\)/);
    const code = stripJs(agent);
    expect(code.match(/_attachRingToExtRows\(/g).length).toBeGreaterThanOrEqual(3);   // definition + bot path + self path
  });
});

describe('overlay chips', () => {
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const miBlock = sliceBlock(mobinfo, '  function ringChipHtml(mi){', '\n  }\n');
  const exBlock = sliceBlock(extarget, '  function ringChipHtml(r){', '\n  }\n');
  const miChip = (r) => evalBlock('const esc = ' + esc.toString() + ';' + miBlock, ['ringChipHtml']).ringChipHtml({ target_ring: r });
  const exChip = (r) => evalBlock('const esc = ' + esc.toString() + ';' + exBlock, ['ringChipHtml']).ringChipHtml(r);
  const tip = 'Clock: 12 = north. <b>x</b>';

  for (const [label, chip] of [['Target Info', miChip], ['Extended Target', exChip]]) {
    it(label + ': MEZ is a green chip, NO MEZ a red one, position-only a dim one with no mez claim', () => {
      const mez = chip({ clock: 6, mez: true, src: 'home', tip });
      expect(mez).toContain('class="ring mez"');
      expect(mez).toContain('>6 o\'clock · MEZ OK</span>');   // not a bare "MEZ": Extended Target's purple MEZ means mezzed now
      expect(mez).toContain('title="Clock: 12 = north. &lt;b&gt;x&lt;/b&gt;"');   // tooltip escaped
      const no = chip({ clock: 12, mez: false, src: 'id', tip });
      expect(no).toContain('class="ring nomez"');
      expect(no).toContain('>12 o\'clock · NO MEZ</span>');
      const pos = chip({ clock: 3, mez: null, src: 'pos', tip });
      expect(pos).toContain('class="ring pos"');
      expect(pos).toContain('>~3 o\'clock?</span>');
      expect(pos).not.toMatch(/MEZ/);
      expect(pos).toContain('mez status is unknown');
    });

    it(label + ': nothing for no ring, a bad clock, or another mob', () => {
      for (const r of [null, undefined, {}, { clock: 0 }, { clock: 13 }, { clock: 2.5 }, { clock: 'x' }]) expect(chip(r)).toBe('');
    });
  }

  it('both overlays place the chip next to the name, and nothing is under 11px', () => {
    const mi = stripJs(mobinfo), ex = stripJs(extarget);
    expect(mi).toMatch(/spawnIdHtml\(mi\)\+ringChipHtml\(mi\)\+\(mi\.past \? '' : ringMezHtml\(mi\.target_ring\)\)\+cls/);
    expect(ex).toMatch(/<span class="nm">' \+ nm \+ '<\/span>' \+ ringChipHtml\(t\.ring\) \+ ringMezHtml\(t\.ring\)/);
    for (const css of [mobinfo, extarget]) {
      const rule = /^\s*\.ring\{font-size:(\d+)px/m.exec(css);
      expect(rule && Number(rule[1])).toBeGreaterThanOrEqual(11);
    }
  });
});
