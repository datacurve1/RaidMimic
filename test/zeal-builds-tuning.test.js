// test/zeal-builds-tuning.test.js — the guild's own Zeal builds ride the tuning poll (the guild lead, 2026-12-02:
// "don't hardcode the davehess/zeal into this"). overlay_tuning.zeal_builds is read with the rest of the row and served
// as `zeal_builds` beside `class_sets` on both the overlay-tuning route and the multiplexed poll's tuning stream; Mimic
// validates each entry (apps/mimic/zealUpdater.js cleanGuildBuilds, on beta).
//
// Runs the real _refreshOverlayTuningCache / _overlayZealBuilds from index.js against a stubbed Supabase.
//
// Run: npx vitest run test/zeal-builds-tuning.test.js

import { describe, it, expect } from 'vitest';
import { readSource, BOT_INDEX, sliceBlock, stripJs } from './_source-slice.js';

const bot = readSource(BOT_INDEX);
const block = sliceBlock(bot, 'let _overlayTuningCache = {', '\n}\n')
  + '\n' + sliceBlock(bot, 'async function _overlayZealBuilds() {', '\n}');

function load(rows) {
  const calls = [];
  const supabase = { select: async (table, q) => { calls.push([table, q]); if (rows instanceof Error) throw rows; return rows; } };
  const fakeRequire = (m) => (m === './utils/supabase' ? supabase : { setRuntimeHalt() {} });
  // eslint-disable-next-line no-new-func
  const api = new Function('require', 'process', block + '\nreturn { _overlayZealBuilds, cache: () => _overlayTuningCache };')(
    fakeRequire, { env: {} });
  return { ...api, calls };
}

describe('zeal_builds on the tuning row', () => {
  it('is selected with the row and served as the guild set it', async () => {
    const builds = [{ id: 'test', label: 'Our test build', repo: 'owner/Zeal', tag: 'test-all-build' }];
    const t = load([{ tuning: { x: 1 }, class_sets: {}, zeal_builds: builds }]);
    expect(await t._overlayZealBuilds()).toEqual(builds);
    expect(t.calls[0][1]).toMatch(/select=tuning,class_sets,zeal_builds/);
  });

  it('no row, a non-array or a failed read serve an empty list, never a throw', async () => {
    expect(await load([])._overlayZealBuilds()).toEqual([]);
    expect(await load([{ tuning: {}, class_sets: {}, zeal_builds: { id: 'x' } }])._overlayZealBuilds()).toEqual([]);
    expect(await load(new Error('down'))._overlayZealBuilds()).toEqual([]);
  });

  it('caps the list at 8', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + i }));
    expect(await load([{ tuning: {}, class_sets: {}, zeal_builds: many }])._overlayZealBuilds()).toHaveLength(8);
  });

  it('both tuning responses carry it beside class_sets', () => {
    const code = stripJs(bot);
    expect(code).toMatch(/class_sets: classSets, zeal_builds: zealBuilds, raid_hold: _raidHoldNow\(tuning\)/);
    expect(code).toMatch(/class_sets: classSets, zeal_builds: zealBuilds, raid_hold: _raidHoldNow\(tune\)/);
  });
});
