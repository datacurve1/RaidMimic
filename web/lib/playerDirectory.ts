// The public player directory (the guild lead, 2026-12-03): rules and the ONE serialiser. Pure, no database and no `@/`
// imports, so test/player-directory.test.js runs it directly. The reads are in playerDirectoryDb.ts, the writes in
// app/characters/directoryActions.ts.
//
// ⚠ PRIVACY. Everything public goes through serializePlayer / serializeGroup below, which BUILD the object field by
// field from a whitelist. Never spread a database row into a response: a row may carry player_id, and a later select
// that adds a column would then publish it. Public output is name, server, class and race (only when the owner ticked
// them), and for a character listed together the other listed members of its group with which one is main.
import { EQ_CLASSES, EQ_RACES } from './characterClass';

export const SERVER = 'quarm';
export const NAME_RX = /^[A-Za-z]{3,24}$/;
export const MAX_NAMES = 80;
export const MAX_LISTED_PER_PLAYER = 200;
const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The columns a public read selects. No player_id, ever. */
export const PUBLIC_COLUMNS = 'server, name, name_lc, show_class, class, show_race, race, group_id, is_main';

/** Short cache so a removal shows within a minute; no stale-while-revalidate. */
export const CACHE_CONTROL = 'public, max-age=30, s-maxage=60';

export const API_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': CACHE_CONTROL,
  'X-Robots-Tag': 'noindex',
};

/** A directory row as a public read selects it (extra keys a stub or a join adds are never read). */
export type DirRow = {
  server?: unknown; name?: unknown; name_lc?: unknown;
  show_class?: unknown; class?: unknown; show_race?: unknown; race?: unknown;
  group_id?: unknown; is_main?: unknown;
};

export type PublicMember = { name: string; class?: string; race?: string; main?: true };
export type PublicGroup = { id: string; main: string | null; members: PublicMember[] };
export type PublicPlayer = {
  name: string; server: string; class: string | null; race: string | null; main: boolean; group: PublicGroup | null;
};

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.name.localeCompare(b.name);

const shownClass = (r: DirRow): string | null => (r.show_class === true && typeof r.class === 'string' && r.class ? r.class : null);
const shownRace = (r: DirRow): string | null => (r.show_race === true && typeof r.race === 'string' && r.race ? r.race : null);

function member(r: DirRow): PublicMember {
  const m: PublicMember = { name: String(r.name) };
  const c = shownClass(r); if (c) m.class = c;
  const ra = shownRace(r); if (ra) m.race = ra;
  if (r.is_main === true) m.main = true;
  return m;
}

/** The group a set of rows forms: only rows carrying `groupId`, sorted by name. null when it has no members. */
export function serializeGroup(groupId: string, rows: DirRow[]): PublicGroup | null {
  const members = rows.filter(r => r.group_id === groupId).map(member).sort(byName);
  if (!members.length) return null;
  const main = members.find(m => m.main);
  return { id: groupId, main: main ? main.name : null, members };
}

/** One listed character. `groupRows` are the rows of its group (any extra rows are ignored). */
export function serializePlayer(row: DirRow, groupRows: DirRow[] = []): PublicPlayer {
  const gid = typeof row.group_id === 'string' && UUID_RX.test(row.group_id) ? row.group_id : null;
  const group = gid ? serializeGroup(gid, groupRows) : null;
  return {
    name: String(row.name),
    server: typeof row.server === 'string' && row.server ? row.server : SERVER,
    class: shownClass(row),
    race: shownRace(row),
    // A main flag with no group is meaningless (a row whose group was deleted): never shown.
    main: !!group && row.is_main === true,
    group,
  };
}

/** A list of players, sorted by name only. */
export function serializePlayers(rows: DirRow[], groupRows: DirRow[]): PublicPlayer[] {
  return rows.map(r => serializePlayer(r, groupRows)).sort(byName);
}

export type NamesParse = { ok: true; names: string[] } | { ok: false };
/** `?names=a,b,c`: at most MAX_NAMES, letters only, 3-24 long. Anything else is refused as a whole. Deduped, order kept. */
export function parseNames(raw: string | null | undefined): NamesParse {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false };
  const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > MAX_NAMES) return { ok: false };
  if (!parts.every(p => NAME_RX.test(p))) return { ok: false };
  return { ok: true, names: [...new Set(parts.map(p => p.toLowerCase()))] };
}

export const isGroupId = (s: unknown): s is string => typeof s === 'string' && UUID_RX.test(s);

/** What an unlisted name and an unknown name both get: one body, one status, so nobody can tell them apart. */
export const NOT_FOUND_BODY = { error: 'not found' } as const;

