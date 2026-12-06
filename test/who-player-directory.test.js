// /who overlay x public player directory (raidmimic.com). SOURCE-SLICE tier: the real fetchPlayerDirectory and the
// real /who row enrichment are cut out of the agent and run against stubs; who.html's badge is checked as text with
// comments stripped (a comment can name the handshake without it being there).

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, AGENT_INDEX, ROOT, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const agent = readSource(AGENT_INDEX);

// ── fetchPlayerDirectory, with a stub https ──────────────────────────────────────────────────────────────────
const dirBlock = sliceBlock(agent, '// ── player directory (raidmimic.com)', '// ── end player directory ──');

function makeHarness(respond) {
  const calls = [];
  const https = {
    request(opts, cb) {
      const handlers = {};
      const call = { opts, path: opts.path };
      calls.push(call);
      const req = {
        on(ev, fn) { handlers[ev] = fn; return req; },
        destroy() {},
        end() {
          const r = respond(call);
          if (r === 'error') return setImmediate(() => handlers.error && handlers.error(new Error('boom')));
          const res = {
            statusCode: r.status,
            on(ev, fn) { res['_' + ev] = fn; return res; },
          };
          cb(res);
          setImmediate(() => { res._data && res._data(Buffer.from(r.body)); res._end && res._end(); });
        },
      };
      return req;
    },
  };
  const prelude = 'const https = H.https, http = H.https, AGENT_VERSION = "0.0.0"; ';
  const mod = new Function('H', 'process', prelude + dirBlock + '\nreturn { fetchPlayerDirectory, _playerDirCache, _playerDirInflight };');
  const api = mod({ https }, { env: {} });
  return { calls, ...api };
}
const settle = () => new Promise(r => setTimeout(r, 20));
const listedBody = (...ps) => JSON.stringify({ players: ps });

describe('fetchPlayerDirectory', () => {
  it('makes no call for an empty list', async () => {
    const h = makeHarness(() => ({ status: 200, body: listedBody() }));
    h.fetchPlayerDirectory([]);
    h.fetchPlayerDirectory(undefined);
    await settle();
    expect(h.calls.length).toBe(0);
  });

  it('asks raidmimic.com with no auth header, and caches listed names AND absences', async () => {
    const h = makeHarness(() => ({ status: 200, body: listedBody({ name: 'Aldenmar', server: 'quarm', class: 'Cleric', race: 'Human', group: { id: 'g1', main: 'Brackwyn', members: [] } }) }));
    h.fetchPlayerDirectory(['Aldenmar', 'Corvale']);
    await settle();
    expect(h.calls.length).toBe(1);
    expect(h.calls[0].opts.hostname).toBe('raidmimic.com');
    expect(h.calls[0].opts.headers.Authorization).toBeUndefined();
    expect(decodeURIComponent(h.calls[0].path)).toContain('names=Aldenmar,Corvale');
    expect(h.calls[0].path.startsWith('/api/players?')).toBe(true);
    expect(h._playerDirCache.get('aldenmar').data).toEqual({ name: 'Aldenmar', class: 'Cleric', race: 'Human', main: 'Brackwyn' });
    expect(h._playerDirCache.get('corvale').data).toBeNull();     // absent = cached miss
    h.fetchPlayerDirectory(['aldenmar', 'CORVALE']);
    await settle();
    expect(h.calls.length).toBe(1);                                 // inside the 5-minute window: no second call
  });

  it('batches at 80 names per request', async () => {
    const h = makeHarness(() => ({ status: 200, body: listedBody() }));
    const names = Array.from({ length: 170 }, (_, i) => 'Name' + i);
    h.fetchPlayerDirectory(names);
    await settle();
    expect(h.calls.length).toBe(3);
    const sizes = h.calls.map(c => decodeURIComponent(c.path).split('names=')[1].split(',').length);
    expect(sizes).toEqual([80, 80, 10]);
  });

  it('gives no data on a 404, a network error or garbage, and does not cache the failure', async () => {
    for (const r of [{ status: 404, body: 'nope' }, 'error', { status: 200, body: '<html>' }]) {
      const h = makeHarness(() => r);
      expect(() => h.fetchPlayerDirectory(['Aldenmar'])).not.toThrow();
      await settle();
      expect(h._playerDirCache.has('aldenmar')).toBe(false);
      expect(h._playerDirInflight.size).toBe(0);
    }
  });

  it('survives a player row missing fields', async () => {
    const h = makeHarness(() => ({ status: 200, body: listedBody({ name: 'Zarrin' }, null, { server: 'x' }) }));
    h.fetchPlayerDirectory(['Zarrin']);
    await settle();
    expect(h._playerDirCache.get('zarrin').data).toEqual({ name: 'Zarrin', class: null, race: null, main: null });
  });
});

