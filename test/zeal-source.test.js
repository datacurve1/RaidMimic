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

// The guild builds come from the guild's configuration, never from the updater: a made-up org here, and the list handed in.
const GUILD = [
  { id: 'test', label: 'Our test build', repo: 'guildorg/Zeal', tag: 'test-all-build', prefix: 'testall', note: 'May be unstable' },
  { id: 'wolfpack', label: 'Our tested build', repo: 'guildorg/Zeal', tag: 'wolfpack-beta', hidden: true },
];
const TEST_URL = 'https://api.github.com/repos/guildorg/Zeal/releases/tags/test-all-build';
const OFFICIAL_URL = 'https://api.github.com/repos/CoastalRedwood/Zeal/releases/latest';
const ZIP_URL = 'https://github.com/guildorg/Zeal/releases/download/test-all-build/zeal_test-all.zip';
const WP_URL = 'https://api.github.com/repos/guildorg/Zeal/releases/tags/wolfpack-beta';
const WP_ZIP_URL = 'https://github.com/guildorg/Zeal/releases/download/wolfpack-beta/zeal_v1.4.8-wolfpack.12.zip';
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

  it('g:test is the guild\'s test-all build, named testall-<commit> from the release name', async () => {
    testRelease = release();
    const r = await zu.checkLatest('g:test', [], GUILD);
    expect(calls).toEqual([TEST_URL]);
    expect(r).toMatchObject({ source: 'g:test', tag: 'testall-0a2e25d', assetUrl: ZIP_URL });
  });

  it('the old saved name "test" still reads the guild\'s test build', async () => {
    testRelease = release();
    expect(await zu.checkLatest('test', [], GUILD)).toMatchObject({ source: 'g:test', tag: 'testall-0a2e25d' });
  });

  it('a new push is a new tag, so Mimic offers it', async () => {
    testRelease = release({ name: 'test-all (b7c91e2)' });
    expect((await zu.checkLatest('g:test', [], GUILD)).tag).toBe('testall-b7c91e2');
  });

  it('without a hash in the name it falls back to the commit, then to the upload time', async () => {
    testRelease = release({ name: 'test-all' });
    expect((await zu.checkLatest('g:test', [], GUILD)).tag).toBe('testall-0a2e25d');
    testRelease = release({ name: 'test-all', target_commitish: 'test-all' });
    expect((await zu.checkLatest('g:test', [], GUILD)).tag).toBe('testall-2026-10-01T12:30:00Z');
  });

  it('a guild source the list does not hold is an error, never official (and reads nothing)', async () => {
    await expect(zu.checkLatest('g:test', [], [])).rejects.toThrow(/your guild does not offer that Zeal build/);
    await expect(zu.checkLatest('g:test')).rejects.toThrow(/your guild does not offer that Zeal build/);
    await expect(zu.checkLatest('test', [], [{ id: 'other', label: 'x', repo: 'guildorg/Zeal', tag: 't' }])).rejects.toThrow(/does not offer/);
    expect(calls).toEqual([]);
  });

  it('a hidden guild build still resolves for a Mimic already set to it', async () => {
    wpRelease = wolfpack();
    expect((await zu.checkLatest('g:wolfpack', [], GUILD)).source).toBe('g:wolfpack');
  });

  it('the build label prefix and the release read come from the guild entry', async () => {
    const g = [{ id: 'nightly', label: 'Nightly', repo: 'other/Zeal', tag: 'rolling.build', prefix: 'NightlyX' }];
    const u = 'https://api.github.com/repos/other/Zeal/releases/tags/rolling.build';
    const gh = require(GH), orig = gh.httpsGet;
    gh.httpsGet = async (url) => { calls.push(url); return release({ name: 'x (b7c91e2)' }); };
    delete require.cache[ZU];
    const z2 = require(ZU);
    try {
      expect((await z2.checkLatest('g:nightly', [], g)).tag).toBe('nightlyx-b7c91e2');
      expect(calls).toEqual([u]);
    } finally { gh.httpsGet = orig; delete require.cache[ZU]; zu = require(ZU); }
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
  it('sourcesInfo: each part fails on its own; only offered (not hidden) guild builds are read; a failed read is left out', async () => {
    testRelease = release({ body: 'Test build (commit 0a2e25d): tag corpses.' });
    zeal15List = [z('v1.5.0-alpha1', '2026-11-20T00:00:00Z'), z('v1.4.8', '2026-10-01T00:00:00Z')];
    expect(await zu.sourcesInfo(GUILD)).toEqual({ stable: { tag: 'v1.4.8' }, pre: { tag: 'v1.5.0-alpha1' }, upstreamRead: true,
      guild: [{ id: 'test', tag: 'testall-0a2e25d', summary: 'Tag corpses.' }] });
    expect(calls).not.toContain(WP_URL);                                  // wolfpack is hidden here: never fetched
    zeal15List = undefined;  // the list cannot be read
    testRelease = undefined;
    expect(await zu.sourcesInfo(GUILD)).toEqual({ stable: null, pre: null, upstreamRead: false, guild: [] });
    expect(await zu.sourcesInfo()).toEqual({ stable: null, pre: null, upstreamRead: false, guild: [] });
  });

  it('a guild release with no zip yet says so, by its label', async () => {
    testRelease = release({ assets: [] });
    await expect(zu.checkLatest('g:test', [], GUILD)).rejects.toThrow(/Our test build has no \.zip yet/);
  });
});

