// test/replay-raider-badge.test.js — the raid replay's raider badges (the guild lead, 2026-12-01: "for raid replay online we can do
// class symbols and initial on top if not displaying full name"). A raider with no name tag (not picked, not hovered) and room
// around them is a pill in their class colour with the class symbol and their initial; raiders stacked closer than
// BADGE_MIN_GAP keep plain dots.
//
// Mutation-check (by hand): drop the `!tight.has(i)` from ReplayBoard's badged test and the board assertion fails; make crowded()
// compare with `>` and "two raiders shoulder to shoulder" fails.
//
// Run: npx vitest run test/replay-raider-badge.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, stripJs, ROOT } from './_source-slice.js';
import { CLASS_GLYPH, BADGE_MIN_GAP, badgeText, crowded } from '../web/lib/raiderBadge.ts';
import { CLASS_COLORS } from '../web/lib/spectator.ts';

const BOARD = stripJs(readSource(path.join(ROOT, 'web', 'app', 'spectator', 'replay', 'ReplayBoard.tsx')));

describe('badge text', () => {
  it('every class has its own symbol, none an emoji', () => {
    expect(Object.keys(CLASS_GLYPH).sort()).toEqual(Object.keys(CLASS_COLORS).sort());
    expect(new Set(Object.values(CLASS_GLYPH)).size).toBe(15);
    for (const g of Object.values(CLASS_GLYPH)) expect(g).not.toMatch(/\p{Extended_Pictographic}️|[\u{1F000}-\u{1FFFF}]/u);
  });
  it('is the class symbol and the upper-case initial; any spelling of the class; ? when unknown', () => {
    expect(badgeText('aldenmar', 'Cleric')).toBe('✚A');
    expect(badgeText('Brackwyn', 'shd')).toBe('☠B');
    expect(badgeText('Corvale', 'shadowknight')).toBe('☠C');
    expect(badgeText('Rethlan', null)).toBe('?R');
    expect(badgeText('', 'Bard')).toBe('♪?');
  });
});

describe('crowded: who keeps a plain dot', () => {
  it('two raiders shoulder to shoulder both keep dots; one with room gets a badge', () => {
    const pts = [{ px: 100, py: 100 }, { px: 100 + BADGE_MIN_GAP - 1, py: 100 }, { px: 300, py: 300 }];
    expect([...crowded(pts)].sort()).toEqual([0, 1]);
    expect(crowded([{ px: 0, py: 0 }, { px: BADGE_MIN_GAP, py: 0 }]).size).toBe(0);
    expect(crowded([]).size).toBe(0);
  });
});

describe('ReplayBoard draws them', () => {
  it('badges only the raiders with no name tag and room around them; the rest keep the dot', () => {
    expect(BOARD).toMatch(/const tight = crowded\(placed\.map\(\(\{ x, y \}\) => \(\{ px: sx\(x\), py: sy\(y\) \}\)\)\);/);
    expect(BOARD).toMatch(/const badged = !pick && r\.name !== p\.hover && !tight\.has\(i\);/);
    expect(BOARD).toMatch(/if \(badged\) \{\s*drawBadge\(ctx, px, py, badgeText\(r\.name, r\.cls\), color, BG\);\s*\} else \{/);
  });
});
