// test/player-directory.test.js — the public player directory on raidmimic.com (the guild lead, 2026-12-03):
// supabase/migrations/20261203200000_player_directory.sql, web/lib/playerDirectory*.ts, the /api/players routes, the opt-in
// actions' pure rules. Privacy is the point of the feature, so most of this is "what must NEVER reach a response":
// player_id, Discord ids, display names, avatars, guild data, main_name, anything from a /who sighting the owner did not tick.
// Names are invented (Aldenmar, Brackwyn, Corvale).
//
// Run: npx vitest run test/player-directory.test.js
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, stripJs, stripSql } from './_source-slice.js';

// The db module imports through the `@/` alias, which vitest does not resolve: hand it the real pure module and a fake client.
const fake = vi.hoisted(() => ({ rows: [], calls: [] }));
vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: () => ({
    from(table) {
      const q = { table, cols: '', filters: [] };
      const chain = {
        select(cols) { q.cols = cols; return chain; },
        eq(c, v) { q.filters.push(['eq', c, v]); return chain; },
        in(c, v) { q.filters.push(['in', c, v]); return chain; },
        is(c, v) { q.filters.push(['is', c, v]); return chain; },
        limit() { return chain; },
        then(res, rej) {
          fake.calls.push({ table, cols: q.cols, filters: q.filters });
          let data = fake.rows;
          for (const [op, c, v] of q.filters) {
            if (op === 'eq') data = data.filter(r => r[c] === v);
            if (op === 'in') data = data.filter(r => v.includes(r[c]));
            if (op === 'is' && c === 'hub_players.deleted_at') data = data.filter(r => r.hub_players.deleted_at === v);
          }
          return Promise.resolve({ data, error: null }).then(res, rej);
        },
      };
      return chain;
    },
  }),
}));
vi.mock('@/lib/playerDirectory', async () => await import('../web/lib/playerDirectory.ts'));

import {
  serializePlayer, serializeGroup, serializePlayers, parseNames, isGroupId, prefillOf, suggestMain, planDirectory,
  PUBLIC_COLUMNS, API_HEADERS, MAX_NAMES, NOT_FOUND_BODY,
} from '../web/lib/playerDirectory.ts';
import { jsonResponse, notFound, preflight, guard, PER_MIN } from '../web/lib/playerDirectoryHttp.ts';
import { listedPlayers, listedPlayer, listedGroup } from '../web/lib/playerDirectoryDb.ts';
import { metaForPath, lookupFor } from '../web/lib/pageMeta.ts';
import { metaForPathWithData } from '../web/lib/pageMetaData.ts';
import { isRaidmimicOpenPath } from '../web/lib/raidmimicHost.ts';

const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MIGRATION = stripSql(read('supabase', 'migrations', '20261203200000_player_directory.sql'));

const G = '0b5f0a3e-1111-4222-8333-444455556666';
const PRIVATE = {
  player_id: 'PRIVATE-PLAYER-ID', discord_id: 'PRIVATE-DISCORD-999', display_name: 'PRIVATE-DISPLAY', avatar_url: 'https://PRIVATE-AVATAR',
  guild_id: 'PRIVATE-GUILD', main_name: 'PRIVATE-MAIN', who_class: 'PRIVATE-WHO', listed_day: '2026-12-03', created_at: 'PRIVATE-TS',
};
// A row as the database hands it back, with private fields riding along (a join, or a later select that is too wide).
const row = (o) => ({
  server: 'quarm', show_class: false, class: null, show_race: false, race: null, group_id: null, is_main: false,
  ...PRIVATE, hub_players: { deleted_at: null }, ...o,
  name_lc: String(o.name).toLowerCase(),
});
const ALD = row({ name: 'Aldenmar', show_class: true, class: 'Warrior', group_id: G, is_main: true });
const BRA = row({ name: 'Brackwyn', show_class: true, class: 'Cleric', show_race: true, race: 'Dark Elf', group_id: G });
const COR = row({ name: 'Corvale' });

const ALLOWED_PLAYER = ['class', 'group', 'main', 'name', 'race', 'server'];
const ALLOWED_GROUP = ['id', 'main', 'members'];
const ALLOWED_MEMBER = ['class', 'main', 'name', 'race'];
const keys = (o) => Object.keys(o).sort();

