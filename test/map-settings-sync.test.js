// test/map-settings-sync.test.js — Map settings follow the account (or, with "This character only", one character).
//
// Two halves. map.html runs for real against a stub page (same harness shape as map-per-character-view.test.js): the merge
// order defaults <- account <- character, the toggle routing saves, and fail-open when the agent/bot answers 404 or throws.
// The agent's /api/settings relay is sliced out of the real source and run with the bot request stubbed: cache, debounce,
// fail-open, validation.
// Run: npx vitest run test/map-settings-sync.test.js
import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, ROOT, AGENT_INDEX } from './_source-slice.js';

const MAP_HTML = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
const tick = () => new Promise(r => setImmediate(() => setImmediate(r)));

async function boot(store = {}, settingsReply = () => ({ ok: false, status: 404, json: () => Promise.resolve({}) })) {
  const script = MAP_HTML.slice(MAP_HTML.indexOf('<script>') + 8, MAP_HTML.lastIndexOf('</script>'));
  const all = {}, calls = [];
  const mkEl = (tag) => {
    const e = { tag, children: [], style: {}, dataset: {}, attrs: {}, listeners: {}, hidden: false, _tc: '', title: '',
      clientWidth: 600, clientHeight: 400, offsetWidth: 50, offsetHeight: 20,
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, on) { if (on === undefined ? !this._s.has(c) : on) this._s.add(c); else this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      appendChild(ch) { this.children.push(ch); return ch; }, addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k] ?? null; },
      getBoundingClientRect() { return { left: 0, top: 0, right: 600, bottom: 400, width: 600, height: 400 }; }, closest() { return null; },
      getContext() { return new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 5 }) : () => {}), set: () => true }); },
    };
    Object.defineProperty(e, 'className', { get() { return this._cn || ''; }, set(v) { this._cn = v; } });
    Object.defineProperty(e, 'textContent', { get() { return this.children.length ? this.children.map(c => c.textContent).join('') : this._tc; }, set(v) { this._tc = v; if (v === '') this.children.length = 0; } });
    Object.defineProperty(e, 'innerHTML', { get() { return this._ih || ''; }, set(v) { this._ih = v; if (v === '') this.children.length = 0; } });
    return e;
  };
  const doc = {
    getElementById(id) { return all[id] || (all[id] = mkEl('#' + id)); },
    createElement: mkEl, createTextNode: (t) => ({ textContent: t, nodeType: 3 }),
    addEventListener() {}, hidden: false, body: mkEl('body'), documentElement: { style: { setProperty() {} } },
  };
  const payload = {
    zone: 'thedeep', long_name: 'The Deep', version: 'thedeep@v', status: 'ok', now: Date.now(), local_only: false,
    points: [], map: { bands: [0], segs: [[0, 0, 100, 0, 0]], bounds: { minX: 0, maxX: 100, minY: 0, maxY: 200 } },
    self: { x: 90, y: 190, z: 0, heading: 64, name: 'Aldenmar' }, group: [], raid: [], target: null, seen: [], unassigned: [], timers: [],
  };
  const fetchImpl = (u, opts) => {
    if (/api\/settings/.test(u)) {
      calls.push({ url: u, method: (opts && opts.method) || 'GET', body: opts && opts.body ? JSON.parse(opts.body) : null });
      if (opts && opts.method) return Promise.resolve({ ok: true, status: 202, json: () => Promise.resolve({ ok: true }) });
      const r = settingsReply(u);
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(/map-state/.test(u) ? payload : { ok: true }) });
  };
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const win = { addEventListener() {}, devicePixelRatio: 1, mimic: { onMapPos: () => {} } };
  // eslint-disable-next-line no-new-func
  const S = new Function('window', 'document', 'location', 'fetch', 'localStorage', 'ResizeObserver', 'setInterval', 'clearInterval',
    script + '\nreturn { S, applyPayload, layerCfg };')(win, doc, { search: '' }, fetchImpl, ls, undefined, () => 1, () => {});
  await tick();
  const who = async (name) => { S.applyPayload(Object.assign({}, payload, { self: Object.assign({}, payload.self, { name }) })); await tick(); };
  const fire = (id, type) => (all[id].listeners[type] || []).forEach(f => f({}));
  return { S: S.S, layerCfg: S.layerCfg, store, who, fire, all, calls, puts: () => calls.filter(c => c.method !== 'GET') };
}
const reply = (j) => () => ({ ok: true, status: 200, json: () => Promise.resolve(j) });

