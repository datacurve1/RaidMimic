// Script-only boss mechanics (the guild lead, raid night 2026-12-02: "Warlord Gintolaken doesn't show that he has a
// memory blur, but he did it multiple times"): the detector on the real script, the shipped dataset and the bot's catalog
// route. The agent lookup and Mob Info chips are in quest-mechanics-client.test.js (they ship with Mimic). The fixture is
// the server's own script text (SecretsOTheP/quests @ 05a3ec0e, poearthb/#Warlord_Gintolaken.lua).
//
// Run: npx vitest run test/quest-mechanics.test.js
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './_source-slice.js';

const require = createRequire(import.meta.url);
const { detectMechanics } = require('../scripts/quest-mechanics');
const GINTO = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'quest-scripts', 'poearthb_Warlord_Gintolaken.lua'), 'utf8');
const REL = 'poearthb/#Warlord_Gintolaken.lua';

describe('detectMechanics on the real Gintolaken script', () => {
  const found = detectMechanics(GINTO, REL);
  const of = (t) => found.filter((m) => m.type === t);

  it('finds the hate drop: 1% of the target\'s hate, 1/45 a second on a 1 s timer = every ~45 s', () => {
    expect(of('hate_drop')).toEqual([{ type: 'hate_drop', pct: 1, every_s: 45, script: REL + ':41' }]);
  });
  it('finds the leash: hate wiped past x -137', () => {
    expect(of('hate_wipe')).toEqual([{ type: 'hate_wipe', axis: 'x', op: '<', value: -137, script: REL + ':30' }]);
  });
  it('finds the reset: warps home and heals 30% (always under 50% HP)', () => {
    expect(of('reset_heal')).toEqual([{ type: 'reset_heal', pct: 30, below_hp_pct: 50, script: REL + ':20' }]);
  });
  it('the cited lines are the calls themselves', () => {
    const lines = GINTO.split('\n');
    expect(lines[40]).toMatch(/SetHate\(/);
    expect(lines[29]).toMatch(/WipeHateList\(/);
    expect(lines[19]).toMatch(/SetHP\(/);
  });
  it('a comment cannot satisfy it', () => {
    const commented = GINTO.split('\n').map((l) => (/SetHate\(|WipeHateList\(|SetHP\(/.test(l) ? '-- ' + l : l)).join('\n');
    expect(detectMechanics(commented, REL)).toEqual([]);
  });
});

describe('detectMechanics skips what it cannot read', () => {
  it('a wipe under two tests is not a single leash line', () => {
    const lua = 'function event_timer(e)\n\tif ( e.self:GetX() > -260 and e.self:GetZ() < 0 ) then\n\t\te.self:WipeHateList();\n\tend\nend';
    expect(detectMechanics(lua, 'z/x.lua')).toEqual([]);
  });
  it('a hate drop whose chance is not a literal is skipped', () => {
    const lua = 'eq.set_timer("drophate", 1000)\nfunction event_timer(e)\n\tif e.timer == "drophate" then\n\t\tif math.random() < CHANCE then\n\t\t\te.self:SetHate(t, math.max(1, math.floor(hate * 0.01)));\n\t\tend\n\tend\nend';
    expect(detectMechanics(lua, 'z/x.lua')).toEqual([]);
  });
  it('reads the timer period: 0.05 on a 1 s timer is every 20 s, 0.01666 is every 60 s', () => {
    const mk = (p) => 'eq.set_timer("drophate", 1000)\nfunction event_timer(e)\n\tif e.timer == "drophate" then\n\t\tif math.random() < ' + p + ' then\n\t\t\te.self:SetHate(t, math.max(1, math.floor(hate * 0.05)));\n\t\tend\n\tend\nend';
    expect(detectMechanics(mk('0.05'), 'z/x.lua')[0]).toMatchObject({ pct: 5, every_s: 20 });
    expect(detectMechanics(mk('0.01666'), 'z/x.lua')[0]).toMatchObject({ pct: 5, every_s: 60 });
  });
});

describe('shipped dataset', () => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quest-scripted.json'), 'utf8'));
  it('carries Gintolaken, and every entry has a cite', () => {
    const g = d.mechanics.find((r) => r.zone === 'poearthb' && r.npc_name === 'Warlord Gintolaken');
    expect(g.mechanics.map((m) => m.type).sort()).toEqual(['hate_drop', 'hate_wipe', 'reset_heal']);
    for (const r of d.mechanics) for (const m of r.mechanics) expect(m.script).toMatch(/^[a-z0-9_]+\/.+\.lua:\d+$/);
  });
  it('the public catalog route serves it', () => {
    const { load } = require('../utils/questScriptedCatalog');
    expect(JSON.parse(load().body).mechanics.length).toBe(d.mechanics.length);
  });
});