const wolfpack = (over = {}) => ({
  tag_name: 'wolfpack-beta', name: 'Wolf Pack Zeal beta (wolfpack-12-0a2e25d)', prerelease: true,
  assets: [{ name: 'zeal_v1.4.8-wolfpack.12.zip', browser_download_url: WP_ZIP_URL, id: 7, updated_at: '2026-10-27T01:00:00Z' }], ...over,
});

describe('a second guild build (the old Wolf Pack one)', () => {
  it('reads its release and is named from the release name, as /zeal version prints it', async () => {
    wpRelease = wolfpack();
    const r = await zu.checkLatest('wolfpack', [], GUILD);
    expect(calls).toEqual([WP_URL]);
    expect(r).toMatchObject({ source: 'g:wolfpack', tag: 'wolfpack-12-0a2e25d', assetUrl: WP_ZIP_URL });
  });

  it('a new run is a new tag, so Mimic offers it', async () => {
    wpRelease = wolfpack({ name: 'Wolf Pack Zeal beta (wolfpack-13-b7c91e2)' });
    expect((await zu.checkLatest('g:wolfpack', [], GUILD)).tag).toBe('wolfpack-13-b7c91e2');
  });

  it('without the parentheses it falls back to the upload time', async () => {
    wpRelease = wolfpack({ name: 'Wolf Pack Zeal beta' });
    expect((await zu.checkLatest('g:wolfpack', [], GUILD)).tag).toBe('wolfpack-2026-10-27T01:00:00Z');
  });

  it('the exported per-build naming helpers keep their old results', () => {
    expect(zu._testBuildTag(release(), release().assets[0])).toBe('testall-0a2e25d');
    expect(zu._wolfpackBuildTag(wolfpack(), wolfpack().assets[0])).toBe('wolfpack-12-0a2e25d');
    expect(zu._wolfpackBuildTag(wolfpack({ name: 'Wolf Pack Zeal beta' }), wolfpack().assets[0])).toBe('wolfpack-2026-10-27T01:00:00Z');
  });

  it('installs Zeal.asi and reports the wolfpack tag', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-zeal-wp-'));
    try {
      wpRelease = wolfpack();
      const res = await zu.install(dir, { source: 'wolfpack', guild: GUILD });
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
    const res = await zu.install(dir, { source: 'g:test', guild: GUILD });
    expect(res.tag).toBe('testall-0a2e25d');
    expect(fs.readFileSync(path.join(dir, 'Zeal.asi'), 'utf8')).toBe('ASI-TEST');
    expect(fs.existsSync(path.join(dir, 'uifiles', 'zeal', 'targetrings', 'WolfPack.tga'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'Zeal.pdb'))).toBe(false);          // not Zeal.asi, not uifiles
  });
});

