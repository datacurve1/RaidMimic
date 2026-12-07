// test/loot-search.test.js — "has anyone looted <item>?" (server-panel key loot-search), the guild lead, 2026-12-06.
//
// Runs the SHIPPED utils/lootSearch.js against test/_cap_fake_supabase.js; the route branch, shed kind and budget
// are checked in index.js with comments stripped. Names are invented fixtures.
//
// Run: npx vitest run test/loot-search.test.js

import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { readSource, stripJs, BOT_INDEX } from './_source-slice.js';
import { makeCapFake } from './_cap_fake_supabase.js';

const require_ = createRequire(BOT_INDEX);
const { normalizeLootQuery, clampLootLimit, ilikeContains, searchLoot, LIMIT_MAX } = require_('./utils/lootSearch');
const { _resetPriceCache } = require_('./utils/lootValue');

const NOW = Date.parse('2026-12-06T03:00:00Z');
const DAY = 86_400_000;
const iso = (ago) => new Date(NOW - ago).toISOString();
const GUILD = 'wolfpack';
let id = 1;
const looted = (looter, item, ago, extra = {}) => ({ id: id++, guild_id: GUILD, looter_character: looter, item_name: item, zone: 'The Overthere', looted_at: iso(ago), from_own_pet: false, ...extra });
const dkp = (raid, item, who, n) => ({ id: id++, guild_id: GUILD, raid_id: raid, item_name: item, character_name: who, dkp: n });
const raid = (rid, ago) => ({ raid_id: rid, guild_id: GUILD, ts: iso(ago) });
const itemRow = (i, name, price, noDrop) => ({ id: i, name, price, nodrop: !noDrop });   // the mirror column is inverted

beforeEach(() => { _resetPriceCache(); id = 1; });

describe('query validation', () => {
  it('trims, collapses spaces, and enforces 3..60 characters', () => {
    expect(normalizeLootQuery('  Cloak   of  Flames ')).toEqual({ q: 'Cloak of Flames' });
    expect(normalizeLootQuery('  ab ')).toEqual({ error: 'too_short' });
    expect(normalizeLootQuery(undefined)).toEqual({ error: 'too_short' });
    expect(normalizeLootQuery('x'.repeat(60))).toEqual({ q: 'x'.repeat(60) });
    expect(normalizeLootQuery('x'.repeat(61))).toEqual({ error: 'too_long' });
  });
  it('allows the punctuation item names use', () => {
    for (const q of ["Aldenmar's Cloak", 'Rune of the Dead, Greater', 'Staff (Rk. II)', 'Mithril-Edged Sword', 'Orb of Zek`s Might']) {
      expect(normalizeLootQuery(q).q).toBe(q);
    }
  });
  it('refuses wildcards, quotes, backslashes, control characters and filter syntax', () => {
    for (const q of ['100%', 'a_b_c', 'cloak*', 'a"b"c', 'back\\slash', 'bell\u0007here', 'x&limit=1', 'x=y', 'a;b;c', 'a|b|c', 'a\u0000bc']) {
      const out = normalizeLootQuery(q);
      expect(out.error, q).toBe('bad_chars');
    }
  });
  it('clamps the limit: default 50, max 200', () => {
    expect([undefined, '', 'abc', 0, -3, NaN].map(clampLootLimit)).toEqual([50, 50, 50, 50, 50, 50]);
    expect(clampLootLimit('25')).toBe(25);
    expect(clampLootLimit(9999)).toBe(LIMIT_MAX);
    expect(LIMIT_MAX).toBe(200);
  });
});