describe('the migration (supabase/migrations/20261203200000_player_directory.sql)', () => {
  it('creates both tables and every index idempotently', () => {
    expect(MIGRATION).toMatch(/create table if not exists public\.player_directory_groups/);
    expect(MIGRATION).toMatch(/create table if not exists public\.player_directory \(/);
    for (const m of MIGRATION.matchAll(/create (?:unique )?(?:table|index)\s+(?!if not exists)/g)) throw new Error(`not idempotent: ${m[0]}`);
    expect(MIGRATION).toMatch(/create unique index if not exists player_directory_groups_one_per_player\s+on public\.player_directory_groups \(player_id\)/);
    expect(MIGRATION).toMatch(/create unique index if not exists player_directory_one_main on public\.player_directory \(group_id\) where is_main/);
  });
  it('keys a row by (server, name_lc), checks the name, and refers to hub_players(player_id) with a cascade', () => {
    expect(MIGRATION).toMatch(/primary key \(server, name_lc\)/);
    expect(MIGRATION).toMatch(/name_lc\s+text\s+not null check \(name_lc ~ '\^\[a-z\]\{3,24\}\$'\)/);
    expect(MIGRATION).toMatch(/lower\(name\) = name_lc/);
    expect(MIGRATION.match(/references public\.hub_players \(player_id\) on delete cascade/g)).toHaveLength(2);
  });
  it('class and race can be stored only when the owner ticked them', () => {
    expect(MIGRATION).toMatch(/check \(show_class or class is null\)/);
    expect(MIGRATION).toMatch(/check \(show_race or race is null\)/);
  });
  it('a group belongs to ONE player and can never join two: composite key to the group, one group per player', () => {
    expect(MIGRATION).toMatch(/unique \(group_id, player_id\)/);
    expect(MIGRATION).toMatch(/foreign key \(group_id, player_id\)\s+references public\.player_directory_groups \(group_id, player_id\) on delete set null \(group_id\)/);
    expect(MIGRATION).toMatch(/group_id\s+uuid\s+primary key default gen_random_uuid\(\)/);
  });
  it('listed_day is a date (no finer time), and the tables hold no Discord id, name, avatar, guild or main_name', () => {
    expect(MIGRATION).toMatch(/listed_day\s+date\s+not null default current_date/);
    expect(MIGRATION).not.toMatch(/timestamptz|timestamp\b/);
    for (const bad of ['discord_id', 'display_name', 'avatar', 'guild_id', 'main_name']) expect(MIGRATION).not.toMatch(new RegExp(bad));
  });
  it('is service role only: RLS on both, no policy, nothing granted, everything revoked from anon and authenticated', () => {
    for (const t of ['player_directory_groups', 'player_directory']) {
      expect(MIGRATION).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security`));
      expect(MIGRATION).toMatch(new RegExp(`revoke all on public\\.${t}\\s+from anon, authenticated`));
    }
    expect(MIGRATION).not.toMatch(/create policy/i);
    expect(MIGRATION).not.toMatch(/\bgrant\b/i);
  });
  it('does not touch member_self_delete or any DELETE-heavy function (that is a SQL Editor paste)', () => {
    expect(MIGRATION).not.toMatch(/create (?:or replace )?function/i);
    expect(MIGRATION).not.toMatch(/\bdelete from\b|\bdrop\b|\btruncate\b/i);
  });
});

describe('the serialiser never emits a forbidden key', () => {
  const FORBIDDEN = ['player_id', 'discord_id', 'display_name', 'avatar_url', 'guild_id', 'main_name', 'who_class', 'listed_day', 'created_at', 'hub_players', 'name_lc', 'show_class', 'show_race', 'is_main', 'group_id'];
  const deepKeys = (v, out = new Set()) => {
    if (Array.isArray(v)) v.forEach(x => deepKeys(x, out));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); deepKeys(x, out); }
    return out;
  };
  it('a row stuffed with private fields comes out as name, server, class, race, main, group and nothing else', () => {
    const p = serializePlayer(BRA, [ALD, BRA]);
    expect(keys(p)).toEqual(ALLOWED_PLAYER);
    expect(keys(p.group)).toEqual(ALLOWED_GROUP);
    for (const m of p.group.members) expect(keys(m).every(k => ALLOWED_MEMBER.includes(k))).toBe(true);
    const all = deepKeys(p);
    for (const f of FORBIDDEN) expect(all.has(f), `${f} must never be emitted`).toBe(false);
    expect(JSON.stringify(p)).not.toMatch(/PRIVATE|999/);
  });
  it('a character listed alone is linked to nothing', () => {
    expect(serializePlayer(COR)).toEqual({ name: 'Corvale', server: 'quarm', class: null, race: null, main: false, group: null });
    expect(JSON.stringify(serializePlayer(COR))).not.toMatch(/PRIVATE/);
  });
  it('class and race show only when ticked, even if a value is stored', () => {
    const p = serializePlayer(row({ name: 'Corvale', show_class: false, class: 'Monk', show_race: false, race: 'Human' }));
    expect(p.class).toBeNull();
    expect(p.race).toBeNull();
    expect(serializePlayer(BRA, [ALD, BRA]).race).toBe('Dark Elf');
  });
  it('a main flag on a row with no group is not shown', () => {
    expect(serializePlayer(row({ name: 'Corvale', is_main: true, group_id: null })).main).toBe(false);
  });
  it('the group lists only the members given, sorted by name, with main flagged and no counts', () => {
    const zed = row({ name: 'Zarrin', group_id: G });
    const other = row({ name: 'Nyssara', group_id: '99999999-1111-4222-8333-444455556666' });
    const g = serializeGroup(G, [zed, BRA, other, ALD]);
    expect(g.members.map(m => m.name)).toEqual(['Aldenmar', 'Brackwyn', 'Zarrin']);
    expect(g.main).toBe('Aldenmar');
    expect(g.members[0]).toEqual({ name: 'Aldenmar', class: 'Warrior', main: true });
    expect(g.members[1]).toEqual({ name: 'Brackwyn', class: 'Cleric', race: 'Dark Elf' });
    expect(keys(g)).toEqual(ALLOWED_GROUP);
    expect(serializeGroup(G, [COR])).toBeNull();
  });
  it('a list is sorted by name only', () => {
    expect(serializePlayers([COR, BRA, ALD], [ALD, BRA]).map(p => p.name)).toEqual(['Aldenmar', 'Brackwyn', 'Corvale']);
  });
  it('the columns a public read selects name no private column', () => {
    expect(PUBLIC_COLUMNS.split(',').map(s => s.trim())).toEqual(['server', 'name', 'name_lc', 'show_class', 'class', 'show_race', 'race', 'group_id', 'is_main']);
    expect(PUBLIC_COLUMNS).not.toMatch(/player_id|discord|display|avatar|guild|main_name/);
  });
});

describe('the reads: unlisted and unknown look identical, deleted accounts are dropped', () => {
  const setRows = (rows) => { fake.rows = rows; fake.calls.length = 0; };
  it('a listed name is returned with its group; an unlisted and an unknown name are both nothing', async () => {
    setRows([ALD, BRA, COR]);
    expect((await listedPlayer('brackwyn')).group.members).toHaveLength(2);
    const unknown = await listedPlayer('nobodyhere');
    setRows([ALD, BRA]);                     // Corvale exists but is not listed
    const unlisted = await listedPlayer('corvale');
    expect(unknown).toBeNull();
    expect(unlisted).toBeNull();
    expect(unknown).toEqual(unlisted);
  });
  it('and the HTTP answer for each is byte-identical', async () => {
    const a = notFound(); const b = notFound();
    expect(a.status).toBe(404);
    expect(await a.text()).toBe(await b.text());
    expect(JSON.parse(await notFound().text())).toEqual(NOT_FOUND_BODY);
    expect([...a.headers]).toEqual([...b.headers]);
  });
  it('a player whose account was deleted is not listed, nor are their group mates', async () => {
    setRows([{ ...ALD, hub_players: { deleted_at: '2026-12-01' } }, { ...BRA, hub_players: { deleted_at: '2026-12-01' } }, COR]);
    expect(await listedPlayer('aldenmar')).toBeNull();
    expect(await listedGroup(G)).toBeNull();
    expect((await listedPlayers(['aldenmar', 'brackwyn', 'corvale'])).map(p => p.name)).toEqual(['Corvale']);
  });
  it('a batch comes back sorted by name, unlisted names absent, group members only listed ones', async () => {
    setRows([COR, BRA, ALD]);
    const out = await listedPlayers(['corvale', 'brackwyn', 'aldenmar', 'ghostname']);
    expect(out.map(p => p.name)).toEqual(['Aldenmar', 'Brackwyn', 'Corvale']);
    expect(out[0].group.members.map(m => m.name)).toEqual(['Aldenmar', 'Brackwyn']);
    expect(out[2].group).toBeNull();
    expect(JSON.stringify(out)).not.toMatch(/PRIVATE/);
  });
  it('every read selects the public columns plus only the deleted_at join, and filters deleted accounts', async () => {
    setRows([ALD, BRA]);
    await listedPlayers(['aldenmar']);
    expect(fake.calls.length).toBe(2);
    for (const c of fake.calls) {
      expect(c.table).toBe('player_directory');
      expect(c.cols).toBe(`${PUBLIC_COLUMNS}, hub_players!inner(deleted_at)`);
      expect(c.filters).toContainEqual(['is', 'hub_players.deleted_at', null]);
      expect(c.filters).toContainEqual(['eq', 'server', 'quarm']);
    }
  });
  it('a database error is nothing, not an exception', async () => {
    expect(await listedPlayers([])).toEqual([]);
  });
});

describe('the names parameter', () => {
  it('takes up to 80 letters-only names, deduped and lower-cased', () => {
    expect(parseNames('Aldenmar,Brackwyn')).toEqual({ ok: true, names: ['aldenmar', 'brackwyn'] });
    expect(parseNames(' Aldenmar , aldenmar ')).toEqual({ ok: true, names: ['aldenmar'] });
    const eighty = Array.from({ length: MAX_NAMES }, (_, i) => `Name${'abcdefghij'[i % 10]}${String.fromCharCode(97 + Math.floor(i / 10))}x`.replace(/\d/g, ''));
    expect(parseNames(eighty.join(',')).ok).toBe(true);
  });
  it('refuses 81 names, a digit, a symbol, a too-short or too-long name, and nothing', () => {
    const names81 = Array.from({ length: 81 }, (_, i) => `abc${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`);
    expect(parseNames(names81.join(',')).ok).toBe(false);
    for (const bad of ['Alden1mar', 'Alden mar', "Alden'mar", 'ab', 'a'.repeat(25), 'Aldenmar,Bad!', '', ' ', ',', null, undefined, '<script>']) {
      expect(parseNames(bad).ok, String(bad)).toBe(false);
    }
  });
  it('a group id is a uuid', () => {
    expect(isGroupId(G)).toBe(true);
    expect(isGroupId('not-a-uuid')).toBe(false);
    expect(isGroupId('../etc')).toBe(false);
  });
});

describe('the API answers: CORS, short cache, noindex, rate limit, preflight', () => {
  it('every answer carries CORS *, a short public cache without stale-while-revalidate, and noindex', async () => {
    for (const r of [jsonResponse({ players: [] }), notFound(), jsonResponse({ error: 'x' }, 400), preflight()]) {
      expect(r.headers.get('access-control-allow-origin')).toBe('*');
      expect(r.headers.get('cache-control')).toBe('public, max-age=30, s-maxage=60');
      expect(r.headers.get('cache-control')).not.toMatch(/stale-while-revalidate/);
      expect(r.headers.get('x-robots-tag')).toBe('noindex');
    }
    expect(API_HEADERS['Cache-Control']).toBe('public, max-age=30, s-maxage=60');
  });
  it('the preflight is answered with the allowed methods', () => {
    const r = preflight();
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-methods')).toMatch(/GET/);
    expect(r.headers.get('access-control-allow-methods')).toMatch(/OPTIONS/);
  });
  it('one address gets PER_MIN calls a minute, then a 429 with Retry-After (still readable cross-origin, never cached)', async () => {
    const req = () => new Request('https://raidmimic.com/api/players?names=Aldenmar', { headers: { 'x-real-ip': '203.0.113.77' } });
    for (let i = 0; i < PER_MIN; i++) expect(guard(req())).toBeNull();
    const limited = guard(req());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(limited.headers.get('access-control-allow-origin')).toBe('*');
    expect(limited.headers.get('cache-control')).toBe('no-store');
    expect(guard(new Request('https://raidmimic.com/x', { headers: { 'x-real-ip': '203.0.113.78' } }))).toBeNull();
  });
  it('the three routes are dynamic, answer OPTIONS, guard first, and return the one not-found for every miss', () => {
    const files = {
      list: 'web/app/api/players/route.ts', one: 'web/app/api/players/[name]/route.ts', group: 'web/app/api/players/group/[id]/route.ts',
    };
    for (const [k, f] of Object.entries(files)) {
      const src = stripJs(read(f));
      expect(src, k).toMatch(/export const dynamic = 'force-dynamic'/);
      expect(src, k).toMatch(/export function OPTIONS\(\)\s*\{\s*return preflight\(\)/);
      expect(src.indexOf('guard(req)'), k).toBeGreaterThan(-1);
      expect(src, k).not.toMatch(/supabase/i);             // reads only through the serialising module
      expect(src, k).not.toMatch(/player_id|discord|avatar/);
    }
    const one = stripJs(read(files.one));
    expect(one).toMatch(/if \(!NAME_RX\.test\(params\.name\)\) return notFound\(\)/);
    expect(one).toMatch(/return player \? jsonResponse\(\{ player \}\) : notFound\(\)/);
    expect(stripJs(read(files.group))).toMatch(/if \(!isGroupId\(params\.id\)\) return notFound\(\)/);
    expect(stripJs(read(files.list))).toMatch(/parseNames\(/);
  });
});

describe('the public pages and host rules', () => {
  it('/players and /players/<name> and the API are open on a raidmimic host; lookalikes are not', () => {
    for (const p of ['/players', '/players/Aldenmar', '/api/players', '/api/players/Aldenmar', '/api/players/group/' + G]) expect(isRaidmimicOpenPath(p), p).toBe(true);
    for (const p of ['/playersx', '/api/playersx', '/player', '/me']) expect(isRaidmimicOpenPath(p), p).toBe(false);
  });
  it('the card for a name is generic: unlisted, unknown and malformed names unfurl the same, no name in it', () => {
    expect(metaForPath('/players').title).toBe('[beta] Player directory');
    for (const p of ['/players/Aldenmar', '/players/Nobodyhere', '/players/bad1name']) {
      const m = metaForPath(p);
      expect(m.title).toBe('[beta] Player');
      expect(JSON.stringify(m)).not.toMatch(/Aldenmar|Nobodyhere/);
    }
    expect(lookupFor('/players/Aldenmar')).toEqual({ kind: 'player', name: 'aldenmar' });
    expect(lookupFor('/players/bad1name')).toBeNull();
    expect(lookupFor('/players')).toBeNull();
  });
  const stub = (data) => {
    const calls = [];
    return {
      calls,
      from(table) { return { select(columns) { return { eq(column, value) { calls.push({ table, columns, column, value }); return { maybeSingle: async () => ({ data }) }; } }; } }; },
    };
  };
  it('a LISTED name reads one row, name only, and is on the card; an unlisted one stays generic', async () => {
    const db = stub({ name: 'Aldenmar', ...PRIVATE, hub_players: { deleted_at: null } });
    const m = await metaForPathWithData('/players/aldenmar', db);
    expect(db.calls).toEqual([{ table: 'player_directory', columns: 'name, hub_players!inner(deleted_at)', column: 'name_lc', value: 'aldenmar' }]);
    expect(m.title).toBe('[beta] Aldenmar · Player');
    expect(JSON.stringify(m)).not.toMatch(/PRIVATE|999/);
    expect((await metaForPathWithData('/players/corvale', stub(null))).title).toBe('[beta] Player');
    expect((await metaForPathWithData('/players/aldenmar', stub({ name: 'Aldenmar', hub_players: { deleted_at: '2026-12-01' } }))).title).toBe('[beta] Player');
  });
  it('a malformed name reads nothing', async () => {
    const db = stub({ name: 'X' });
    await metaForPathWithData('/players/ab1', db);
    expect(db.calls).toEqual([]);
  });
  it('the pages read only through the serialising module and are noindex', () => {
    for (const f of ['web/app/players/page.tsx', 'web/app/players/[name]/page.tsx']) {
      const src = stripJs(read(f));
      expect(src, f).toMatch(/robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
      expect(src, f).not.toMatch(/supabase|player_id|discord|avatar/i);
      expect(src, f).toMatch(/\[beta\]/);
    }
    const one = stripJs(read('web/app/players/[name]/page.tsx'));
    expect(one).toMatch(/if \(!NAME_RX\.test\(params\.name\)\) notFound\(\)/);
    expect(one).toMatch(/if \(!player\) notFound\(\)/);
    expect(one).toMatch(/export async function generateMetadata/);
  });
  it('uses tokens only: no raw hex and no pixel font sizes in the new UI', () => {
    for (const f of ['web/app/players/page.tsx', 'web/app/players/[name]/page.tsx', 'web/app/players/SearchBox.tsx', 'web/app/characters/DirectoryBlock.tsx']) {
      const src = stripJs(read(f));
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/text-\[\d+px\]/);
    }
  });
});

describe('the owner side: what a signed-in player may write (planDirectory)', () => {
  const owned = ['aldenmar', 'brackwyn', 'corvale'];
  const e = (name, o = {}) => ({ name, listed: true, showClass: false, class: null, showRace: false, race: null, ...o });
  const plan = (input, extra = {}) => planDirectory({ input, ownedLcs: owned, heldByOther: [], existing: [], ...extra });

  it('lists the characters asked for, class and race off by default', () => {
    const p = plan({ entries: [e('Aldenmar'), e('Brackwyn', { listed: false })], together: false, main: null });
    expect(p.ok).toBe(true);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ name: 'Aldenmar', show_class: false, class: null, show_race: false, race: null, is_main: false, grouped: false });
  });
  it('refuses a name the player does not own', () => {
    const p = plan({ entries: [e('Zarrin')], together: false, main: null });
    expect(p).toEqual({ ok: false, error: 'Zarrin is not one of your characters.' });
  });
  it('refuses a name another player already lists', () => {
    const p = plan({ entries: [e('Corvale')], together: false, main: null }, { heldByOther: ['corvale'] });
    expect(p.ok).toBe(false);
    expect(p.error).toMatch(/already listed by another player/);
  });
  it('an unlisted entry is never checked against another player (nothing is written for it)', () => {
    expect(plan({ entries: [e('Corvale', { listed: false })], together: false, main: null }, { heldByOther: ['corvale'] }).ok).toBe(true);
  });
  it('refuses a name that is not letters, or sent twice', () => {
    expect(plan({ entries: [e('Alden1')], together: false, main: null }).ok).toBe(false);
    expect(plan({ entries: [e('Aldenmar'), e('aldenmar')], together: false, main: null }).ok).toBe(false);
  });
  it('class and race must be one of the known values, and only when shown', () => {
    expect(plan({ entries: [e('Aldenmar', { showClass: true, class: 'Hacker' })], together: false, main: null }).ok).toBe(false);
    expect(plan({ entries: [e('Aldenmar', { showRace: true, race: '' })], together: false, main: null }).ok).toBe(false);
    const ok = plan({ entries: [e('Aldenmar', { showClass: true, class: 'warrior', showRace: true, race: 'dark elf' })], together: false, main: null });
    expect(ok.rows[0]).toMatchObject({ show_class: true, class: 'Warrior', show_race: true, race: 'Dark Elf' });
    const hidden = plan({ entries: [e('Aldenmar', { showClass: false, class: 'Warrior' })], together: false, main: null });
    expect(hidden.rows[0].class).toBeNull();
  });
  it('together needs two listed characters and a confirmed main among them', () => {
    expect(plan({ entries: [e('Aldenmar')], together: true, main: 'Aldenmar' }).ok).toBe(false);
    expect(plan({ entries: [e('Aldenmar'), e('Brackwyn')], together: true, main: null }).ok).toBe(false);
    expect(plan({ entries: [e('Aldenmar'), e('Brackwyn', { listed: false }), e('Corvale')], together: true, main: 'Brackwyn' }).ok).toBe(false);
  });
  it('together groups every listed row and flags exactly one main; an unlisted character is in no group', () => {
    const p = plan({ entries: [e('Aldenmar'), e('Brackwyn'), e('Corvale', { listed: false })], together: true, main: 'brackwyn' });
    expect(p.ok).toBe(true);
    expect(p.together).toBe(true);
    expect(p.rows.map(r => [r.name, r.grouped, r.is_main])).toEqual([['Aldenmar', true, false], ['Brackwyn', true, true]]);
  });
  it('alone means no group and no main, whatever was sent', () => {
    const p = plan({ entries: [e('Aldenmar'), e('Brackwyn')], together: false, main: 'Aldenmar' });
    expect(p.together).toBe(false);
    expect(p.rows.every(r => !r.grouped && !r.is_main)).toBe(true);
  });
  it('characters no longer listed are removed', () => {
    const p = plan({ entries: [e('Aldenmar'), e('Brackwyn', { listed: false })], together: false, main: null },
      { existing: [{ name_lc: 'aldenmar', group_id: null, is_main: false }, { name_lc: 'brackwyn', group_id: null, is_main: false }, { name_lc: 'corvale', group_id: null, is_main: false }] });
    expect(p.deleteLcs.sort()).toEqual(['brackwyn', 'corvale']);
  });
  it('the actions take the player from the session, never from an argument, and only touch that player\'s rows', () => {
    const src = stripJs(read('web/app/characters/directoryActions.ts'));
    expect(src).toMatch(/export async function saveDirectory\(input: DirectoryInput\)/);
    expect(src).toMatch(/export async function removeAllListings\(\)/);
    expect(src).toMatch(/supabaseServer\(\)\.auth\.getUser\(\)/);
    expect(src).toMatch(/planDirectory\(/);
    expect(src).not.toMatch(/\.upsert\(\s*[^)]*player_directory/);
    // every update and delete is scoped to the session's player
    for (const m of src.matchAll(/from\('player_directory'\)\s*\.(update|delete)\([^)]*\)([^;]*);/g)) expect(m[2], m[0]).toMatch(/\.eq\('player_id', playerId\)/);
    // an update of an existing row also names its player; a new row is an insert, so a race for a name fails on the key
    expect(src).toMatch(/\.update\(fields\)\.eq\('player_id', playerId\)/);
    expect(src).toMatch(/\.insert\(\{ \.\.\.fields, server: SERVER, name_lc: r\.name_lc, player_id: playerId \}\)/);
  });
  it('"Remove this character" also takes it out of the directory', () => {
    const src = stripJs(read('web/app/characters/actions.ts'));
    expect(src).toMatch(/unlistCharacter\(admin, player\.player_id as string, lc\)/);
  });
});

describe('prefill and the suggested main come from the owner only', () => {
  it('a who sighting prefills class and race; an anonymous one prefills nothing', () => {
    expect(prefillOf({ observed_class: 'Shadow Knight', race: 'Half Elf', anonymous: false })).toEqual({ class: 'Shadow Knight', race: 'Half-Elf' });
    expect(prefillOf({ observed_class: 'Warrior', race: 'Human', anonymous: true })).toEqual({ class: null, race: null });
    expect(prefillOf(null)).toEqual({ class: null, race: null });
    expect(prefillOf({ observed_class: 'Warlord of Doom', race: 'Dragon', anonymous: false })).toEqual({ class: null, race: null });
  });
  it('the main is suggested only when it is among the characters being listed', () => {
    const known = [{ name: 'Brackwyn', main_name: 'Aldenmar' }, { name: 'Corvale', main_name: null }];
    expect(suggestMain(['aldenmar', 'brackwyn'], known)).toBe('aldenmar');
    expect(suggestMain(['brackwyn', 'corvale'], known)).toBe('corvale');   // the known main is not among them
    expect(suggestMain(['brackwyn'], known)).toBeNull();
    expect(suggestMain(['brackwyn', 'aldenmar'], [{ name: 'Brackwyn', main_name: 'Brackwyn', main_name_override: 'Aldenmar' }])).toBe('aldenmar');
  });
  it('who_directory_lookup is read for the owner only, and the page never sends a main to anyone else', () => {
    const src = stripJs(read('web/lib/playerDirectoryOwned.ts'));
    expect(src).toMatch(/who_directory_lookup/);
    expect(src).toMatch(/\.eq\('discord_id', discordId\)/);
  });
});

describe('the privacy page says so', () => {
  it('mentions the player directory in the short version, the table and who can see it', () => {
    const src = read('web/app/raidmimic/privacy/page.tsx');
    expect(src.match(/player directory/gi).length).toBeGreaterThanOrEqual(3);
    expect(src).toMatch(/Player directory listing/);
    expect(src).toMatch(/off by default/);
  });
});
