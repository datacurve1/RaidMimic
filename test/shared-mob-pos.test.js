// test/shared-mob-pos.test.js — a mob's position, shared by whichever raider's Zeal reports it (the guild lead, 2026-12-03).
//
// Zeal reports a target's location only within 250 units, so a player farther away gets no distance on their own; if another
// player is in range (the tank, for example), their reading is shared to everyone. It already rides each raider's live-state
// upload and the bot's shared targets (test/raid-targets.test.js); this is the receiving half. Your own reading wins when you
// have one; otherwise the raid's newest for the same spawn id, by name only when one mob of that name is reported. There is
// no distance test anywhere. The Map labels it "seen by raid · Ns"; Target Info "· seen by raid Ns".
//
// Mutation-check: drop the id match and "spawn id first" fails; drop the age cap and "an old reading is not a position" fails;
// drop `same.length === 1` and "two of the name" fails; drop `!own.raid` in _mapSeenPos and the stamp test fails.
//
// Run: npx vitest run test/shared-mob-pos.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, ROOT, AGENT_INDEX } from './_source-slice.js';

const AGENT_RAW = readSource(AGENT_INDEX);
const AGENT = stripJs(AGENT_RAW);
const MIMIC = (f) => fs.readFileSync(path.join(ROOT, 'apps', 'mimic', f), 'utf8');
const MAP_RAW = MIMIC('map.html'), INFO_RAW = MIMIC('mobinfo.html');