describe('cleanGuildBuilds', () => {
  const good = { id: 'test', label: ' Our test build ', repo: 'guildorg/Zeal', tag: 'test-all-build', prefix: 'testall', note: ' note ', hidden: true };
  it('keeps a good entry, trimmed, with defaults filled', () => {
    expect(zu.cleanGuildBuilds([good])).toEqual([{ id: 'test', label: 'Our test build', repo: 'guildorg/Zeal', tag: 'test-all-build', prefix: 'testall', note: 'note', hidden: true }]);
    const d = zu.cleanGuildBuilds([{ id: 'My_Build-2', repo: 'a/b', tag: 't1' }])[0];
    expect(d).toMatchObject({ label: 'a/b', prefix: 'mybuild2', note: '', hidden: false });
  });
  it('drops a bad id, repo or tag, a duplicate id, and non-objects', () => {
    const bad = [null, 'x', { id: 'a b', repo: 'a/b', tag: 't' }, { id: '', repo: 'a/b', tag: 't' }, { id: 'x'.repeat(25), repo: 'a/b', tag: 't' },
      { id: 'r1', repo: 'not a repo', tag: 't' }, { id: 'r2', repo: 'a/b', tag: '' }, { id: 'r3', repo: 'a/b', tag: 'bad tag!' }];
    expect(zu.cleanGuildBuilds(bad)).toEqual([]);
    expect(zu.cleanGuildBuilds([good, { ...good, label: 'dup' }]).length).toBe(1);
    expect(zu.cleanGuildBuilds('nope')).toEqual([]);
    expect(zu.cleanGuildBuilds()).toEqual([]);
  });
  it('caps the label, the note and the list', () => {
    const one = zu.cleanGuildBuilds([{ ...good, label: 'L'.repeat(300), note: 'N'.repeat(500) }])[0];
    expect(one.label.length).toBe(120);
    expect(one.note.length).toBe(220);
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + i, repo: 'a/b', tag: 't' }));
    expect(zu.cleanGuildBuilds(many).length).toBe(8);
  });
  it('hidden is only ever a real true', () => {
    expect(zu.cleanGuildBuilds([{ ...good, hidden: 'yes' }])[0].hidden).toBe(false);
  });
});

describe('_zealSource and guild names', () => {
  it('keeps g:<id> and the legacy names as guild sources even with an empty or missing list', () => {
    expect(zu._zealSource('g:test', [], [])).toBe('g:test');
    expect(zu._zealSource('g:test')).toBe('g:test');
    expect(zu._zealSource('g:anything-else', [], GUILD)).toBe('g:anything-else');
    expect(zu._zealSource('test')).toBe('g:test');
    expect(zu._zealSource('wolfpack', [], [])).toBe('g:wolfpack');
  });
  it('still reads official, pre, zeal15 and nonsense as before', () => {
    expect(zu._zealSource('official')).toBe('official');
    expect(zu._zealSource('pre')).toBe('pre');
    expect(zu._zealSource('zeal15')).toBe('pre');
    expect(zu._zealSource('g:bad id')).toBe('official');
    expect(zu._zealSource('nonsense', [], GUILD)).toBe('official');
  });
  it('no guild entry is built into the updater', () => {
    expect(Object.keys(zu.ZEAL_SOURCES).sort()).toEqual(['official', 'pre']);
  });
});

describe('_buildTag', () => {
  const zip = { updated_at: '2026-10-01T12:30:00Z', id: 5 };
  it('a bare commit hash in the last parentheses is <prefix>-<7 hex>, lowercased', () => {
    expect(zu._buildTag({ name: 'test-all (0A2E25D05CF7)' }, zip, 'testall')).toBe('testall-0a2e25d');
    expect(zu._buildTag({ name: 'Build (old note) (b7c91e2)' }, zip, 'g')).toBe('g-b7c91e2');
  });
  it('a dashed label in the last parentheses is taken as it stands, lowercased', () => {
    expect(zu._buildTag({ name: 'Wolf Pack Zeal beta (Wolfpack-12-0a2e25d)' }, zip, 'zz')).toBe('wolfpack-12-0a2e25d');
  });
  it('without a usable label it uses the commitish, then the asset time, then the id, then the publish time', () => {
    expect(zu._buildTag({ name: 'x', target_commitish: '0a2e25d05cf7' }, zip, 'p')).toBe('p-0a2e25d');
    expect(zu._buildTag({ name: 'x (hello world)', target_commitish: 'main' }, zip, 'p')).toBe('p-2026-10-01T12:30:00Z');
    expect(zu._buildTag({ name: 'x' }, { id: 5 }, 'p')).toBe('p-5');
    expect(zu._buildTag({ name: 'x', published_at: 'T' }, null, 'p')).toBe('p-T');
    expect(zu._buildTag(null, null, 'p')).toBe('p-unknown');
  });
});