describe('quoting', () => {
  it('wraps the percent-encoded text in contains wildcards, so no raw & = or , reaches the filter', () => {
    expect(ilikeContains("Aldenmar's Cloak")).toBe("*Aldenmar's%20Cloak*");
    expect(ilikeContains('Rune, Greater')).toBe('*Rune%2C%20Greater*');
    expect(ilikeContains('a:b')).toBe('*a%3Ab*');
  });
  it('sends the encoded value in the real query string', async () => {
    const seen = [];
    const sb = { select: async (t, qs) => { seen.push([t, qs]); return []; } };
    await searchLoot(sb, GUILD, "Aldenmar's Cloak, Greater", 10, { nowMs: NOW });
    const [, qs] = seen.find(s => s[0] === 'looted_items');
    expect(qs).toContain("item_name=ilike.*Aldenmar's%20Cloak%2C%20Greater*");
    expect(qs).not.toMatch(/Cloak, /);
    expect(qs).toContain('limit=11');
  });
  it('throws on a bad query before any read', async () => {
    let calls = 0;
    const sb = { select: async () => { calls++; return []; } };
    await expect(searchLoot(sb, GUILD, 'a%b', 10)).rejects.toMatchObject({ code: 'bad_chars' });
    await expect(searchLoot(sb, GUILD, 'ab', 10)).rejects.toMatchObject({ code: 'too_short' });
    expect(calls).toBe(0);
  });
});

