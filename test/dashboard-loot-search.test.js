// test/dashboard-loot-search.test.js — the Loot tab's "Find an item" search (the guild lead, 2026-12-06:
// "add a search field for loot to find if anyone has looted a specific item. no drop doesn't count towards value either").
//
// Runs the dashboard's REAL search code (sliced out of dashboard.html) over a fake fetch and fake timers:
//   • wpLootSearchHtml — escaping, ND marking, "DKP n", the empty state, the 404 note;
//   • wpLootSearchInput — the 3-character minimum and the 400 ms debounce, a stale reply dropped;
//   • wpLootSearchEnsure — the input is a real <input>, built once, above the night-loot card.
// Names and items are invented fixtures.
//
// Run: npx vitest run test/dashboard-loot-search.test.js

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import { readSource, ROOT, sliceBlock, evalBlock } from './_source-slice.js';

const dash = readSource(path.join(ROOT, 'packages', 'wolfpack-logsync', 'dashboard.html'));
const block = sliceBlock(dash, 'var WP_LOOT_SEARCH_MIN = 3;', "catch (e) { done({ failed: true }); }\n}");

function build() {
  const out = { innerHTML: '' };
  const kids = [];
  const mk = (id) => ({ id, innerHTML: '' });
  const night = mk('wpNightLoot');
  kids.push(night);
  const sec = {
    insertBefore(el, ref) { kids.splice(kids.indexOf(ref), 0, el); },
  };
  globalThis.__lsDoc = {
    getElementById(id) {
      if (id === 'loot') return sec;
      if (id === 'wpLootSearchOut') return out;
      return kids.find(k => k.id === id) || null;
    },
    createElement() { return mk(''); },
  };
  globalThis.__lsFetches = [];
  globalThis.__lsReply = () => new Promise(() => {});
  globalThis.__lsFetch = (url) => { globalThis.__lsFetches.push(url); return globalThis.__lsReply(url); };
  const pre = `
    const document = globalThis.__lsDoc;
    const fetch = globalThis.__lsFetch;
    function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]; }); }
    function morphInto(el, html){ if(!el) return false; el.innerHTML = html; return true; }
    function _wpHHMM(ms) { var d = new Date(ms); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
    function wpNightLootHost() { return document.getElementById('wpNightLoot'); }
  `;
  const api = evalBlock(pre + block, ['wpLootSearchHtml', 'wpLootSearchInput', 'wpLootSearchEnsure', 'wpLootSearchRun', 'WP_LOOT_SEARCH_MS']);
  return { ...api, out, kids };
}

const LOG = (character, item, zone, at, nodrop = false) => ({ item, character, zone, at, source: 'log', value_cp: 100, nodrop });
const DKP = (character, item, at, dkp) => ({ item, character, zone: null, at, source: 'dkp', dkp, value_cp: 100, nodrop: false });
const BODY = (results, extra = {}) => ({ ok: true, q: 'x', results, distinct_items: [], truncated: false, ...extra });
const reply = (status, json) => () => Promise.resolve({ status, ok: status >= 200 && status < 300, json: () => Promise.resolve(json) });
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

describe('wpLootSearchHtml', () => {
  const { wpLootSearchHtml } = build();

  it('shows the hint before anything is asked', () => {
    expect(wpLootSearchHtml(null)).toContain('Type at least 3 letters');
  });

  it('draws item, who, when (absolute), zone, and "DKP n" for OpenDKP rows, "Log" for the rest', () => {
    const html = wpLootSearchHtml({ q: 'cloak', body: BODY([
      LOG('Aldenmar', 'Cloak of Flames', 'The Overthere', '2026-11-20T01:07:30Z'),
      DKP('Brackwyn', 'Cloak of Flames', '2026-10-02T00:00:00Z', 40),
    ]) });
    expect(html).toContain('<th>When</th><th>Who</th><th>Item</th><th>Zone</th><th>Record</th>');
    expect(html).toContain('<td class="name">Aldenmar</td><td>Cloak of Flames</td><td class="dim">The Overthere</td><td class="dim">Log</td>');
    expect(html).toContain('<td class="name">Brackwyn</td>');
    expect(html).toContain('DKP 40');
    expect(html).toMatch(/Nov \d+, 2026 \d\d:\d\d/);   // a log row: date and time
    expect(html).toMatch(/<td class="dim">Oct \d, 2026<\/td>/);   // a DKP row: the raid date only
    expect(html).not.toMatch(/ago/);
  });

  it('is byte-stable: the same answer is the same string', () => {
    const st = { q: 'cloak', body: BODY([LOG('Aldenmar', 'Cloak of Flames', 'Plane of Fear', '2026-11-20T01:07:30Z')]) };
    expect(wpLootSearchHtml(st)).toBe(wpLootSearchHtml(JSON.parse(JSON.stringify(st))));
  });

  it('marks NO DROP rows with ND, and only those', () => {
    const html = wpLootSearchHtml({ q: 'x', body: BODY([
      LOG('Aldenmar', 'Cloak of Flames', 'z', '2026-11-20T01:07:30Z', true),
      LOG('Brackwyn', 'Spider Silk', 'z', '2026-11-20T01:07:30Z', false),
    ]) });
    expect(html.match(/>ND</g)).toHaveLength(1);
    expect(html).toContain('Cloak of Flames <span class="dim" style="font-size:11px" title="NO DROP: not counted toward value">ND</span>');
    expect(html).toContain('<td>Spider Silk</td>');
  });

  it('escapes every string it was given, including the query in the empty state', () => {
    const html = wpLootSearchHtml({ q: 'x', body: BODY([LOG('Cor<b>vale', 'Cloak <i>x</i>', 'Zone <u>', '2026-11-20T01:07:30Z')]) });
    for (const raw of ['<b>', '<i>x</i>', '<u>']) expect(html).not.toContain(raw);
    const empty = wpLootSearchHtml({ q: '<script>alert(1)</script>', body: BODY([]) });
    expect(empty).not.toContain('<script>');
    expect(empty).toContain('&lt;script&gt;');
  });

  it('empty state names the query and both record kinds', () => {
    expect(wpLootSearchHtml({ q: 'Moonblade', body: BODY([]) }))
      .toContain("Nobody has looted an item matching 'Moonblade' (log and DKP records)");
  });

  it('a 404 is a quiet "not offered yet"; a failure and a bad query have their own lines', () => {
    expect(wpLootSearchHtml({ q: 'abc', missing: true })).toContain('Your guild\'s server does not offer loot search yet.');
    expect(wpLootSearchHtml({ q: 'abc', failed: true })).toContain('Cannot reach the server for this search');
    expect(wpLootSearchHtml({ q: 'a%c', bad: true })).toContain('letters, numbers and basic punctuation');
    expect(wpLootSearchHtml({ q: 'abc', loading: true })).toContain('Searching');
  });

  it('says when the answer was cut short', () => {
    const html = wpLootSearchHtml({ q: 'x', body: BODY([LOG('A', 'Glass Shard', 'z', '2026-11-20T01:07:30Z')], { truncated: true }) });
    expect(html).toContain('Showing the newest 1');
  });
});