describe('the wiring', () => {
  const main = stripJs(readSource(path.join(ROOT, 'apps', 'mimic', 'main.js')));
  const pre = stripJs(readSource(path.join(ROOT, 'apps', 'mimic', 'preload.js')));
  const settings = readSource(path.join(ROOT, 'apps', 'mimic', 'settings.html'));

  it('main.js: the source is saved by its own IPC and used by check, install and the background check', () => {
    const setSrc = sliceBlock(main, "ipcMain.handle('zeal-set-source'", '\n});');
    expect(setSrc).toMatch(/cfg\.zealSource = zealUpdater\._zealSource\(source, cfg\.zealWatch, cfg\.zealGuildBuilds\)/);
    expect(setSrc).toMatch(/saveConfig\(cfg\)/);
    expect(sliceBlock(main, "ipcMain.handle('zeal-check-update'", '\n});')).toMatch(/checkLatest\(cfg\.zealSource, cfg\.zealWatch, cfg\.zealGuildBuilds\)/);
    expect(sliceBlock(main, "ipcMain.handle('zeal-install-update'", '\n});')).toMatch(/install\(eqDir, \{ source: cfg\.zealSource, watch: cfg\.zealWatch, guild: cfg\.zealGuildBuilds, testInstalls: cfg\.testInstalls \}\)/);
    expect(sliceBlock(main, 'async function checkZealUpdate(', '\n}')).toMatch(/checkLatest\(cfg\.zealSource, cfg\.zealWatch, cfg\.zealGuildBuilds\)/);
    expect(sliceBlock(main, "ipcMain.handle('zeal-status'", '\n});')).toMatch(/source: zealUpdater\._zealSource\(cfg\.zealSource, cfg\.zealWatch, cfg\.zealGuildBuilds\)/);
  });

  it('main.js: the guild list is remembered from /api/state and handed to the sources-info read', () => {
    expect(main).toMatch(/_rememberGuildZealBuilds\(s\)/);
    const rem = sliceBlock(main, 'function _rememberGuildZealBuilds(', '\n}');
    expect(rem).toMatch(/Array\.isArray\(s\.guildZealBuilds\)/);
    expect(rem).toMatch(/cfg\.zealGuildBuilds = next/);
    expect(sliceBlock(main, "ipcMain.handle('zeal-sources-info'", '\n});')).toMatch(/sourcesInfo\(list\)/);
  });

  it('preload exposes the switch', () => {
    expect(pre).toMatch(/zealSetSource:\s*\(s\)\s*=>\s*ipcRenderer\.invoke\('zeal-set-source', s\)/);
  });

  it('main.js: a guild build gets its own notification wording, no build named in the source', () => {
    const bg = sliceBlock(main, 'async function checkZealUpdate(', '\n}');
    expect(bg).toMatch(/startsWith\('g:'\)/);
    expect(bg).toMatch(/New guild Zeal build/);
  });

  it('no guild fork is named in the updater or in Settings', () => {
    const zsrc = fs.readFileSync(ZU, 'utf8');
    expect(zsrc).not.toMatch(/davehess/i);
    expect(settings).not.toMatch(/davehess/i);
  });

  it('Settings: Stable and Beta are fixed, guild builds are drawn from the configuration, saved at once and re-checked', () => {
    const ids = [...settings.matchAll(/<input type="radio" name="zealSource" value="([a-z0-9]+)"/g)].map(m => m[1]);
    expect(ids).toEqual(['official', 'pre']);                    // no hardcoded guild row
    const render = stripJs(sliceBlock(settings, 'async function _renderZealStatus(){', '\n  }\n'));
    expect(render).toMatch(/pre: 'zealSrcPre'/);
    expect(render).toMatch(/_renderZealSources\(s && s\.source\);/);
    const draw = stripJs(sliceBlock(settings, 'async function _renderZealSources(active){', '\n  }\n'));
    expect(draw).toMatch(/value="g:' \+ _esc\(g\.id\)/);          // one radio per offered build, escaped
    expect(draw).toMatch(/_esc\(g\.label\)/);
    expect(render).toMatch(/s\.guildPrefixes/);
    const js = stripJs(sliceBlock(settings, "// Delegated, so the watch-list radios", 'checkBtn.addEventListener('));
    expect(js).toMatch(/window\.mimic\.zealSetSource\(r\.value\)/);
    expect(js).toMatch(/checkBtn\.click\(\)/);
  });
});
