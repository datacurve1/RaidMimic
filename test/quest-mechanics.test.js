// Script-only boss mechanics (the guild lead, raid night 2026-12-02: "Warlord Gintolaken doesn't show that he has a
// memory blur, but he did it multiple times"): the detector on the real script, the agent's lookup, and the Mob Info
// chips. The fixture is the server's own script text (SecretsOTheP/quests @ 05a3ec0e, poearthb/#Warlord_Gintolaken.lua).
//
// Run: npx vitest run test/quest-mechanics.test.js
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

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

describe('agent lookup', () => {
  let agent;
  beforeAll(() => { agent = require('../packages/wolfpack-logsync/index.js'); });
  beforeEach(() => { agent._questScriptedResetForTest(); });
  const load = () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-'));
    const f = path.join(tmp, 'q.json');
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quest-scripted.json'), 'utf8'));
    fs.writeFileSync(f, JSON.stringify({ entries: d.spawns.slice(0, 1), mechanics: d.mechanics }));
    expect(agent.loadQuestScriptedFromDisk(f)).toBe(true);
    fs.rmSync(tmp, { recursive: true, force: true });
  };
  it('nothing without the dataset', () => { expect(agent.scriptMechanicsFor('Warlord Gintolaken', 222)).toBe(null); });
  it('finds him by name in Plane of Earth B (zone 222), however the log spells it', () => {
    load();
    expect(agent.scriptMechanicsFor('Warlord Gintolaken', 222).map((m) => m.type).sort()).toEqual(['hate_drop', 'hate_wipe', 'reset_heal']);
    expect(agent.scriptMechanicsFor('#Warlord_Gintolaken', 222)).not.toBe(null);
  });
  it('not in another zone, and not for another mob', () => {
    load();
    expect(agent.scriptMechanicsFor('Warlord Gintolaken', 215)).toBe(null);
    expect(agent.scriptMechanicsFor('a decaying skeleton', 222)).toBe(null);
  });
  it('both Mob Info builders send it', () => {
    const s = stripJs(fs.readFileSync(path.join(ROOT, 'packages', 'wolfpack-logsync', 'index.js'), 'utf8'));
    expect(s).toMatch(/script_mechanics:\s*scriptMechanicsFor\(e\.name, zone\)/);
    expect(s).toMatch(/script_mechanics:\s*scriptMechanicsFor\(st\.target_name, myZoneId\)/);
  });
});

describe('Mob Info chips', () => {
  const html = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'mobinfo.html'), 'utf8');
  const esc = sliceBlock(html, '  function esc(s){', '\n');
  const block = sliceBlock(html, '  function scriptChips(list){', '    return out;\n  }\n');
  const { scriptChips } = evalBlock(esc + block, ['scriptChips']);
  const g = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quest-scripted.json'), 'utf8')).mechanics.find((r) => r.npc_name === 'Warlord Gintolaken').mechanics;

  it('says each trick in a few plain words', () => {
    const h = scriptChips(g);
    expect(h).toContain(">Drops target's hate to 1% · ~45 s, random<");
    expect(h).toContain('>Wipes hate if pulled below x −137<');
    expect(h).toContain('>Warps home, heals 30% if it loses you · always under 50% HP<');
    expect((h.match(/class="chip warn"/g) || []).length).toBe(3);
  });
  it('the tooltip cites the script line', () => {
    expect(scriptChips(g)).toContain('poearthb/#Warlord_Gintolaken.lua:41');
  });
  it('draws nothing for null, junk or an unknown type', () => {
    expect(scriptChips(null)).toBe('');
    expect(scriptChips([null, { type: 'x' }, { type: 'hate_drop', pct: 0, every_s: 5 }])).toBe('');
  });
  it('the Stats tab paints them', () => {
    expect(stripJs(html)).toMatch(/chips \+= scriptChips\(mi\.script_mechanics\);/);
  });
});
