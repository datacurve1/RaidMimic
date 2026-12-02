// test/replay-class-filter.test.js: the replay's class chips (pick classes, each with its symbol) and the Earlier / Later
// step between recorded sessions (the guild lead, 2026-12-01). Names are invented.
//
// Mutation-check (by hand): in isDimmed, drop the `inSelectedClass(...)` term and "a selected class stays bright" fails;
// make sessionNeighbours return `later: all[i + 1]` without the bounds test and "the newest session has no Later" fails.
//
// Run: npx vitest run test/replay-class-filter.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, stripJs, ROOT } from './_source-slice.js';
import { CLASS_ORDER, classChips, classesSearch, isDimmed, parseClasses, sessionNeighbours, toggleClass } from '../web/lib/replayClasses.ts';
import { CLASS_GLYPH, BADGE_MIN_GAP, classGlyph } from '../web/lib/raiderBadge.ts';
import { CLASS_COLORS } from '../web/lib/spectator.ts';

const R = (name, cls) => ({ name, cls });

describe('class chips', () => {
  const raid = [R('Aldenmar', 'Cleric'), R('Brackwyn', 'clr'), R('Corvale', 'Bard'), R('Rethlan', 'Warrior'), R('Zarrin', null), R('Nyssara', 'Cleric')];
  it('one chip per class present, in the fixed order, with a head count, symbol and class colour', () => {
    const chips = classChips(raid);
    expect(chips.map(c => c.cls)).toEqual(['Warrior', 'Cleric', 'Bard']);
    expect(chips.find(c => c.cls === 'Cleric')?.count).toBe(3);   // "clr" is a Cleric too
    for (const c of chips) {
      expect(c.glyph).toBe(CLASS_GLYPH[c.cls] + '︎');   // the text-drawing selector keeps ☠ ☯ ♞ from turning into colour emoji
      expect(c.color).toBe(CLASS_COLORS[c.cls]);
    }
    expect(chips.map(c => c.abbr)).toEqual(['WAR', 'CLR', 'BRD']);
  });
  it('no raiders, or none with a known class, is no chips', () => {
    expect(classChips([])).toEqual([]);
    expect(classChips([R('Zarrin', null), R('Kelbrin', 'Mystery')])).toEqual([]);
  });
  it('the order covers every class exactly once', () => {
    expect([...CLASS_ORDER].sort()).toEqual(Object.keys(CLASS_GLYPH).sort());
  });
  it('the side list symbol is the class symbol, ? when not known', () => {
    expect(classGlyph('Shaman')).toBe(CLASS_GLYPH['Shaman'] + '︎');
    expect(classGlyph('shd')).toBe(CLASS_GLYPH['Shadow Knight'] + '︎');
    expect(classGlyph(null)).toBe('?');
  });
});

describe('selection and the URL', () => {
  it('toggles on and off and keeps the chip order', () => {
    expect(toggleClass([], 'Bard')).toEqual(['Bard']);
    expect(toggleClass(['Bard'], 'Cleric')).toEqual(['Cleric', 'Bard']);
    expect(toggleClass(['Cleric', 'Bard'], 'Cleric')).toEqual(['Bard']);
  });
  it('round-trips through ?cls= and keeps unrelated params', () => {
    const s = classesSearch(['Cleric', 'Bard'], '?session=123&hl=Aldenmar');
    expect(parseClasses(s)).toEqual(['Cleric', 'Bard']);
    expect(new URLSearchParams(s).get('hl')).toBe('Aldenmar');
    expect(new URLSearchParams(s).get('session')).toBe('123');
    expect(classesSearch([], s)).not.toMatch(/cls/);
    expect(classesSearch([], '')).toBe('');
  });
  it('ignores what is not a class, accepts any spelling, and drops repeats', () => {
    expect(parseClasses('?cls=Bard,bogus,,clr,Bard')).toEqual(['Cleric', 'Bard']);
    expect(parseClasses('')).toEqual([]);
  });
});

describe('who dims', () => {
  const none = new Set();
  it('nobody dims with nothing picked or selected', () => {
    expect(isDimmed('Aldenmar', 'Cleric', none, none)).toBe(false);
  });
  it('a selected class stays bright and everyone else dims', () => {
    const sel = new Set(['Cleric']);
    expect(isDimmed('Aldenmar', 'Cleric', none, sel)).toBe(false);
    expect(isDimmed('Brackwyn', 'clr', none, sel)).toBe(false);
    expect(isDimmed('Corvale', 'Bard', none, sel)).toBe(true);
    expect(isDimmed('Zarrin', null, none, sel)).toBe(true);
  });
  it('a pick (lower-case names) stays bright beside a selected class; with only picks it is the old rule', () => {
    const hl = new Set(['corvale']);
    expect(isDimmed('Corvale', 'Bard', hl, new Set(['Cleric']))).toBe(false);
    expect(isDimmed('Aldenmar', 'Cleric', hl, new Set(['Cleric']))).toBe(false);
    expect(isDimmed('Rethlan', 'Warrior', hl, new Set(['Cleric']))).toBe(true);
    expect(isDimmed('Rethlan', 'Warrior', hl, none)).toBe(true);
    expect(isDimmed('Corvale', 'Bard', hl, none)).toBe(false);
  });
});

describe('Earlier / Later', () => {
  // The night list is newest first and a night's sessions oldest first, as the route sends them.
  const nights = [
    { sessions: [{ from: 500 }, { from: 700 }] },
    { sessions: [{ from: 100 }, { from: 300 }] },
  ];
  it('steps through every session, across nights, oldest to newest', () => {
    expect(sessionNeighbours(nights, 500)).toEqual({ earlier: 300, later: 700 });
    expect(sessionNeighbours(nights, 300)).toEqual({ earlier: 100, later: 500 });
  });
  it('the newest session has no Later and the oldest has no Earlier', () => {
    expect(sessionNeighbours(nights, 700)).toEqual({ earlier: 500, later: null });
    expect(sessionNeighbours(nights, 100)).toEqual({ earlier: null, later: 300 });
  });
  it('one session, no list, or an unknown session: no links', () => {
    expect(sessionNeighbours([{ sessions: [{ from: 1 }] }], 1)).toEqual({ earlier: null, later: null });
    expect(sessionNeighbours(null, 1)).toEqual({ earlier: null, later: null });
    expect(sessionNeighbours(nights, 999)).toEqual({ earlier: null, later: null });
    expect(sessionNeighbours(nights, null)).toEqual({ earlier: null, later: null });
  });
});

describe('the board wires them in', () => {
  const BOARD = stripJs(readSource(path.join(ROOT, 'web', 'app', 'spectator', 'replay', 'ReplayBoard.tsx')));
  it('dims through isDimmed with the class set, keeps ?cls= in the URL, and shows Earlier / Later only off a bounded window', () => {
    expect(BOARD).toMatch(/isDimmed\(r\.name, r\.cls, hl, o\.cls\) \? 0\.3 : 1/);
    expect(BOARD).toMatch(/classesSearch\(classSel, window\.location\.search\)/);
    expect(BOARD).toMatch(/\{!bounded && \(steps\.earlier != null \|\| steps\.later != null\) && \(/);
    expect(BOARD).toMatch(/steps\.later != null\s*\?[^]*?Later →/);
  });
  it('the pill is wider than the old one and the gap follows it', () => {
    expect(BADGE_MIN_GAP).toBeGreaterThanOrEqual(30);
  });
});
