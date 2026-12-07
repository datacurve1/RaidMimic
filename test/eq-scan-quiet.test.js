// test/eq-scan-quiet.test.js — the EverQuest install search stops spamming agent.log, honours a never-search list, and
// every agent.log line carries the time (the guild lead, 2026-12-04, from an agent.log full of
// "[eq-scan] skipped 2 speculative path(s) on non-local drives: B:\Quarm, B:\EQ": "we need to be able to set ignores on
// eq-scan and it shouldn't be scanning this frequently for paths", "B drive is a NAS backup", "also the agent log has no
// timestamps"; and "add an option to open the raidmimic folder ... right under the agent log").
//
// Why it scanned every few seconds: saveConfig cleared the 30 s scan cache on EVERY save, and saves are constant (every
// overlay that sizes itself persists its bounds); and the Map's keep-clear lookup re-ran discovery even with a working
// configured folder. Runs the real helpers; the wiring reads comment-stripped source.
//
// Run: npx vitest run test/eq-scan-quiet.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const main = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'main.js'), 'utf8');
const code = stripJs(main);

describe('agent.log timestamps', () => {
  const lib = evalBlock(sliceBlock(main, 'let _agentLogAtLineStart = true;', '\n}\n'), ['_stampAgentLog']);
  const at = new Date(2026, 11, 4, 9, 5, 7);
  it('every line starts with the local date and time, across chunks that split a line', () => {
    expect(lib._stampAgentLog('[eq-scan] one\n', at)).toBe('2026-12-04 09:05:07 [eq-scan] one\n');
    // an agent chunk with two lines and a third left open
    expect(lib._stampAgentLog('[agent] a\nb\nc', at)).toBe('2026-12-04 09:05:07 [agent] a\n2026-12-04 09:05:07 b\n2026-12-04 09:05:07 c');
    // the rest of that open line gets no second stamp
    expect(lib._stampAgentLog(' tail\n', at)).toBe(' tail\n');
    expect(lib._stampAgentLog('next\n', at)).toBe('2026-12-04 09:05:07 next\n');
  });
  it('appendAgentLog stamps before it keeps or writes the line', () => {
    expect(code).toMatch(/function appendAgentLog\(line\) \{\s*line = _stampAgentLog\(line\);/);
  });
});

describe('the never-search list', () => {
  const lib = evalBlock(sliceBlock(main, 'function _eqScanIgnored(dir, list) {', '\n}\n'), ['_eqScanIgnored']);
  const norm = (a) => a.map(p => String(p).trim().replace(/[\\/]+$/, '').toLowerCase());
  it('a bare drive covers everything on it; a folder covers itself and below; nothing else', () => {
    expect(lib._eqScanIgnored('B:\\Quarm', norm(['B:']))).toBe(true);
    expect(lib._eqScanIgnored('B:\\EQ', norm(['b:\\']))).toBe(true);
    expect(lib._eqScanIgnored('C:\\EverQuest', norm(['C:\\EverQuest\\']))).toBe(true);
    expect(lib._eqScanIgnored('C:\\EverQuestTLP', norm(['C:\\EverQuest']))).toBe(false);
    expect(lib._eqScanIgnored('D:\\EQ', norm(['B:']))).toBe(false);
    expect(lib._eqScanIgnored('D:\\EQ', [])).toBe(false);
  });
  it('guesses skip it (default folders and takp* drive roots); a configured folder is never on this path', () => {
    expect(code).toMatch(/for \(const dir of EQ_DEFAULT_DIRS\) \{\s*if \(_eqScanIgnored\(dir, ignore\)\) continue;/);
    expect(code).toMatch(/for \(const root of _takpRoots\(local\)\) if \(!_eqScanIgnored\(root, ignore\)\) probe\(root, 'common'\);/);
    expect(code).toMatch(/eqScanIgnore: \[\],/);
  });
  it('Settings → EverQuest folders edits it, one per line, and saves it with the folders', () => {
    const s = stripJs(fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'settings.html'), 'utf8'));
    expect(s).toMatch(/<textarea id="eqScanIgnore"/);
    expect(s).toMatch(/eqPaths, eqPathsExcluded,\s*eqScanIgnore: _eqScanIgnoreFromBox\(\),/);
    expect(s).toMatch(/eqScanIgnore: _eqScanIgnoreFromBox\(\),\s*botUrl:/);   // the Save button lights for it
  });
});

describe('scanning less often', () => {
  const lib = evalBlock(sliceBlock(main, 'function _eqCfgSig(cfg) {', '\n}\n'), ['_eqCfgSig']);
  it('a save that moves no folder setting leaves the cache; one that does clears it', () => {
    const a = { eqPaths: ['A:\\EQ'], eqPathsExcluded: [], eqScanIgnore: [], overlayBounds: { dps: { x: 1 } } };
    const b = { ...a, overlayBounds: { dps: { x: 2 } } };
    const c = { ...a, eqScanIgnore: ['B:'] };
    expect(lib._eqCfgSig(a)).toBe(lib._eqCfgSig(b));
    expect(lib._eqCfgSig(a)).not.toBe(lib._eqCfgSig(c));
    expect(code).toMatch(/if \(sig !== _lastEqCfgSig\) \{ _lastEqCfgSig = sig; _invalidateEqScan\(\); \}/);
  });
  it('the skipped-drives line is written once per set, not on every scan', () => {
    expect(code).toMatch(/if \(skipped\.length && skipKey !== _eqScanSkipLogged\) \{\s*_eqScanSkipLogged = skipKey;/);
  });
  it('the Map\'s keep-clear lookup skips discovery when a configured folder works', () => {
    const fn = stripJs(sliceBlock(main, 'function _newestUiIniFile(char) {', '\n}\n'));
    expect(fn).toMatch(/for \(const h of \(configuredWorks \? hints : \[\.\.\.hints, null\]\)\)/);
  });
});

describe('Open Raid Mimic folder', () => {
  it('sits right under "Show agent log…" in the tray, and Settings → This PC → Files has both', () => {
    expect(code).toMatch(/label: 'Show agent log…'[^\n]*\n\s*\{ label: 'Open Raid Mimic folder', click: \(\) => shell\.openPath\(_installFolder\(\)\) \},/);
    expect(code).toMatch(/function _installFolder\(\) \{ return path\.dirname\(app\.getPath\('exe'\)\); \}/);
    expect(code).toMatch(/ipcMain\.handle\('files:open-install-folder', \(\) => shell\.openPath\(_installFolder\(\)\)\);/);
    const settings = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'settings.html'), 'utf8');
    expect(settings).toMatch(/id="openInstallFolderBtn"/);
    expect(settings).toMatch(/window\.mimic\.openInstallFolder\(\)/);
  });
});