// ─── The owner's side: what a signed-in player may write ──────────────────────────────────────────────────────

const squash = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
function canon(list: readonly string[], raw: unknown): string | null {
  const k = squash(raw);
  return k ? list.find(x => squash(x) === k) ?? null : null;
}
export const canonClass = (raw: unknown) => canon(EQ_CLASSES, raw);
export const canonRace = (raw: unknown) => canon(EQ_RACES, raw);

/** Prefill for the owner's form from a /who sighting of that name. Nothing from an anonymous sighting, ever. */
export function prefillOf(row: { observed_class?: unknown; race?: unknown; anonymous?: unknown } | null | undefined):
  { class: string | null; race: string | null } {
  if (!row || row.anonymous === true) return { class: null, race: null };
  return { class: canonClass(row.observed_class), race: canonRace(row.race) };
}

/** The main to pre-select: the character's known main, only if it is among the characters being listed. */
export function suggestMain(listedLcs: string[], known: { name: string; main_name?: string | null; main_name_override?: string | null }[]): string | null {
  const listed = new Set(listedLcs);
  for (const k of known) {
    const m = String(k.main_name_override || k.main_name || k.name || '').toLowerCase();
    if (m && listed.has(m)) return m;
  }
  return null;
}

export type EntryInput = { name: string; listed: boolean; showClass: boolean; class: string | null; showRace: boolean; race: string | null };
export type DirectoryInput = { entries: EntryInput[]; together: boolean; main: string | null };
export type ExistingRow = { name_lc: string; group_id: string | null; is_main: boolean };

export type WriteRow = {
  server: string; name: string; name_lc: string; show_class: boolean; class: string | null; show_race: boolean; race: string | null;
  is_main: boolean; grouped: boolean;
};
export type Plan =
  | { ok: false; error: string }
  | { ok: true; rows: WriteRow[]; deleteLcs: string[]; together: boolean };

/**
 * The whole desired state of a player's listings, checked against what they own and what others hold.
 *   ownedLcs   lower-case names the signed-in player owns (their hub_characters not contested, plus Wolf Pack-owned names)
 *   heldByOther lower-case names ALREADY listed by a different player
 *   existing   this player's current rows
 * A name not owned is refused; a name another player lists is refused. Together needs two or more listed characters and
 * a confirmed main among them; alone means every row has no group and no main.
 */
export function planDirectory(a: {
  input: DirectoryInput; ownedLcs: Iterable<string>; heldByOther: Iterable<string>; existing: ExistingRow[];
}): Plan {
  const owned = new Set(a.ownedLcs);
  const other = new Set(a.heldByOther);
  const entries = Array.isArray(a.input?.entries) ? a.input.entries : [];
  if (entries.length > MAX_LISTED_PER_PLAYER) return { ok: false, error: 'Too many characters.' };
  const seen = new Set<string>();
  const rows: WriteRow[] = [];
  for (const e of entries) {
    const name = String(e?.name ?? '').trim();
    if (!NAME_RX.test(name)) return { ok: false, error: 'Not a character name.' };
    const lc = name.toLowerCase();
    if (seen.has(lc)) return { ok: false, error: 'A name was sent twice.' };
    seen.add(lc);
    if (!e.listed) continue;
    if (!owned.has(lc)) return { ok: false, error: `${name} is not one of your characters.` };
    if (other.has(lc)) return { ok: false, error: `${name} is already listed by another player.` };
    let cls: string | null = null;
    if (e.showClass) {
      cls = canonClass(e.class);
      if (!cls) return { ok: false, error: `Pick a class for ${name}, or turn Show class off.` };
    }
    let race: string | null = null;
    if (e.showRace) {
      race = canonRace(e.race);
      if (!race) return { ok: false, error: `Pick a race for ${name}, or turn Show race off.` };
    }
    rows.push({ server: SERVER, name, name_lc: lc, show_class: !!e.showClass, class: cls, show_race: !!e.showRace, race, is_main: false, grouped: false });
  }
  const listed = new Set(rows.map(r => r.name_lc));
  let together = false;
  if (a.input?.together) {
    if (rows.length < 2) return { ok: false, error: 'Pick at least two characters to show together, or turn it off.' };
    const mainLc = String(a.input.main ?? '').trim().toLowerCase();
    if (!mainLc || !listed.has(mainLc)) return { ok: false, error: 'Pick which listed character is the main.' };
    together = true;
    for (const r of rows) { r.grouped = true; r.is_main = r.name_lc === mainLc; }
  }
  // Rows the player has now that the desired state no longer lists.
  const deleteLcs = a.existing.map(r => r.name_lc).filter(lc => !listed.has(lc));
  return { ok: true, rows, deleteLcs, together };
}