// ── the /who row enrichment ──────────────────────────────────────────────────────────────────────────────────
const enrichBlock = sliceBlock(agent, '  const enrich = (entry, v, k) => {', 'dirNeeded.push(v.name);\n  };');
function runEnrich({ who, dir, dirFresh = true }) {
  const now = 1_000_000;
  const _whoLookupCache = new Map(), _playerDirCache = new Map();
  if (who) _whoLookupCache.set('rethlan', { at: now, data: who });
  if (dir !== undefined) _playerDirCache.set('rethlan', { at: dirFresh ? now : 0, data: dir });
  const lookupNeeded = [], dirNeeded = [];
  const f = new Function('now', '_whoLookupCache', '_playerDirCache', 'WHO_LOOKUP_TTL_MS', 'PLAYER_DIR_TTL_MS', '_zealLevelFor', 'lookupNeeded', 'dirNeeded',
    enrichBlock + '\nreturn enrich;');
  const enrich = f(now, _whoLookupCache, _playerDirCache, 300000, 300000, () => null, lookupNeeded, dirNeeded);
  const entry = { name: 'Rethlan' };
  enrich(entry, { name: 'Rethlan', anonymous: false }, 'rethlan');
  return { entry, dirNeeded };
}

describe('/who enrichment with the directory', () => {
  it('sets dir only for a listed name', () => {
    const r = runEnrich({ dir: { name: 'Rethlan', class: 'Wizard', race: 'Gnome', main: 'Nyssara' } });
    expect(r.entry.dir).toEqual({ class: 'Wizard', race: 'Gnome', main: 'Nyssara' });
  });
  it('leaves dir off an unlisted name (cached absence) and queues nothing', () => {
    const r = runEnrich({ dir: null });
    expect(r.entry.dir).toBeUndefined();
    expect(r.dirNeeded).toEqual([]);
  });
  it('queues a lookup when the cache is cold or stale', () => {
    expect(runEnrich({}).dirNeeded).toEqual(['Rethlan']);
    expect(runEnrich({ dir: { class: 'x' }, dirFresh: false }).dirNeeded).toEqual(['Rethlan']);
  });
  it("never mixes the guild's who-lookup main with the directory's", () => {
    const a = runEnrich({ who: { main: 'GuildMain' }, dir: { name: 'Rethlan', class: null, race: null, main: null } });
    expect(a.entry.main).toBe('GuildMain');
    expect(a.entry.dir.main).toBeNull();                              // who-lookup's main is not copied into dir
    const b = runEnrich({ dir: { name: 'Rethlan', class: null, race: null, main: 'DirMain' } });
    expect(b.entry.main).toBeUndefined();                             // dir's main is not copied into the guild field
    expect(b.entry.dir.main).toBe('DirMain');
  });
});

// ── who.html badge ───────────────────────────────────────────────────────────────────────────────────────────
describe('who.html directory badge', () => {
  const html = stripJs(fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'who.html'), 'utf8'));
  it('is a button carrying the hover-interact handshake and the directory title', () => {
    expect(html).toMatch(/<button type="button" class="dirbadge" data-wp-interact[^>]*title="In the Raid Mimic player directory">📇<\/button>/);
  });
  it('is in the locked-overlay hover zone and opens the player page through openExternal', () => {
    expect(html).toMatch(/closest\('\.copybtn, \.clspick, \.gone-toggle, \.dirbadge'\)/);
    expect(html).toMatch(/window\.mimic\.openExternal\('https:\/\/raidmimic\.com\/players\/' \+ encodeURIComponent\(dn\)\)/);
  });
  it('shows class/race only when the guild data has none, and (main: X) from dir.main', () => {
    expect(html).toMatch(/if \(!klass && d\.class\) bits\.push\(d\.class\)/);
    expect(html).toMatch(/if \(!p\.race && d\.race\) bits\.push\(d\.race\)/);
    expect(html).toMatch(/\(main: ' \+ esc\(d\.main\)/);
  });
});

describe('the /who class picker', () => {
  it('lists the fifteen classes in alphabetical order', () => {
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'apps', 'mimic', 'who.html'), 'utf8');
    const m = src.match(/var WHO_CLASSES = (\[[^\]]*\]);/);
    const list = JSON.parse(m[1].replace(/'/g, '"'));
    expect(list).toHaveLength(15);
    expect(list).toEqual([...list].sort((a, b) => a.localeCompare(b)));
  });
});
