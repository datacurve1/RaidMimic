// test/zeal-source.test.js — Mimic can install Zeal from the guild's fork as well as the official
// release (the guild lead, 2026-10-01: "build the option into mimic to pull my zeal repo's build as
// an option").
//
// The fork's test-all branch builds on GitHub into one rolling prerelease (tag test-all-build), so
// the tag never changes; a build is named by its commit, "testall-<hash>", the label Zeal's own
// options window shows. Runs the real zealUpdater against a stubbed GitHub (no network) and checks
// the main.js / preload / Settings wiring as comment-stripped source.
//
// Run: npx vitest run test/zeal-source.test.js

import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, ROOT } from './_source-slice.js';

const require = createRequire(import.meta.url);
const GH = require.resolve('../apps/mimic/ghDownload.js');
const ZU = require.resolve('../apps/mimic/zealUpdater.js');

// One stored (uncompressed) entry per file: local headers, central directory, end record.
function makeZip(files) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(content);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt32LE(d.length, 18); lh.writeUInt32LE(d.length, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt32LE(d.length, 20); ch.writeUInt32LE(d.length, 24);
    ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, d); centrals.push(ch, n);
    off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8); eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const TEST_URL = 'https://api.github.com/repos/davehess/Zeal/releases/tags/test-all-build';
const OFFICIAL_URL = 'https://api.github.com/repos/CoastalRedwood/Zeal/releases/latest';
const ZIP_URL = 'https://github.com/davehess/Zeal/releases/download/test-all-build/zeal_test-all.zip';
const WP_URL = 'https://api.github.com/repos/davehess/Zeal/releases/tags/wolfpack-beta';
const WP_ZIP_URL = 'https://github.com/davehess/Zeal/releases/download/wolfpack-beta/zeal_v1.4.8-wolfpack.12.zip';
const LIST_URL = 'https://api.github.com/repos/CoastalRedwood/Zeal/releases?per_page=30';
let calls = [], testRelease, wpRelease, zeal15List, zu;

beforeAll(() => {
  const gh = require(GH);
  gh.httpsGet = async (url) => {
    calls.push(url);
    if (url === TEST_URL) return testRelease;
    if (url === WP_URL) return wpRelease;
    if (url === LIST_URL) return zeal15List;
    if (url === WP_ZIP_URL) return makeZip({ 'Zeal.asi': 'ASI-WP', 'uifiles/zeal/x.tga': 'TGA' });
    if (url === OFFICIAL_URL) return { tag_name: 'v1.4.8', name: 'v1.4.8', assets: [{ name: 'zeal_v1.4.8_50dc9a4.zip', browser_download_url: 'https://example/official.zip' }] };
    if (url === ZIP_URL) return makeZip({ 'Zeal.asi': 'ASI-TEST', 'Zeal.pdb': 'PDB', 'uifiles/zeal/targetrings/WolfPack.tga': 'TGA', 'Zeal_README.md': '#' });
    throw new Error('unexpected url ' + url);
  };
  delete require.cache[ZU];
  zu = require(ZU);        // picks up the stubbed httpsGet
});
afterEach(() => { calls = []; });

const release = (over = {}) => ({
  tag_name: 'test-all-build', name: 'test-all (0a2e25d)', target_commitish: '0a2e25d05cf745192702a4cef877694e9b5aa083',
  assets: [{ name: 'zeal_test-all.zip', browser_download_url: ZIP_URL, id: 99, updated_at: '2026-10-01T12:30:00Z' }], ...over,
});

