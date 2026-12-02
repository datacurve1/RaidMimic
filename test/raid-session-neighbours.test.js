// test/raid-session-neighbours.test.js — "← Earlier" and "Later →" at the bottom of a raid session review (the guild lead,
// 2026-12-01: "an '<-- Earlier' [at] the bottom, and Later --> to the right when we're not at current"). The page looks up the
// recorded session just before and just after its window (neighbourSession: the nearest recorded minute outside the window,
// then that minute's night split into sessions as the picker splits them). Later is absent on the newest session.
//
// The lookup reads the database, so this pins the wiring; the session split itself is summarizeNights, tested elsewhere.
//
// Run: npx vitest run test/raid-session-neighbours.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, ROOT } from './_source-slice.js';

const PAGE = stripJs(readSource(path.join(ROOT, 'web', 'app', 'raid', 'session', 'page.tsx')));

describe('raid session review: Earlier / Later', () => {
  it('finds the nearest recorded minute outside the window, in the right direction, one row each', () => {
    const f = sliceBlock(PAGE, 'async function neighbourSession(', '\n}\n');
    expect(f).toMatch(/\.lt\('minute_at', new Date\(win\.fromMs\)\.toISOString\(\)\)\.order\('minute_at', \{ ascending: false \}\)\.limit\(1\)/);
    expect(f).toMatch(/\.gt\('minute_at', new Date\(win\.toMs\)\.toISOString\(\)\)\.order\('minute_at', \{ ascending: true \}\)\.limit\(1\)/);
    expect(f).toMatch(/\.eq\('night_key', hit\.night_key\)/);
    expect(f).toMatch(/summarizeNights\(rows, cuts\)/);
  });
  it('both are looked up beside the review, and a failed lookup just hides the link', () => {
    expect(PAGE).toMatch(/neighbourSession\(win, 'prev'\)\.catch\(\(\) => null\),\s*neighbourSession\(win, 'next'\)\.catch\(\(\) => null\),/);
  });
  it('Earlier sits bottom-left and Later bottom-right; a missing one leaves a spacer, so Later never slides left', () => {
    expect(PAGE).toMatch(/<nav aria-label="Other sessions" className="mt-4 flex items-center justify-between/);
    expect(PAGE).toMatch(/\{earlier\s*\? <Link href=\{earlier\.href\}[^>]*>&larr; Earlier<\/Link>\s*: <span \/>\}/);
    expect(PAGE).toMatch(/\{later\s*\? <Link href=\{later\.href\}[^>]*>Later &rarr;<\/Link>\s*: <span \/>\}/);
  });
});