const norm = (n) => String(n).toLowerCase().replace(/_/g, ' ').replace(/^[#!~]+/, '').replace(/\d+$/, '').trim();
const RAID = sliceBlock(AGENT_RAW, 'const MAP_RAID_POS_MAX_MS', '\n}\n');
const { _mapRaidPosFor, MAP_RAID_POS_MAX_MS } = new Function('_mapNormName', RAID + '\nreturn { _mapRaidPosFor, MAP_RAID_POS_MAX_MS };')(norm);
const MAPXY = sliceBlock(AGENT_RAW, 'function _mapServerXY(loc) {', '\n}\n');
const INFO = sliceBlock(AGENT_RAW, 'function _mobInfoRaidPos(', '\n}\n');
const { _mobInfoRaidPos } = new Function('_mapRaidPosFor', 'MAP_CORPSE_RE',
  MAPXY + INFO + '\nreturn { _mobInfoRaidPos };')(_mapRaidPosFor, /[`'’]s\s+corpse\d*$/i);

const NOW = 5_000_000;
const sh = (rows, pulledAt = NOW) => ({ pulledAt, rows: rows.map(r => ({ x: 100, y: 200, z: 5, n: 1, age: 0, by: ['aldenmar'], ...r })) });

describe('_mapRaidPosFor', () => {
  it('spawn id first: the row with your target\'s id, whatever else of that name is up', () => {
    const s = sh([{ id: 11, name: 'a gnoll', x: 1, y: 2 }, { id: 12, name: 'a gnoll', x: 3, y: 4 }]);
    expect(_mapRaidPosFor(s, 12, 'a gnoll', NOW)).toEqual({ x: 3, y: 4, z: 5, age_ms: 0, by: 'id' });
  });
  it('an id of yours that no row carries is nothing: another id of that name is another mob', () => {
    expect(_mapRaidPosFor(sh([{ id: 11, name: 'a gnoll' }]), 99, 'a gnoll', NOW)).toBeNull();
  });
  it('no id of yours: by name when exactly one mob of that name is reported', () => {
    expect(_mapRaidPosFor(sh([{ id: 11, name: 'Brackwyn_the_Hollow' }]), null, 'Brackwyn the Hollow', NOW)).toMatchObject({ x: 100, by: 'name' });
  });
  it('two of the name is a guess, so nothing', () => {
    expect(_mapRaidPosFor(sh([{ id: 11, name: 'a gnoll' }, { id: 12, name: 'a gnoll' }]), null, 'a gnoll', NOW)).toBeNull();
  });
  it('age is the bot\'s plus the time since the pull; an old reading is not a position', () => {
    const s = sh([{ id: 11, name: 'a gnoll', age: 4000 }], NOW);
    expect(_mapRaidPosFor(s, 11, 'a gnoll', NOW + 2000).age_ms).toBe(6000);
    expect(_mapRaidPosFor(s, 11, 'a gnoll', NOW + MAP_RAID_POS_MAX_MS)).toBeNull();
    expect(_mapRaidPosFor(sh([{ id: 11, name: 'a gnoll', age: MAP_RAID_POS_MAX_MS + 1 }]), 11, 'a gnoll', NOW)).toBeNull();
  });
  it('no shared rows, none', () => {
    expect(_mapRaidPosFor(null, 11, 'a gnoll', NOW)).toBeNull();
    expect(_mapRaidPosFor({ rows: null }, 11, 'a gnoll', NOW)).toBeNull();
  });
});

describe('Target Info: _mobInfoRaidPos', () => {
  const st = (o) => Object.assign({ target_name: 'a gnoll', target_id: 11, loc: { x: 1, y: 2, z: 3 } }, o);
  it('fills self (server axes) and the raid\'s target, marked raid with its age', () => {
    const r = _mobInfoRaidPos(st(), sh([{ id: 11, name: 'a gnoll', age: 3000 }]), NOW);
    expect(r).toEqual({ self: { x: 2, y: 1, z: 3 }, target: { x: 100, y: 200, z: 5 }, raid: { age_ms: 3000, by: 'id' } });
  });
  it('null for a player or corpse target, no self position, or nothing reported', () => {
    const s = sh([{ id: 11, name: 'a gnoll' }]);
    expect(_mobInfoRaidPos(st({ target_type: 0 }), s, NOW)).toBeNull();
    expect(_mobInfoRaidPos(st({ target_name: "a gnoll's corpse" }), s, NOW)).toBeNull();
    expect(_mobInfoRaidPos(st({ loc: undefined }), s, NOW)).toBeNull();
    expect(_mobInfoRaidPos(st({ loc: { x: 1, y: 2, z: null } }), s, NOW)).toBeNull();
    expect(_mobInfoRaidPos(st(), sh([{ id: 12, name: 'a gnoll' }]), NOW)).toBeNull();
    expect(_mobInfoRaidPos(null, s, NOW)).toBeNull();
  });
});

describe('wiring (comments stripped)', () => {
  it('Target Info takes your own reading first, then the raid\'s', () => {
    expect(AGENT).toMatch(/target_pos:\s*_mobInfoPosOrRaid\(st\),/);
    expect(AGENT).toMatch(/const own = _mobInfoPos\(st\);\s*if \(own \|\| !st \|\| !st\.target_name\) return own;/);
  });
  it('the Map fills only a target with no x of its own, and marks it raid', () => {
    expect(AGENT).toMatch(/if \(out\.target\.x == null && zone && \(out\.target\.type == null \|\| out\.target\.type === 1\) && !MAP_CORPSE_RE\.test\(String\(st\.target_name\)\)\) \{\s*const rpos = _mapRaidPosFor\(_mapSync\.targets\[zone\], out\.target\.id, st\.target_name, now\);/);
    expect(AGENT).toMatch(/raid: \{ age_ms: rpos\.age_ms, by: rpos\.by \}/);
  });
  it('a borrowed reading is never stamped as your own fresh read (seen-point position, focus)', () => {
    expect(AGENT).toMatch(/own\.x != null && !own\.raid && /);
    expect(AGENT).toMatch(/out\.target\.x != null && !out\.target\.raid && /);
  });
  it('there is no distance gate and no range constant in the code', () => {
    const block = sliceBlock(AGENT_RAW, 'function _mapRaidPosFor(', '\n}\n') + sliceBlock(AGENT_RAW, 'function _mobInfoRaidPos(', '\n}\n');
    expect(stripJs(block)).not.toMatch(/\b250\b|\bdist\b|Math\.hypot|_mapDist2/);
    expect(AGENT).not.toMatch(/\b250\b.*\b(raid|shared)\b|MAP_RAID_RANGE/);
  });
  it('the live-state upload reads target_loc only, so a borrowed reading is never sent back', () => {
    const f = sliceBlock(AGENT_RAW, 'function _liveTargetPosOf(', '\n}\n');
    expect(f).toMatch(/_mapServerXY\(st\.target_loc\)/);
    expect(f).not.toMatch(/raid/);
  });
});

describe('labels', () => {
  const rmAgo = sliceBlock(MAP_RAW, '  function rmAgo(ms) {', '\n  }\n');
  const seen = sliceBlock(MAP_RAW, '  function raidSeen(t) {', '\n  }\n');
  const { raidSeen } = new Function(rmAgo + seen + '\nreturn { raidSeen };')();
  const text = sliceBlock(INFO_RAW, '  function raidText(pos){', '\n  }\n');
  const { raidText } = new Function(text + '\nreturn { raidText };')();
  it('the Map says "seen by raid · 6s"', () => {
    expect(raidSeen({ raid: { age_ms: 6400 } })).toBe('seen by raid · 6s');
    expect(raidSeen({ raid: { age_ms: 75000 } })).toBe('seen by raid · 1m15s');
    expect(raidSeen({})).toBe('');
    expect(raidSeen(null)).toBe('');
  });
  it('Target Info says "· seen by raid 6s", and nothing for your own reading', () => {
    expect(raidText({ raid: { age_ms: 6400 } })).toBe('· seen by raid 6s');
    expect(raidText({ self: {}, target: {} })).toBe('');
    expect(raidText(null)).toBe('');
  });
  it('the Map draws it, lays no trail from it and remembers it at the time it was read', () => {
    const m = stripJs(MAP_RAW);
    expect(m).toMatch(/if \(P\.target\.raid\) \{ ctx\.save\(\); ctx\.globalAlpha = 0\.8; halo\(raidSeen\(P\.target\)/);
    expect(m).toMatch(/P\.target\.raid \? \(S\.trails\[tKey\] \|\| null\) : trailStep\(/);
    expect(m).toMatch(/now - rAge, !!T\.raid\)/);
  });
  it('Target Info paints the label from a placeholder, so the body string stays byte-stable', () => {
    const i = stripJs(INFO_RAW);
    expect(i).toContain('<small id="wpDistRaid" class="rd-raid" hidden></small>');
    expect(i).toMatch(/raidText\(mi && mi\.target_pos\)/);
  });
});
