// The Rathe Council's spawn-id board: what the raid's Mimics have recorded about each councilman (the guild lead,
// 2026-12-06: "we can't lose the attributions of the position, mez or no mez, tags, etc with spawn ids" ... "capture these
// live to an artifact at the top of the poe B").
//
// The bot keeps the marks (utils/ringMarks.js: memory, written through to bot_kv `ring_marks:<zone>`); the website reads that
// row with the service key and shows it to signed-in members only (app/api/raid/ring-marks/route.ts, the panel on
// /pop/raid). This file is the PURE half, safe in a client bundle: the row shape, the three-hour keep time the bot also
// applies, the ten-minute mez clock, and a sample for a screenshot.
//
// Nothing member-submitted rides out: a mark names no raider (the bot's `by` stays in the bot), and a tag is the in-game
// /tag text on a mob, which the raid already sees on its nameplate.

export const RING_ZONE = 'poearthb';
export const RING_TTL_MS = 3 * 60 * 60 * 1000;
/** A mezzed councilman forgets its hate list after this long mezzed without a break (poearthb/A_Rathe_Councilman.lua, same as the agent). */
export const MEZ_WIPE_S = 600;

export type RingRow = {
  id: number;
  clock: number | null;
  mez: boolean | null;
  tag: string | null;
  seen_at: number;
  mez_since: number | null;
  mez_until: number | null;
};

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The live rows of a bot_kv value `{ marks: [...] }`: reported within the keep time, clock order (unplaced last). Tolerates garbage. */
export function liveRingRows(value: unknown, now: number): RingRow[] {
  const list = value && typeof value === 'object' && Array.isArray((value as { marks?: unknown }).marks) ? (value as { marks: unknown[] }).marks : [];
  const rows: RingRow[] = [];
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const r = m as Record<string, unknown>;
    if (!Number.isInteger(r.id) || !num(r.updated_at) || now - r.updated_at > RING_TTL_MS) continue;
    rows.push({
      id: r.id as number,
      clock: Number.isInteger(r.clock) && (r.clock as number) >= 1 && (r.clock as number) <= 12 ? (r.clock as number) : null,
      mez: r.mez === true ? true : r.mez === false ? false : null,
      tag: typeof r.tag === 'string' && r.tag ? r.tag.slice(0, 32) : null,
      seen_at: num(r.seen_at) ? r.seen_at : (r.updated_at as number),
      mez_since: num(r.mez_since) ? r.mez_since : null,
      mez_until: num(r.mez_until) ? r.mez_until : null,
    });
  }
  return rows.sort((a, b) => (a.clock ?? 99) - (b.clock ?? 99) || a.id - b.id);
}

/** Mezzed right now: a landing whose mez has not run out. */
export const isMezzed = (r: RingRow, now: number): boolean => r.mez_since != null && r.mez_until != null && r.mez_until > now;

/** Seconds left on the ten-minute clock while mezzed (0 = the wipe is due), else null. Counts down from MEZ_WIPE_S at mez_since, as the agent does. */
export function mezLeftSeconds(r: RingRow, now: number): number | null {
  if (!isMezzed(r, now) || r.mez_since == null) return null;
  return Math.max(0, Math.round(MEZ_WIPE_S - (now - r.mez_since) / 1000));
}

/** "m:ss" */
export const clockText = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** "12 s ago", "4 min ago", "1 h 5 min ago" */
export function agoText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ${m % 60} min ago`;
}

/**
 * A sample for a screenshot (/pop/raid?ringfixture=1): real mechanics, invented tags. The mezzable points are clocks
 * 1, 3, 5, 6, 8 and 11 (RatheCouncil.lua POINTS); the other six are the unmezzable type. Spawn ids are small, like Zeal's.
 */
export function ringFixture(now: number): RingRow[] {
  const S = 1000;
  return [
    { id: 37, clock: 12, mez: false, tag: 'Aldenmar-Tank', seen_at: now - 4 * S, mez_since: null, mez_until: null },
    { id: 41, clock: 1, mez: true, tag: null, seen_at: now - 9 * S, mez_since: now - 550 * S, mez_until: now + 38 * S },
    { id: 44, clock: 3, mez: true, tag: 'Corvale-Mez', seen_at: now - 6 * S, mez_since: now - 95 * S, mez_until: now + 55 * S },
    { id: 52, clock: 5, mez: true, tag: null, seen_at: now - 40 * S, mez_since: null, mez_until: null },
    { id: 53, clock: 6, mez: true, tag: null, seen_at: now - 3 * 60 * S, mez_since: now - 640 * S, mez_until: now + 20 * S },
    { id: 58, clock: 7, mez: false, tag: 'Brackwyn-Off', seen_at: now - 2 * S, mez_since: null, mez_until: null },
    { id: 60, clock: 9, mez: false, tag: null, seen_at: now - 11 * 60 * S, mez_since: null, mez_until: null },
    { id: 63, clock: 11, mez: true, tag: null, seen_at: now - 25 * S, mez_since: null, mez_until: null },
  ];
}
