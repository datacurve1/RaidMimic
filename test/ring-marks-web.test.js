// test/ring-marks-web.test.js — the Rathe Council spawn-id panel on /pop/raid (the guild lead, 2026-12-06: "capture these live
// to an artifact at the top of the poe B"). Rows come from the bot's bot_kv row `ring_marks:<zone>` (utils/ringMarks.js).
//
// The pure half (web/lib/ringMarks.ts) runs for real; the route, the loader and the panel are checked for what makes them
// safe: members only, no raider named, the keep time, the refresh, tokens only.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, stripJs } from './_source-slice.js';
import { liveRingRows, isMezzed, mezLeftSeconds, clockText, agoText, ringFixture, RING_ZONE, RING_TTL_MS, MEZ_WIPE_S } from '../web/lib/ringMarks.ts';

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const T0 = Date.parse('2026-12-06T01:30:00Z');
const S = 1000, HOUR = 3600 * 1000;

const stored = (over = {}) => ({ id: 37, clock: 6, mez: true, tag: null, x: 2051, y: 340, seen_at: T0, mez_since: null, mez_until: null, by: 'brackwyn', updated_at: T0, ...over });

describe('liveRingRows', () => {
  it('keeps marks reported within 3 hours, in clock order with unplaced last, and drops the rest', () => {
    const value = { v: 1, marks: [stored({ id: 50, clock: 9 }), stored({ id: 41, clock: null }), stored({ id: 37, clock: 3 }), stored({ id: 9, clock: 1, updated_at: T0 - 4 * HOUR })] };
    expect(liveRingRows(value, T0 + HOUR).map(r => [r.id, r.clock])).toEqual([[37, 3], [50, 9], [41, null]]);
    expect(RING_TTL_MS).toBe(3 * HOUR);
  });

  it('names no raider and carries no position: only what the panel draws', () => {
    const [r] = liveRingRows({ marks: [stored({ tag: 'Aldenmar-Tank' })] }, T0);
    expect(Object.keys(r).sort()).toEqual(['clock', 'id', 'mez', 'mez_since', 'mez_until', 'seen_at', 'tag']);
    expect(JSON.stringify(r)).not.toMatch(/brackwyn/);
  });

  it('tolerates a missing, garbled or empty value', () => {
    for (const v of [null, undefined, 'x', {}, { marks: 'x' }, { marks: [null, 5, { id: 'x' }, { id: 3 }] }]) expect(liveRingRows(v, T0)).toEqual([]);
  });

  it('a clock outside 1..12 or a mez that is not a boolean reads as unknown, never a claim', () => {
    const [r] = liveRingRows({ marks: [stored({ clock: 14, mez: 'yes' })] }, T0);
    expect(r.clock).toBeNull();
    expect(r.mez).toBeNull();
  });
});

describe('the ten-minute mez clock', () => {
  const row = (over) => ({ id: 41, clock: 1, mez: true, tag: null, seen_at: T0, mez_since: T0, mez_until: T0 + 90 * S, ...over });

  it('counts down from 600 s at the start of the run and stops at 0 while the mez is still on', () => {
    expect(MEZ_WIPE_S).toBe(600);
    expect(mezLeftSeconds(row(), T0)).toBe(600);
    expect(mezLeftSeconds(row(), T0 + 60 * S)).toBe(540);
    expect(mezLeftSeconds(row({ mez_until: T0 + 700 * S }), T0 + 650 * S)).toBe(0);
  });

  it('is null when not mezzed: no run, or the mez ran out, or it was ended', () => {
    expect(mezLeftSeconds(row({ mez_since: null, mez_until: null }), T0)).toBeNull();
    expect(mezLeftSeconds(row(), T0 + 91 * S)).toBeNull();
    expect(isMezzed(row({ mez_until: T0 + 20 * S }), T0 + 30 * S)).toBe(false);
  });

  it('formats m:ss and ages', () => {
    expect(clockText(600)).toBe('10:00');
    expect(clockText(65)).toBe('1:05');
    expect(agoText(4000)).toBe('4 s ago');
    expect(agoText(5 * 60 * S)).toBe('5 min ago');
    expect(agoText(65 * 60 * S)).toBe('1 h 5 min ago');
  });
});