describe('searchLoot', () => {
  const tables = () => ({
    looted_items: [
      looted('Aldenmar', 'Cloak of Flames', 2 * DAY),
      looted('Brackwyn', 'Cloak of Flames', 1 * DAY, { zone: 'Plane of Fear' }),
      looted('Corvale', 'Cloak of Flames', 3 * DAY, { from_own_pet: true }),     // own-pet: not loot
      looted('Rethlan', 'Spider Silk', 1 * DAY),                                // does not match
      looted('Nyssara', 'Flame Opal Ring', 5 * DAY, { from_own_pet: null }),    // an old row with no flag still counts
      looted('Zarrin', 'Cloak of Flames', 1 * DAY, { guild_id: 'other' }),     // another guild
    ],
    opendkp_loot: [dkp(7, 'Cloak of Flames', 'Brackwyn', 40), dkp(7, 'Flame Opal Ring', 'Aldenmar', 12)],
    opendkp_raids: [raid(7, 4 * DAY)],
    eqemu_items: [itemRow(1, 'Cloak of Flames', 54000, true), itemRow(2, 'Flame Opal Ring', 900, false)],
  });

  it('merges log and DKP records newest first, tags the source, and leaves own-pet lines out', async () => {
    const out = await searchLoot(makeCapFake({ tables: tables() }), GUILD, 'flame', 50, { nowMs: NOW });
    expect(out.ok).toBe(true);
    expect(out.q).toBe('flame');
    expect(out.results.map(r => [r.character, r.source])).toEqual([
      ['Brackwyn', 'log'], ['Aldenmar', 'log'], ['Brackwyn', 'dkp'], ['Aldenmar', 'dkp'], ['Nyssara', 'log'],
    ]);
    expect(out.results.map(r => r.at)).toEqual([...out.results.map(r => r.at)].sort((a, b) => Date.parse(b) - Date.parse(a)));
    expect(out.results.some(r => r.character === 'Corvale')).toBe(false);
    expect(out.results.some(r => r.character === 'Zarrin')).toBe(false);
    const d = out.results.find(r => r.source === 'dkp' && r.character === 'Brackwyn');
    expect(d).toMatchObject({ item: 'Cloak of Flames', dkp: 40, at: iso(4 * DAY), zone: null });
    const l = out.results.find(r => r.source === 'log' && r.character === 'Brackwyn');
    expect(l).toMatchObject({ zone: 'Plane of Fear', at: iso(1 * DAY) });
    expect('dkp' in l).toBe(false);
    expect(out.results.length).toBe(5);
    expect(out.truncated).toBe(false);
  });

  it('carries plain-polarity nodrop and the value for each row, and the distinct matched names', async () => {
    const out = await searchLoot(makeCapFake({ tables: tables() }), GUILD, 'flame', 50, { nowMs: NOW });
    const cloak = out.results.find(r => r.item === 'Cloak of Flames');
    const ring = out.results.find(r => r.item === 'Flame Opal Ring');
    expect(cloak).toMatchObject({ nodrop: true, value_cp: 54000 });
    expect(ring).toMatchObject({ nodrop: false, value_cp: 900 });
    expect(out.distinct_items.sort()).toEqual(['Cloak of Flames', 'Flame Opal Ring']);
  });

  it('is case-insensitive and a contains match', async () => {
    const out = await searchLoot(makeCapFake({ tables: tables() }), GUILD, 'OF FLAM', 50, { nowMs: NOW });
    expect(out.results.every(r => r.item === 'Cloak of Flames')).toBe(true);
    expect(out.results.length).toBe(3);
  });

  it('an item nobody looted is an empty, untruncated answer', async () => {
    const out = await searchLoot(makeCapFake({ tables: tables() }), GUILD, 'Nonexistent Thing', 50, { nowMs: NOW });
    expect(out).toMatchObject({ ok: true, results: [], distinct_items: [], truncated: false });
  });

  it('caps at the limit, newest first, and says it truncated', async () => {
    const rows = [];
    for (let n = 0; n < 30; n++) rows.push(looted('Aldenmar', 'Glass Shard', (n + 1) * 3600_000));
    const t = { looted_items: rows, opendkp_loot: [], opendkp_raids: [], eqemu_items: [] };
    const out = await searchLoot(makeCapFake({ tables: t }), GUILD, 'shard', 10, { nowMs: NOW });
    expect(out.results).toHaveLength(10);
    expect(out.truncated).toBe(true);
    expect(out.results[0].at).toBe(iso(3600_000));
    const all = await searchLoot(makeCapFake({ tables: t }), GUILD, 'shard', 9999, { nowMs: NOW });
    expect(all.results).toHaveLength(30);
    expect(all.truncated).toBe(false);
  });

  it('throws (so nothing is cached) when a read fails', async () => {
    const sb = { select: async (t) => (t === 'opendkp_loot' ? null : []) };
    await expect(searchLoot(sb, GUILD, 'cloak', 10)).rejects.toThrow(/fetch failed/);
  });

  it('a failed raid-date read leaves the DKP row undated rather than failing', async () => {
    const sb = { select: async (t) => (t === 'opendkp_raids' ? null : t === 'opendkp_loot' ? [dkp(9, 'Cloak of Flames', 'Aldenmar', 5)] : t === 'eqemu_items' ? [] : []), selectAllPaged: async () => [] };
    const out = await searchLoot(sb, GUILD, 'cloak', 10, { nowMs: NOW });
    expect(out.results).toHaveLength(1);
    expect(out.results[0].at).toBeNull();
  });
});

describe('route wiring in index.js (comments stripped)', () => {
  const src = stripJs(readSource(BOT_INDEX));
  it('serves key loot-search with shed, budget, a 400 for a bad q and a 60 s cache', () => {
    const i = src.indexOf("key === 'loot-search'");
    expect(i).toBeGreaterThan(0);
    const branch = src.slice(i, src.indexOf("key === 'reporters'", i));
    expect(branch).toMatch(/_isShedded\('loot_search'/);
    expect(branch).toMatch(/_overBudget\('loot_search'/);
    expect(branch).toMatch(/writeHead\(400/);
    expect(branch).toMatch(/_lootCacheSet\(ck, out, 60_000\)/);
    expect(branch).toMatch(/nq\.q\.toLowerCase\(\)/);
  });
  it('registers the shed kind and a 20/min read budget', () => {
    expect(src).toMatch(/_SHED_KINDS = new Set\(\[[\s\S]*'loot_search'/);
    expect(src).toMatch(/loot_search:\s+\{ perMin: 20,\s+durable: false, get: true \}/);
  });
});
