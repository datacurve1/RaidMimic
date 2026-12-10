// The watch list's "Pinned to a tag" picker: Mimic lists one owner/repo's installable releases, newest first
// (the guild lead, 2026-12-10: "pull the releases in by author/zeal").
import { describe, it, expect, beforeAll } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);

let zu;
let lastUrl = null;
beforeAll(() => {
  const ghPath = require.resolve('../apps/mimic/ghDownload.js');
  const gh = require(ghPath);
  gh.httpsGet = async (url) => {
    lastUrl = url;
    return [
      { tag_name: 'test-weave-build', name: 'test-weave (ead721f)', prerelease: true, published_at: '2026-12-10T18:00:00Z', assets: [{ name: 'zeal_test-weave.zip' }, { name: 'zeal-pipe-melee.ps1' }] },
      { tag_name: 'old-build', name: 'old', published_at: '2026-11-01T00:00:00Z', assets: [{ name: 'zeal_old.zip' }] },
      { tag_name: 'draft-build', name: 'draft', draft: true, published_at: '2026-12-11T00:00:00Z', assets: [{ name: 'zeal.zip' }] },
      { tag_name: 'no-zip', name: 'source only', published_at: '2026-12-09T00:00:00Z', assets: [{ name: 'notes.txt' }] },
      { tag_name: 'test-wolfpack-next-build', name: 'test-wolfpack-next (7e2a8b2)', prerelease: true, published_at: '2026-12-10T20:00:00Z', assets: [{ name: 'zeal_test-wolfpack-next.zip' }] },
    ];
  };
  delete require.cache[require.resolve('../apps/mimic/zealUpdater.js')];
  zu = require(path.join(path.dirname(ghPath), 'zealUpdater.js'));
});

describe('zealUpdater.listReleases', () => {
  it('returns installable releases newest first, skipping drafts and releases without a zip', async () => {
    const list = await zu.listReleases('davehess/Zeal');
    expect(lastUrl).toBe('https://api.github.com/repos/davehess/Zeal/releases?per_page=30');
    expect(list.map(r => r.tag)).toEqual(['test-wolfpack-next-build', 'test-weave-build', 'old-build']);
    expect(list[0]).toMatchObject({ name: 'test-wolfpack-next (7e2a8b2)', prerelease: true });
  });
  it('refuses anything that is not owner/repo before touching the network', async () => {
    lastUrl = null;
    await expect(zu.listReleases('not a repo')).rejects.toThrow(/owner\/repo/);
    await expect(zu.listReleases('a/b/../../x')).rejects.toThrow(/owner\/repo/);
    await expect(zu.listReleases('../..')).rejects.toThrow(/owner\/repo/);
    await expect(zu.listReleases('owner/..')).rejects.toThrow(/owner\/repo/);
    expect(lastUrl).toBeNull();
  });
});
