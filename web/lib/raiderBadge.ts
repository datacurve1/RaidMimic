// The replay map's raider badge (the guild lead, 2026-12-01: "for raid replay online we can do class symbols and initial on top
// if not displaying full name"). A raider whose full name is not shown (only the hovered and the picked ones get a name tag)
// is drawn as a small pill in their class colour carrying the class symbol and the first letter of their name, instead of a
// bare dot. Where raiders stand too close for pills to be read (a stacked raid), the plain dots stay: BADGE_MIN_GAP.
import { canonicalClass } from './spectator';

// One plain Unicode symbol per class (Segoe UI Symbol on Windows, the system symbol fonts elsewhere), never an emoji: emoji
// draw in their own colours and sizes on a canvas and would fight the class colour.
export const CLASS_GLYPH: Record<string, string> = {
  'Warrior': '⚔', 'Paladin': '✠', 'Shadow Knight': '☠', 'Ranger': '➶', 'Druid': '❦', 'Monk': '☯', 'Bard': '♪',
  'Rogue': '†', 'Shaman': '☽', 'Necromancer': '⚰', 'Wizard': '✦', 'Magician': '✺', 'Enchanter': '◈',
  'Beastlord': '♞', 'Cleric': '✚',
};
export const BADGE_MIN_GAP = 22;     // px between two raiders' centres below which both keep plain dots
export const BADGE_FONT = '600 11px "Cascadia Code", Consolas, ui-monospace, monospace';
const BADGE_H = 15;

/** The badge's text: class symbol (or '?') then the name's first letter, upper case. */
export function badgeText(name: string, cls: string | null | undefined): string {
  const c = canonicalClass(cls);
  const glyph = c ? CLASS_GLYPH[c] : '?';
  const initial = (String(name || '').trim().charAt(0) || '?').toUpperCase();
  return glyph + initial;
}

/** Which of the points are too close to another to carry a badge (their indexes). O(n²); a raid is under 80 people. */
export function crowded(points: ReadonlyArray<{ px: number; py: number }>, gap = BADGE_MIN_GAP): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (Math.hypot(points[i].px - points[j].px, points[i].py - points[j].py) < gap) { out.add(i); out.add(j); }
    }
  }
  return out;
}

/** Draw the pill centred on (px, py): class colour, a dark outline, dark text. Leaves fillStyle/strokeStyle/font changed. */
export function drawBadge(ctx: CanvasRenderingContext2D, px: number, py: number, text: string, color: string, outline: string) {
  ctx.font = BADGE_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = Math.max(BADGE_H, ctx.measureText(text).width + 8), h = BADGE_H, x = px - w / 2, y = py - h / 2, r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = outline;
  ctx.fillText(text, px, py + 0.5);
  ctx.textAlign = 'start';
}
