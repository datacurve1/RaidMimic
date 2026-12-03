// Map ⚙ → Blind → Blind size (the guild lead, 2026-12-02: "The fullscreen versus mini versus regular size for blind mode should be
// an option and default to the map size if set/used, otherwise go with fullscreen").
//
// Runs the real _blindMapPlan from apps/mimic/main.js, and checks the wiring (cfg key, IPC, bridge, the page's select) on
// comment-stripped text. cfg.blindMapSize in main's config is the ONE copy; the page only shows it.
//
// Mutation-checked: (1) making 'auto' return 'cover' regardless of cfg.showMap turns "auto keeps a Map the raider uses" red;
// (2) dropping the `if (mapMode === 'full') return 'keep';` line turns "Full mode is left alone by every setting" red.
//
// Run: npx vitest run test/map-blind-size.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, evalBlock, stripJs, ROOT } from './_source-slice.js';

const MAIN_RAW = readSource(path.join(ROOT, 'apps', 'mimic', 'main.js'));
const MAIN = stripJs(MAIN_RAW);
const PRELOAD = stripJs(readSource(path.join(ROOT, 'apps', 'mimic', 'preload.js')));
const MAP = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
const SCRIPT = stripJs(MAP.slice(MAP.lastIndexOf('<script>'), MAP.lastIndexOf('</script>')));
const { _blindMapPlan: plan } = evalBlock(sliceBlock(MAIN_RAW, 'function _blindMapPlan(cfg, mapMode, miniOn) {', '\n}\n'), ['_blindMapPlan']);

describe('_blindMapPlan', () => {
  it("'full' always covers EverQuest (a Window-mode Map, mini or not)", () => {
    expect(plan({ blindMapSize: 'full', showMap: true }, 'window', false)).toBe('cover');
    expect(plan({ blindMapSize: 'full', showMap: false }, 'window', false)).toBe('cover');
  });
  it("'window' keeps the Map's rectangle", () => {
    expect(plan({ blindMapSize: 'window', showMap: false }, 'window', false)).toBe('keep');
    expect(plan({ blindMapSize: 'window', showMap: true }, 'window', true)).toBe('keep');
  });
  it("'mini' puts the Map in mini mode, or leaves it when it already is", () => {
    expect(plan({ blindMapSize: 'mini', showMap: true }, 'window', false)).toBe('mini');
    expect(plan({ blindMapSize: 'mini', showMap: false }, 'window', false)).toBe('mini');
    expect(plan({ blindMapSize: 'mini' }, 'window', true)).toBe('keep');
  });
  it('auto keeps a Map the raider uses, in whatever size it has', () => {
    expect(plan({ blindMapSize: 'auto', showMap: true }, 'window', false)).toBe('keep');
    expect(plan({ blindMapSize: 'auto', showMap: true }, 'window', true)).toBe('keep');   // mini stays mini
    expect(plan({ blindMapSize: 'auto', showMap: true }, 'full', false)).toBe('keep');    // Full stays Full
  });
  it('auto covers EverQuest when blind is the only thing showing the Map', () => {
    expect(plan({ blindMapSize: 'auto', showMap: false }, 'window', false)).toBe('cover');
    expect(plan({ blindMapSize: 'auto' }, 'window', false)).toBe('cover');
  });
  it('unset, empty or unknown is auto', () => {
    expect(plan({ showMap: true }, 'window', false)).toBe('keep');
    expect(plan({ showMap: false }, 'window', false)).toBe('cover');
    expect(plan({ blindMapSize: 'huge', showMap: false }, 'window', false)).toBe('cover');
    expect(plan(null, 'window', false)).toBe('cover');
  });
  it('Full mode is left alone by every setting', () => {
    for (const s of ['auto', 'full', 'window', 'mini']) {
      for (const showMap of [true, false]) expect(plan({ blindMapSize: s, showMap }, 'full', false), s).toBe('keep');
    }
  });
});

describe('wiring', () => {
  it('main keeps the setting in cfg.blindMapSize, default auto, and reads it where blind starts', () => {
    expect(MAIN).toMatch(/blindMapSize: 'auto',/);
    expect(MAIN).toMatch(/const plan = _blindMapPlan\(cfg, _mapFull \? 'full' : 'window', !!cfg\.mapPreMini\);/);
    expect(MAIN).toMatch(/ipcMain\.handle\('map-blind-size-get'/);
    expect(MAIN).toMatch(/ipcMain\.handle\('map-blind-size-set'[\s\S]{0,260}cfg\.blindMapSize = next; saveConfig\(cfg\)/);
  });
  it('mini for blind is sent to the page and taken back when blind ends', () => {
    expect(MAIN).toMatch(/webContents\.send\('map-blind-mini', !!on\)/);
    expect(MAIN).toMatch(/if \(!on && _mapBlindMini\) \{ _mapBlindMini = false; _mapBlindMiniPush\(false\);/);
    expect(PRELOAD).toMatch(/onMapBlindMini:\s+\(cb\)\s+=> ipcRenderer\.on\('map-blind-mini'/);
    expect(SCRIPT).toMatch(/onMapBlindMini\(function \(on\) \{ setMini\(on\); \}\)/);
  });
  it('the bridge reads and writes it', () => {
    expect(PRELOAD).toMatch(/getBlindMapSize:\s+\(\)\s+=> ipcRenderer\.invoke\('map-blind-size-get'\)/);
    expect(PRELOAD).toMatch(/setBlindMapSize:\s+\(v\)\s+=> ipcRenderer\.invoke\('map-blind-size-set', v\)/);
  });
  it('⚙ → Blind has the select, in the Blind section, with the four choices', () => {
    const body = MAP.slice(MAP.indexOf('<body>'), MAP.indexOf('<script src="kiteCoach.js">'));
    const grp = body.indexOf('<div class="grp">Blind</div>');
    const sel = body.indexOf('id="cfgBlindSize"');
    expect(grp).toBeGreaterThan(0);
    expect(sel).toBeGreaterThan(grp);
    expect(sel).toBeLessThan(body.indexOf('id="cfgBlindView"') + 2500);
    expect(body.slice(sel, sel + 400)).toMatch(/value="auto">Auto<[\s\S]*value="full">[^<]*<[\s\S]*value="window">[^<]*<[\s\S]*value="mini">[^<]*</);
    expect(body.slice(body.lastIndexOf('<label', sel), sel)).toMatch(/title="[^"]*Auto:/);
    expect(SCRIPT).toMatch(/mm\.getBlindMapSize\(\)/);
    expect(SCRIPT).toMatch(/mm\.setBlindMapSize\(blindSizeSel\.value\)/);
  });
  it('a covered Map does not grow its window when ⚙ opens (it would drift off EverQuest)', () => {
    expect(SCRIPT).toMatch(/S\.sideMode === 'grow' && S\.mode !== 'full' && !S\.blindCovered/);
  });
});
