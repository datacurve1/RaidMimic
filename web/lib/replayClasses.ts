// /spectator/replay: class chips (pick classes, each with its symbol), the dimming they cause, and the Earlier / Later
// step between recorded sessions (the guild lead, 2026-12-01). Pure, so the board, Mimic's local replay and the tests
// share one copy. The class selection rides in the URL like the picks: `?cls=Cleric,Bard`.
import { classGlyph } from './raiderBadge';
import { canonicalClass, classAbbr, classColor } from './spectator';

/** The chip order: tanks, healers, melee, then casters. Stable, so a chip never jumps as raiders come and go. */
export const CLASS_ORDER = [
  'Warrior', 'Paladin', 'Shadow Knight', 'Cleric', 'Druid', 'Shaman', 'Monk', 'Rogue', 'Ranger', 'Bard',
  'Beastlord', 'Necromancer', 'Wizard', 'Magician', 'Enchanter',
] as const;

export type ClassChip = { cls: string; abbr: string; glyph: string; color: string; count: number };

/** One chip per class present among the raiders (any spelling of the class), in CLASS_ORDER, with a head count. */
export function classChips(raiders: Iterable<{ cls: string | null | undefined }>): ClassChip[] {
  const n = new Map<string, number>();
  for (const r of raiders) {
    const c = canonicalClass(r.cls);
    if (c) n.set(c, (n.get(c) ?? 0) + 1);
  }
  return CLASS_ORDER.filter(c => n.has(c)).map(c => ({ cls: c, abbr: classAbbr(c), glyph: classGlyph(c), color: classColor(c), count: n.get(c) ?? 0 }));
}

/** `location.search` -> the selected classes (canonical names, CLASS_ORDER order). Anything unknown is ignored. */
export function parseClasses(search: string): string[] {
  const want = new Set<string>();
  for (const raw of (new URLSearchParams(search).get('cls') ?? '').split(',')) {
    const c = canonicalClass(raw);
    if (c) want.add(c);
  }
  return CLASS_ORDER.filter(c => want.has(c));
}

/** The query string with `cls` set (or removed when nothing is selected), keeping every other param. */
export function classesSearch(sel: readonly string[], current = ''): string {
  const q = new URLSearchParams(current);
  q.delete('cls');
  if (sel.length) q.set('cls', sel.join(','));
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Tap a chip: select the class, or drop it. Order stays CLASS_ORDER. */
export function toggleClass(sel: readonly string[], cls: string): string[] {
  const have = sel.includes(cls);
  const want = new Set(have ? sel.filter(c => c !== cls) : [...sel, cls]);
  return CLASS_ORDER.filter(c => want.has(c));
}

/** Is this raider's class one of the selected ones? */
export function inSelectedClass(cls: string | null | undefined, sel: ReadonlySet<string>): boolean {
  const c = canonicalClass(cls);
  return !!c && sel.has(c);
}

/**
 * Is the raider dimmed? Only while something is picked or a class is selected: then a raider stays bright when they are
 * picked by name or belong to a selected class, and everyone else dims. Nothing picked or selected: nobody dims.
 * `hl` holds lower-case names (lib/replayFollow.ts).
 */
export function isDimmed(name: string, cls: string | null | undefined, hl: ReadonlySet<string>, sel: ReadonlySet<string>): boolean {
  if (hl.size === 0 && sel.size === 0) return false;
  return !(hl.has(name.toLowerCase()) || inSelectedClass(cls, sel));
}

// ── Earlier / Later ──────────────────────────────────────────────────────────

type SessionNights = ReadonlyArray<{ sessions: ReadonlyArray<{ from: number }> }>;

/**
 * The recorded session before and after the one starting at `from`, across every night (the night list is newest first and
 * a night's sessions oldest first, so this sorts by start instead of trusting either). `later` is null on the newest
 * session: no Later link there. Either is null when `from` is not in the list.
 */
export function sessionNeighbours(nights: SessionNights | null | undefined, from: number | null): { earlier: number | null; later: number | null } {
  if (!nights || from == null) return { earlier: null, later: null };
  const all = [...new Set(nights.flatMap(n => n.sessions.map(s => s.from)))].sort((a, b) => a - b);
  const i = all.indexOf(from);
  if (i < 0) return { earlier: null, later: null };
  return { earlier: i > 0 ? all[i - 1] : null, later: i + 1 < all.length ? all[i + 1] : null };
}
