// Script-only boss mechanics, the client half (agent lookup + Mob Info chips). Split from quest-mechanics.test.js so the
// data half (detector, dataset, catalog route) can run on main, where the agent and overlay change only arrive with the
// next stable Mimic cut. The guild lead, raid night 2026-12-02: "Warlord Gintolaken doesn't show that he has a memory blur".
//
// Run: npx vitest run test/quest-mechanics-client.test.js
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const require = createRequire(import.meta.url);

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