describe('Map settings sync: merge order', () => {
  it('defaults <- account <- character, each value checked', async () => {
    const m = await boot();
    const keys = Object.keys(m.layerCfg(null, null).show), k1 = keys[0], k2 = keys[1];
    const c = m.layerCfg({ text: 1.2, bgA: 0.5, show: { [k1]: false } }, { text: 1.4, show: { [k2]: false }, bgA: 9 });
    expect(c.text).toBe(1.4);                  // the character beats the account
    expect(c.show[k1]).toBe(false);          // the account's value survives where the character is silent
    expect(c.show[k2]).toBe(false);          // nested objects layer key by key
    expect(c.bgA).toBe(null);                  // a bad value (9) is dropped, never trusted
    expect(m.layerCfg(null, null)).toEqual(m.layerCfg({}, {}));   // nothing stored = the defaults
  });

  it('an account answer replaces the local copy once it arrives; a character answer beats the account', async () => {
    let open; const gate = new Promise(r => { open = r; });
    const m = await boot({ 'wp-map-cfg': JSON.stringify({ text: 1.1 }) }, () => ({ ok: true, status: 200, json: () => gate }));
    expect(m.S.cfg.text).toBe(1.1);            // no flash: the local copy is what shows until the answer comes
    open({ account: { text: 1.3 }, character: null, updated_at: 1 }); await tick();
    expect(m.S.cfg.text).toBe(1.3);
    expect(m.S.sync.only).toBe(false);
    const m2 = await boot({}, reply({ account: { text: 1.3 }, character: { text: 1.6 }, updated_at: 1 }));
    await m2.who('Aldenmar');
    expect(m2.S.cfg.text).toBe(1.6);
    expect(m2.S.sync.only).toBe(true);         // a character copy on the server turns the toggle on, on any computer
    expect(m2.puts()).toEqual([]);             // applying a remote answer is not sent straight back
  });
});

describe('Map settings sync: the "This character only" toggle routes saves', () => {
  it('off (default): a save goes to the account level; on: to the character; off again: the character copy is cleared', async () => {
    const m = await boot({}, reply({ account: { text: 1.2 }, character: null, updated_at: 1 }));
    await m.who('Aldenmar');
    m.all.cfgAvoid.checked = true; m.fire('cfgAvoid', 'change');
    expect(m.puts().pop()).toMatchObject({ method: 'POST', body: { kind: 'map', data: { avoidEq: true } } });
    expect(m.puts().pop().body).not.toHaveProperty('character');

    m.all.cfgCharOnly.checked = true; m.fire('cfgCharOnly', 'change');
    expect(m.puts().pop().body).toMatchObject({ kind: 'map', character: 'Aldenmar', data: { avoidEq: true } });
    m.all.cfgAvoid.checked = false; m.fire('cfgAvoid', 'change');
    expect(m.puts().pop().body).toMatchObject({ character: 'Aldenmar', data: { avoidEq: false } });
    expect(m.store['wp-map-cfg']).toContain('"avoidEq":false');   // the offline copy is always written

    m.all.cfgCharOnly.checked = false; m.fire('cfgCharOnly', 'change');
    const last2 = m.puts().slice(-2).map(c => c.body);
    expect(last2[0]).toEqual({ kind: 'map', data: {}, character: 'Aldenmar' });   // cleared
    expect(last2[1]).not.toHaveProperty('character');                             // account takes the current settings
  });

  it('a changed active character is re-fetched with that name', async () => {
    const m = await boot({}, reply({ account: null, character: null, updated_at: null }));
    await m.who('Aldenmar'); await m.who('Brackwyn');
    expect(m.calls.filter(c => c.method === 'GET').map(c => c.url.split('character=')[1])).toEqual(['Aldenmar', 'Brackwyn']);
  });
});