describe('the sample (?ringfixture=1)', () => {
  const rows = ringFixture(T0);
  it('follows the real mechanics: mezzable points are 1, 3, 5, 6, 8 and 11, and nothing is mezzed on an unmezzable one', () => {
    const MEZZABLE = new Set([1, 3, 5, 6, 8, 11]);
    for (const r of rows) {
      expect(r.mez).toBe(MEZZABLE.has(r.clock));
      if (r.mez_since != null) expect(r.mez).toBe(true);
    }
    expect(new Set(rows.map(r => r.clock)).size).toBe(rows.length);
    expect(rows.length).toBeLessThanOrEqual(12);
  });
  it('shows a run under a minute, a run mid-way, and one past the wipe', () => {
    const left = rows.map(r => mezLeftSeconds(r, T0));
    expect(left.some(l => l != null && l > 0 && l <= 60)).toBe(true);
    expect(left.some(l => l != null && l > 300)).toBe(true);
    expect(left.some(l => l === 0)).toBe(true);
  });
});

describe('the route, the loader and the panel', () => {
  const route = stripJs(read('web/app/api/raid/ring-marks/route.ts'));
  const loader = stripJs(read('web/app/pop/raid/ringMarksLoad.ts'));
  const panel = stripJs(read('web/app/pop/raid/RatheCouncilPanel.tsx'));
  const tier = stripJs(read('web/app/pop/raid/TierPage.tsx'));
  const page = stripJs(read('web/app/pop/raid/page.tsx'));

  it('the route is members only: 401 signed out, 403 for a non-member, and both come before any read', () => {
    expect(route).toMatch(/status: 401/);
    expect(route).toMatch(/isGuildMember\(user\.id\)/);
    expect(route).toMatch(/status: 403/);
    expect(route.indexOf('status: 403')).toBeLessThan(route.indexOf('loadRingRows('));
    expect(route).toMatch(/force-dynamic/);
  });

  it('the loader reads the guild\'s own bot_kv row for the zone, held for seconds, and a failed read is not "no councilmen"', () => {
    expect(loader).toMatch(/\.from\('bot_kv'\)/);
    expect(loader).toMatch(/\.eq\('guild_id', GUILD_TAG\)\.eq\('key', `ring_marks:\$\{zone\}`\)/);
    expect(loader).toMatch(/HOLD_MS = 5 \* 1000/);
    expect(loader).toMatch(/rows: ok \? liveRingRows\(value, now\) : \[\], ok/);
    expect(loader).not.toMatch(/console\.(error|warn)/);   // an expected outage is a stdout line, not an error line
    expect(RING_ZONE).toBe('poearthb');
  });

  it('the panel refreshes every 10 s, only while the tab is visible, and the sample never fetches', () => {
    expect(panel).toMatch(/REFRESH_MS = 10 \* 1000/);
    expect(panel).toMatch(/if \(document\.hidden\) return;/);
    expect(panel).toMatch(/if \(sample\) return;/);
    expect(panel).toMatch(/\/api\/raid\/ring-marks\?zone=\$\{RING_ZONE\}/);
  });

  it('says what an empty board means, in the guild lead\'s words', () => {
    expect(panel).toMatch(/No councilmen recorded in the last \{RING_TTL_MS \/ 3600000\} hours\./);
  });

  it('draws only from the tokens: no hex, no arbitrary pixel text size, nothing under 11px', () => {
    expect(panel).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(panel).not.toMatch(/text-\[\d+px\]/);
    expect(panel).not.toMatch(/\btext-(\[|xxs)/);
    expect(panel).toMatch(/text-green/);
    expect(panel).toMatch(/text-red/);
    expect(panel).toMatch(/tabular-nums/);
  });

  it('is the first thing under the page title, above the links and the tiers', () => {
    const at = (s) => tier.indexOf(s);
    expect(at('<RatheCouncilPanel')).toBeGreaterThan(at('<h1'));
    expect(at('<RatheCouncilPanel')).toBeLessThan(at('/pop/raid/me'));
    expect(at('<RatheCouncilPanel')).toBeLessThan(at('tiers.map'));
    expect(page).toMatch(/searchParams\?\.ringfixture === '1'/);
  });
});