describe('debounce and minimum length', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks nothing under 3 characters (after trimming), and clears the answer', () => {
    const t = build();
    t.wpLootSearchInput('  ab ');
    vi.advanceTimersByTime(5000);
    expect(globalThis.__lsFetches).toHaveLength(0);
    expect(t.out.innerHTML).toContain('Type at least 3 letters');
  });

  it('waits 400 ms after the LAST keystroke, then asks once with the encoded, normalised query', async () => {
    const t = build();
    globalThis.__lsReply = reply(200, BODY([LOG('Aldenmar', 'Cloak of Flames', 'z', '2026-11-20T01:07:30Z')]));
    expect(t.WP_LOOT_SEARCH_MS).toBe(400);
    t.wpLootSearchInput('clo');
    vi.advanceTimersByTime(300);
    t.wpLootSearchInput("Cloak  of  Flame's");
    vi.advanceTimersByTime(399);
    expect(globalThis.__lsFetches).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(globalThis.__lsFetches).toEqual(['/api/server/loot-search?q=' + encodeURIComponent("Cloak of Flame's")]);
    await flush();
    expect(t.out.innerHTML).toContain('Cloak of Flames');
  });

  it('typing back under the minimum cancels a pending ask', () => {
    const t = build();
    t.wpLootSearchInput('cloak');
    vi.advanceTimersByTime(200);
    t.wpLootSearchInput('cl');
    vi.advanceTimersByTime(1000);
    expect(globalThis.__lsFetches).toHaveLength(0);
  });

  it('drops a reply for a query the viewer has since changed', async () => {
    const t = build();
    const pending = {};
    globalThis.__lsReply = (url) => new Promise((resolve) => { pending[url] = resolve; });
    t.wpLootSearchInput('cloak');
    vi.advanceTimersByTime(400);
    t.wpLootSearchInput('moonblade');
    pending[globalThis.__lsFetches[0]]({ status: 200, ok: true, json: () => Promise.resolve(BODY([LOG('Aldenmar', 'Cloak of Flames', 'z', '2026-11-20T01:07:30Z')])) });
    await flush();
    expect(t.out.innerHTML).not.toContain('Cloak of Flames');
  });

  it('a 404 shows the quiet note and a 400 the character hint', async () => {
    const t = build();
    globalThis.__lsReply = reply(404, { error: 'nope' });
    t.wpLootSearchInput('cloak');
    vi.advanceTimersByTime(400);
    await flush();
    expect(t.out.innerHTML).toContain('Your guild\'s server does not offer loot search yet.');
    globalThis.__lsReply = reply(400, { ok: false, error: 'bad_chars' });
    t.wpLootSearchInput('cloaks');
    vi.advanceTimersByTime(400);
    await flush();
    expect(t.out.innerHTML).toContain('basic punctuation');
  });
});

describe('the host', () => {
  it('is a real <input>, built once, directly above the night-loot card', () => {
    const t = build();
    t.wpLootSearchEnsure();
    t.wpLootSearchEnsure();
    expect(t.kids.map(k => k.id)).toEqual(['wpLootSearch', 'wpNightLoot']);
    const html = t.kids[0].innerHTML;
    expect(html).toContain('<input type="text" id="wpLootSearchIn"');
    expect(html).toContain('placeholder="Find an item: has anyone looted it?"');
    expect(html).toContain('oninput="wpLootSearchInput(this.value)"');
    expect(html).toContain('maxlength="60"');
  });
});