describe('where Zeal comes from', () => {
  it('official is CoastalRedwood\'s latest release, named by its tag', async () => {
    const r = await zu.checkLatest('official');
    expect(calls).toEqual([OFFICIAL_URL]);
    expect(r).toMatchObject({ source: 'official', tag: 'v1.4.8' });
  });

  it('no source, or an unknown one, means official', async () => {
    expect((await zu.checkLatest()).source).toBe('official');
    expect((await zu.checkLatest('nonsense')).source).toBe('official');
    expect(calls.every(u => u === OFFICIAL_URL)).toBe(true);
  });

  it('test is the fork\'s test-all build, named testall-<commit> from the release name', async () => {
    testRelease = release();
    const r = await zu.checkLatest('test');
    expect(calls).toEqual([TEST_URL]);
    expect(r).toMatchObject({ source: 'test', tag: 'testall-0a2e25d', assetUrl: ZIP_URL });
  });

  it('a new push is a new tag, so Mimic offers it', async () => {
    testRelease = release({ name: 'test-all (b7c91e2)' });
    expect((await zu.checkLatest('test')).tag).toBe('testall-b7c91e2');
  });

  it('without a hash in the name it falls back to the commit, then to the upload time', async () => {
    testRelease = release({ name: 'test-all' });
    expect((await zu.checkLatest('test')).tag).toBe('testall-0a2e25d');
    testRelease = release({ name: 'test-all', target_commitish: 'test-all' });
    expect((await zu.checkLatest('test')).tag).toBe('testall-2026-10-01T12:30:00Z');
  });

  // The guild lead, 2026-12-01: "include the latest release, if there's a later beta or alpha tagged release, then the latest
  // Test Zeal we're doing". 'pre' takes the newest beta / alpha published after the latest final release, else the final one.
  const z = (tag, at, extra = {}) => ({ tag_name: tag, name: tag, prerelease: /alpha|beta/.test(tag), published_at: at,
    assets: [{ name: 'zeal_' + tag + '.zip', browser_download_url: 'https://example/' + tag + '.zip' }], ...extra });
  it('pre takes the newest beta or alpha newer than the latest release, drafts never; with none newer it is the release', async () => {
    zeal15List = [z('v1.5.0-alpha2', '2026-11-30T00:00:00Z', { draft: true }), z('v1.5.0-alpha1', '2026-11-20T00:00:00Z'),
      z('v1.4.8', '2026-10-01T00:00:00Z'), z('v1.4.8-beta1', '2026-09-01T00:00:00Z')];
    const r = await zu.checkLatest('pre');
    expect(calls).toEqual([LIST_URL]);
    expect(r).toMatchObject({ source: 'pre', tag: 'v1.5.0-alpha1', assetUrl: 'https://example/v1.5.0-alpha1.zip' });
    zeal15List = [z('v1.5.0', '2026-12-01T00:00:00Z'), z('v1.5.0-alpha1', '2026-11-20T00:00:00Z')];   // the final caught up
    expect((await zu.checkLatest('pre')).tag).toBe('v1.5.0');
    zeal15List = [];
    await expect(zu.checkLatest('pre')).rejects.toThrow(/no Zeal release found/);
  });
  it('a Mimic still saved on the old "Zeal 1.5.0" choice reads as pre', () => {
    expect(zu._zealSource('zeal15')).toBe('pre');
  });
  it('pickPre: a tag saying beta, alpha or rc counts even when GitHub does not flag it; an older one does not', () => {
    const p = zu.pickPre([{ tag_name: 'v2.0.0-rc1', published_at: '2026-12-02T00:00:00Z' }, { tag_name: 'v1.9.0', published_at: '2026-12-01T00:00:00Z' }]);
    expect(p.stable.tag_name).toBe('v1.9.0');
    expect(p.pre.tag_name).toBe('v2.0.0-rc1');
    expect(zu.pickPre([{ tag_name: 'v1.9.0', published_at: '2026-12-01T00:00:00Z' }, { tag_name: 'v1.9.0-beta', published_at: '2026-11-01T00:00:00Z' }]).pre).toBeNull();
  });
  it('releaseSummary: what is in the build, from the notes\' first paragraph, commit hashes and the "what it is:" lead dropped', () => {
    const body = "Test build of the fork's test-all branch (commit b05143f2415888eda3213ade7498f3edc3bc8e47): the current Zeal release plus the\n"
      + 'tag shapes, tag persistence, tag corpses and tag pictures branches. Not an official Zeal release.\nInstall: copy Zeal.asi.\n\nMore.';
    expect(zu.releaseSummary(body)).toBe('The current Zeal release plus the tag shapes, tag persistence, tag corpses and tag pictures branches. Not an official Zeal release. Install: copy Zeal.asi.');
    expect(zu.releaseSummary('')).toBe('');
    expect(zu.releaseSummary(null)).toBe('');
    expect(zu.releaseSummary('x'.repeat(400)).length).toBeLessThanOrEqual(220);
  });
  it('sourcesInfo: each part fails on its own, and a failed read is null, never an error', async () => {
    testRelease = release({ body: 'Test build (commit 0a2e25d): tag corpses.' });
    zeal15List = [z('v1.5.0-alpha1', '2026-11-20T00:00:00Z'), z('v1.4.8', '2026-10-01T00:00:00Z')];
    expect(await zu.sourcesInfo()).toEqual({ stable: { tag: 'v1.4.8' }, pre: { tag: 'v1.5.0-alpha1' }, upstreamRead: true,
      test: { tag: 'testall-0a2e25d', summary: 'Tag corpses.' } });
    zeal15List = undefined;  // the list cannot be read
    testRelease = undefined;
    expect(await zu.sourcesInfo()).toEqual({ stable: null, pre: null, upstreamRead: false, test: null });
  });

  it('a test release with no zip yet says so', async () => {
    testRelease = release({ assets: [] });
    await expect(zu.checkLatest('test')).rejects.toThrow(/test build has no \.zip/);
  });
});