describe('Map settings sync: fails open', () => {
  it('a 404, a network error and a null/empty answer all keep the local copy', async () => {
    for (const rep of [undefined, () => new Error('down'), reply({ account: null, character: null }), reply(null)]) {
      const m = await boot({ 'wp-map-cfg': JSON.stringify({ text: 1.1 }) }, rep);
      await m.who('Aldenmar');
      expect(m.S.cfg.text).toBe(1.1);
    }
  });
});

describe('agent /api/settings relay', () => {
  const src = readSource(AGENT_INDEX);
  const block = sliceBlock(src, '// ── Settings sync', '// ── end Settings sync ──');
  const make = (status, body) => {
    // eslint-disable-next-line no-new-func
    return new Function('status', 'body', `
      let _allowed = true; const sent = [];
      const _mapFetchAllowed = () => _allowed;
      const _mapSyncRequest = (m, q, b, done, ep) => { sent.push({ m, q, b, ep }); status === 'throw' ? done(new Error('x')) : done(null, status, Buffer.from(JSON.stringify(body))); };
      ${block}
      return { sent, setAllowed: (v) => { _allowed = v; }, _settingsGet, _settingsPut, _settingsChar, _settingsKind };
    `)(status, body);
  };

  it('GET relays to the bot /settings, then answers from the cache', () => {
    const r = make(200, { account: { a: 1 }, character: { b: 2 }, updated_at: 5 });
    let out; r._settingsGet('map', 'Aldenmar', v => { out = v; });
    expect(out).toEqual({ account: { a: 1 }, character: { b: 2 }, updated_at: 5 });
    expect(r.sent).toHaveLength(1);
    expect(r.sent[0]).toMatchObject({ m: 'GET', q: '?kind=map&character=Aldenmar', ep: '/settings' });
    r._settingsGet('map', 'aldenmar', v => { out = v; });
    expect(r.sent).toHaveLength(1);
  });

  it('fails open: 404, an error, a paused agent, junk', () => {
    for (const [status, body] of [[404, {}], ['throw', {}], [200, 'junk']]) {
      const r = make(status, body); let out;
      r._settingsGet('map', 'Aldenmar', v => { out = v; });
      expect(out).toEqual({ account: null, character: null, updated_at: null });
      r._settingsGet('map', 'Aldenmar', v => { out = v; });
      expect(r.sent).toHaveLength(1);        // after a failure it waits before asking again
    }
    const r = make(200, {}); r.setAllowed(false); let out;
    r._settingsGet('map', 'Aldenmar', v => { out = v; });
    expect(out.account).toBeNull(); expect(r.sent).toHaveLength(0);
  });

  it('PUTs are debounced (latest wins) and update the cache at once', () => {
    vi.useFakeTimers();
    try {
      const r = make(200, {});
      r._settingsPut('map', 'Aldenmar', { v: 1 }); r._settingsPut('map', 'Aldenmar', { v: 2 });
      let out; r._settingsGet('map', 'Aldenmar', v => { out = v; });
      expect(out.character).toEqual({ v: 2 });
      expect(r.sent).toHaveLength(0);
      vi.advanceTimersByTime(1600);
      expect(r.sent).toHaveLength(1);
      expect(r.sent[0]).toMatchObject({ m: 'PUT', b: { kind: 'map', character: 'Aldenmar', data: { v: 2 } }, ep: '/settings' });
      r._settingsPut('map', '', { acc: 1 }); vi.advanceTimersByTime(1600);
      expect(r.sent[1].b).toEqual({ kind: 'map', data: { acc: 1 } });
    } finally { vi.useRealTimers(); }
  });

  it('validates kind and character names', () => {
    const r = make(200, {});
    expect(r._settingsKind('map')).toBe('map'); expect(r._settingsKind('x')).toBe('');
    expect(r._settingsChar('Aldenmar')).toBe('Aldenmar'); expect(r._settingsChar('a/../b')).toBe(''); expect(r._settingsChar('')).toBe('');
  });
});
