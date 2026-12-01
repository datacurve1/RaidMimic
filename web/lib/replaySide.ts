// /spectator/replay: the side list ("In zone (N)"). The pure parts, so the board and the tests share one copy.
//
// The group number is the raid group the recorder stored per raider (raid_track_minutes `who[2]`, from the roster's
// group_num). Zeal numbers groups 1-12; 0 and a missing value both mean "not known", and the list shows "—" for them,
// never a guessed number.

export type SideRaider = { name: string; cls: string | null; group: number | null };
export type SideMode = 'list' | 'groups';
export type SideSection = { label: string | null; raiders: SideRaider[] };

/** The raid group number, or null when it is not known (missing, 0, or outside 1-12). */
export const groupOf = (g: number | null | undefined): number | null =>
  typeof g === 'number' && Number.isInteger(g) && g >= 1 && g <= 12 ? g : null;

/** "G3", or "—" when the group is not known. */
export const groupTag = (g: number | null | undefined): string => {
  const n = groupOf(g);
  return n === null ? '—' : `G${n}`;
};

const byName = (a: SideRaider, b: SideRaider) => a.name.localeCompare(b.name);
const byGroupThenName = (a: SideRaider, b: SideRaider) => {
  const ga = groupOf(a.group), gb = groupOf(b.group);
  if (ga !== gb) return ga === null ? 1 : gb === null ? -1 : ga - gb;   // unknown groups last
  return byName(a, b);
};

/**
 * List: one section, everyone A-Z. Groups: one section per raid group ("Group 1", "Group 2"…) in number order, raiders
 * A-Z inside, and raiders with no known group last under "No group".
 */
export function buildSide(raiders: readonly SideRaider[], mode: SideMode): SideSection[] {
  if (!raiders.length) return [];
  if (mode === 'list') return [{ label: null, raiders: [...raiders].sort(byName) }];
  const out: SideSection[] = [];
  for (const r of [...raiders].sort(byGroupThenName)) {
    const g = groupOf(r.group);
    const label = g === null ? 'No group' : `Group ${g}`;
    const last = out[out.length - 1];
    if (last && last.label === label) last.raiders.push(r); else out.push({ label, raiders: [r] });
  }
  return out;
}

/** A string that changes when what the list shows changes: lets the board skip a re-render while nothing moved. */
export const sideKey = (raiders: readonly SideRaider[]): string =>
  raiders.map(r => `${r.name}|${r.cls ?? ''}|${groupOf(r.group) ?? ''}`).sort().join(';');