const wolfpack = (over = {}) => ({
  tag_name: 'wolfpack-beta', name: 'Wolf Pack Zeal beta (wolfpack-12-0a2e25d)', prerelease: true,
  assets: [{ name: 'zeal_v1.4.8-wolfpack.12.zip', browser_download_url: WP_ZIP_URL, id: 7, updated_at: '2026-10-27T01:00:00Z' }], ...over,
});

describe('the Wolf Pack build', () => {
  it('reads the wolfpack-beta release and is named from the release name, as /zeal version prints it', async () => {
    wpRelease = wolfpack();
    const r = await zu.checkLatest('wolfpack');
    expect(calls).toEqual([WP_URL]);
    expect(r).toMatchObject({ source: 'wolfpack', tag: 'wolfpack-12-0a2e25d', assetUrl: WP_ZIP_URL });
  });

  it('a new run is a new tag, so Mimic offers it', async () => {
    wpRelease = wolfpack({ name: 'Wolf Pack Zeal beta (wolfpack-13-b7c91e2)' });
    expect((await zu.checkLatest('wolfpack')).tag).toBe('wolfpack-13-b7c91e2');
  });

  it('without the parentheses it falls back to the upload time', async () => {
    wpRelease = wolfpack({ name: 'Wolf Pack Zeal beta' });
    expect((await zu.checkLatest('wolfpack')).tag).toBe('wolfpack-2026-10-27T01:00:00Z');
  });

  it('a release with no zip yet says so', async () => {
    wpRelease = wolfpack({ assets: [] });
    await expect(zu.checkLatest('wolfpack')).rejects.toThrow(/Wolf Pack Zeal build has no \.zip/);
  });

  it('leaves the test build\'s naming alone', () => {
    expect(zu._testBuildTag(release(), release().assets[0])).toBe('testall-0a2e25d');
    expect(zu._testBuildTag(wolfpack(), wolfpack().assets[0])).toMatch(/^testall-/);
  });

  it('installs Zeal.asi and reports the wolfpack tag', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-zeal-wp-'));
    try {
      wpRelease = wolfpack();
      const res = await zu.install(dir, { source: 'wolfpack' });
      expect(res.tag).toBe('wolfpack-12-0a2e25d');
      expect(fs.readFileSync(path.join(dir, 'Zeal.asi'), 'utf8')).toBe('ASI-WP');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('installing the test build', () => {
  let dir;
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

  it('puts Zeal.asi and uifiles in the EQ folder and reports the testall tag', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-zeal-'));
    testRelease = release();
    const res = await zu.install(dir, { source: 'test' });
    expect(res.tag).toBe('testall-0a2e25d');
    expect(fs.readFileSync(path.join(dir, 'Zeal.asi'), 'utf8')).toBe('ASI-TEST');
    expect(fs.existsSync(path.join(dir, 'uifiles', 'zeal', 'targetrings', 'WolfPack.tga'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'Zeal.pdb'))).toBe(false);          // not Zeal.asi, not uifiles
  });
});

describe('the wiring', () => {
  const main = stripJs(readSource(path.join(ROOT, 'apps', 'mimic', 'main.js')));
  const pre = stripJs(readSource(path.join(ROOT, 'apps', 'mimic', 'preload.js')));
  const settings = readSource(path.join(ROOT, 'apps', 'mimic', 'settings.html'));

  it('main.js: the source is saved by its own IPC and used by check, install and the background check', () => {
    const setSrc = sliceBlock(main, "ipcMain.handle('zeal-set-source'", '\n});');
    expect(setSrc).toMatch(/cfg\.zealSource = zealUpdater\._zealSource\(source, cfg\.zealWatch\)/);
    expect(setSrc).toMatch(/saveConfig\(cfg\)/);
    expect(sliceBlock(main, "ipcMain.handle('zeal-check-update'", '\n});')).toMatch(/checkLatest\(cfg\.zealSource, cfg\.zealWatch\)/);
    expect(sliceBlock(main, "ipcMain.handle('zeal-install-update'", '\n});')).toMatch(/install\(eqDir, \{ source: cfg\.zealSource, watch: cfg\.zealWatch \}\)/);
    expect(sliceBlock(main, 'async function checkZealUpdate(', '\n}')).toMatch(/checkLatest\(cfg\.zealSource, cfg\.zealWatch\)/);
    expect(sliceBlock(main, "ipcMain.handle('zeal-status'", '\n});')).toMatch(/source: zealUpdater\._zealSource\(cfg\.zealSource, cfg\.zealWatch\)/);
  });

  it('preload exposes the switch', () => {
    expect(pre).toMatch(/zealSetSource:\s*\(s\)\s*=>\s*ipcRenderer\.invoke\('zeal-set-source', s\)/);
  });

  it('main.js: the Wolf Pack source gets its own notification wording', () => {
    const bg = sliceBlock(main, 'async function checkZealUpdate(', '\n}');
    expect(bg).toMatch(/latest\.source === 'wolfpack'/);
    expect(bg).toMatch(/New Wolf Pack Zeal build/);
  });

  it('Settings: Stable, Beta, Our test build in that order, saved at once and re-checked', () => {
    const ids = [...settings.matchAll(/<input type="radio" name="zealSource" value="([a-z0-9]+)"/g)].map(m => m[1]);
    expect(ids).toEqual(['official', 'pre', 'test']);
    // The Wolf Pack build is no longer offered; a Mimic still set to it is told so.
    const render = stripJs(sliceBlock(settings, 'async function _renderZealStatus(){', '\n  }\n'));
    expect(render).toMatch(/pre: 'zealSrcPre'/);
    expect(render).toMatch(/_renderZealSources\(s && s\.source\);/);
    expect(render).toMatch(/s\.source === 'wolfpack' \? '' : 'none'/);
    const js = stripJs(sliceBlock(settings, "// Delegated, so the watch-list radios", 'checkBtn.addEventListener('));
    expect(js).toMatch(/window\.mimic\.zealSetSource\(r\.value\)/);
    expect(js).toMatch(/checkBtn\.click\(\)/);
  });
});
