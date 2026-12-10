// Command Center: raiders inside the boss's Area Rampage (the guild lead, 2026-12-09: "raiders in aoe rampage range. put
// non-tanks in red, collapsed view as a count"), and the engaged-boss card folding ("boss debuffs needs a collapsible view").
// Runs the agent's real _ccAeRange and the overlay's real aeRangeHtml / engagedHtml. Names are invented.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, ROOT, sliceBlock } from './_source-slice.js';

const agent = readSource(path.join(ROOT, 'packages', 'wolfpack-logsync', 'index.js'));
const cmd = readSource(path.join(ROOT, 'apps', 'mimic', 'command.html'));

const T0 = 1_765_000_000_000;
const fnSrc = sliceBlock(agent, "const AE_TANK_CLASSES = new Set(",
  '  out.raiders.sort((a, b) => ((b.me ? 1 : 0) - (a.me ? 1 : 0)) || (a.tank - b.tank) || (a.dist - b.dist) || a.name.localeCompare(b.name));\n  return out;\n}');

// Pipe locations are in Zeal's order (y, x); _mapPos swaps them into the server frame, as the agent does.
function build({ st, ae = { radius_still: 20 }, raid = null, shared = null }) {
  const env = {
    _zealState: { Aldenmar: st },
    _mapAeRampage: () => ({ ae }),
    _mapPos: (loc) => loc && Number.isFinite(Number(loc.x)) ? { x: Number(loc.y), y: Number(loc.x), z: Number(loc.z) || 0 } : null,
    _mapZoneShort: () => 'potimeb',
    _mapRaidPosFor: () => shared,
    _mapSync: { targets: {} },
    _lastRaidPipe: raid,
    _mapDist2: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
    normalizeClass: (c) => c,
    _engagedKey: (n) => String(n || '').toLowerCase().replace(/^#/, '').replace(/_/g, ' ').trim(),
    MAP_CORPSE_RE: /[`'’]s\s+corpse\d*$/i,
  };
  // eslint-disable-next-line no-new-func
  return new Function(...Object.keys(env), fnSrc + '\nreturn _ccAeRange;')(...Object.values(env));
}
const at = (x, y) => ({ x: y, y: x, z: 0 });   // server (x, y) written in pipe order

describe('_ccAeRange', () => {
  const boss = { name: 'Quarm', tank: { name: 'Brackwyn' } };
  const st = { zone: 223, loc: at(10, 0), target_name: 'Quarm', target_type: 1, target_id: 9, target_loc: at(0, 0),
    group_members: [{ name: 'Corvale', class: 'Cleric', loc: at(0, 19) }] };
  const raid = { at: T0, members: [
    { name: 'Brackwyn', class: 'Warrior', loc_x: 0, loc_y: 5, loc_z: 0 },
    { name: 'Rethlan', class: 'Rogue', loc_x: 0, loc_y: 30, loc_z: 0 },
    { name: 'Nyssara', class: 'Paladin', loc_x: 12, loc_y: 0, loc_z: 0 },
    { name: 'Zarrin', class: 'Wizard', loc_x: null, loc_y: null, loc_z: null },
  ] };

  it('marks your own row, and puts it first even when a non-tank stands nearer', () => {
    // You 15 out (a non-tank); Corvale 5 out. Without the mark Corvale would lead.
    const s2 = { ...st, loc: at(15, 0), group_members: [{ name: 'Corvale', class: 'Cleric', loc: at(0, 5) }] };
    const out = build({ st: s2 })('Aldenmar', boss, T0);
    expect(out.raiders.map(r => r.name)).toEqual(['Aldenmar', 'Corvale']);
    expect(out.raiders[0].me).toBe(true);
    expect(out.raiders[1].me).toBeUndefined();
  });
  it('carries no mark for you when you are outside the reach', () => {
    const s2 = { ...st, loc: at(40, 0) };
    expect(build({ st: s2, raid })('Aldenmar', boss, T0).raiders.some(r => r.me)).toBe(false);
  });

  it('lists who is inside the standing reach, non-tanks first, nearest first', () => {
    const out = build({ st, raid })('Aldenmar', boss, T0);
    expect(out.placed).toBe(true);
    expect(out.raiders.map(r => r.name)).toEqual(['Aldenmar', 'Corvale', 'Brackwyn', 'Nyssara']);
    expect(out.raiders.map(r => r.tank)).toEqual([false, false, true, true]);
    expect(out.raiders.find(r => r.name === 'Corvale').dist).toBe(19);
  });

  it('compares the plain distance with the reach (the bot has already taken the avoidance off): 20 is in, 20.1 is out', () => {
    const at20 = { ...st, group_members: [{ name: 'Corvale', class: 'Cleric', loc: at(0, 20) }] };
    expect(build({ st: at20 })('Aldenmar', boss, T0).raiders.map(r => r.name)).toContain('Corvale');
    const past = { ...st, group_members: [{ name: 'Corvale', class: 'Cleric', loc: at(0, 20.1) }] };
    expect(build({ st: past })('Aldenmar', boss, T0).raiders.map(r => r.name)).not.toContain('Corvale');
  });

  it('marks the engaged card\'s tank as a tank whatever the class', () => {
    const out = build({ st, raid })('Aldenmar', { name: 'Quarm', tank: { name: 'Aldenmar' } }, T0);
    expect(out.raiders.find(r => r.name === 'Aldenmar').tank).toBe(true);
  });

  it('is null for a mob without Area Rampage, and with no mob at all', () => {
    expect(build({ st, ae: null })('Aldenmar', boss, T0)).toBeNull();
    expect(build({ st: { ...st, target_name: null } })('Aldenmar', null, T0)).toBeNull();
    expect(build({ st: { ...st, target_name: "Quarm's corpse" } })('Aldenmar', null, T0)).toBeNull();
  });

  it('uses the raid\'s reading of the boss when you are not targeting it, and says so when nobody can place it', () => {
    const s2 = { ...st, target_name: 'a time vortex', target_loc: at(500, 500) };
    expect(build({ st: s2, shared: { x: 0, y: 0, z: 0 } })('Aldenmar', boss, T0).raiders.length).toBe(2);
    const none = build({ st: s2, shared: null })('Aldenmar', boss, T0);
    expect(none).toMatchObject({ name: 'Quarm', placed: false, raiders: [] });
  });

  it('skips a stale raid roster and members with no position', () => {
    const out = build({ st, raid: { ...raid, at: T0 - 25_000 } })('Aldenmar', boss, T0);
    expect(out.raiders.map(r => r.name)).toEqual(['Aldenmar', 'Corvale']);
  });
});

describe('the Map\'s melee band (meleeBand)', () => {
  const MAP = readSource(path.join(ROOT, 'apps', 'mimic', 'map.html'));
  // eslint-disable-next-line no-new-func
  const { meleeBand, targetReach, blindCue } = new Function(sliceBlock(MAP, '// ── pure helpers', '// ── end pure helpers ──')
    + '\nreturn { meleeBand, targetReach, blindCue };')();
  // Recuso from utils/aeRampage.js (bot 4.1.37): Area Rampage 12.17 standing, players hit from 18.42.
  const t = (o = {}) => ({ name: 'a recuso degenerate', type: 1, hp_pct: 80,
    ae_rampage: { radius_still: 12.17, radius_moving: 10.17, chance: 5, targets: null, damage_pct: 100, avoid: 10 },
    reach: { radius: 14.4, melee: 22.17, melee_moving: 20.17, player_melee: 18.42, z_offset: 7.5 }, ...o });

  it('runs from the Area Rampage reach out to where a player still hits', () => {
    expect(meleeBand(t())).toMatchObject({ ri: 12.17, ro: 18.42, label: 'melee, no AE · 12.2–18.4' });
  });
  it('is not drawn from an older bot (no avoidance rule, or no player reach), nor without Area Rampage', () => {
    expect(meleeBand(t({ ae_rampage: { radius_still: 16.55, radius_moving: 14.55 } }))).toBeNull();
    expect(meleeBand(t({ reach: { radius: 14.4, melee: 16.55, melee_moving: 14.55 } }))).toBeNull();
    expect(meleeBand(t({ ae_rampage: null }))).toBeNull();
  });
  it('blind mode\'s "too far" uses how far YOU hit it (player_melee), not how far it hits you', () => {
    expect(targetReach(t()).hit).toBe(18.42);
    const me = { x: 0, y: 20 }, mob = { ...t(), x: 0, y: 0 };   // 20 out: inside its 22.17, outside your 18.42
    expect(blindCue(me, null, mob, targetReach(mob), null).kind).toBe(blindCue(me, null, mob, { melee: 18.42 }, null).kind);
    expect(blindCue(me, null, mob, targetReach(mob), null).kind).not.toBe(blindCue(me, null, mob, { melee: 22.17 }, null).kind);
  });
  it('is not drawn when there is no ring, for a player, or a corpse', () => {
    expect(meleeBand(t({ reach: { radius: 14.4, melee: 22, player_melee: 12 } }))).toBeNull();
    expect(meleeBand(t({ type: 0 }))).toBeNull();
    expect(meleeBand(t({ name: "a recuso degenerate's corpse" }))).toBeNull();
  });
});

describe('the overlay cards', () => {
  const stubs = "var esc = function(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;'); };"
    + "var hpClass = function(){ return ''; };";
  const helpers = sliceBlock(cmd, '  function _isCollapsed(key){', "         + (col ? '▸' : '▾') + ' ' + esc(label) + cnt + '</span>';\n  }");
  const cards = sliceBlock(cmd, '  function engClockState(endMs, nowMs){', '  function paintEngClocks(){');
  const load = (collapsed) => {
    // eslint-disable-next-line no-new-func
    return new Function(stubs + 'var _collapsedSections = ' + JSON.stringify(collapsed) + ';' + helpers
      + cards.replace(/ {2}function paintEngClocks\(\)\{$/, '') + '\nreturn { engagedHtml, aeRangeHtml };')();
  };
  const a = { name: 'Quarm', radius: 21.4, placed: true, raiders: [
    { name: 'Corvale', class: 'Cleric', dist: 12, tank: false },
    { name: 'Brackwyn', class: 'Warrior', dist: 6, tank: true }] };

  it('highlights your own row and puts a YOU chip on the head, open or folded', () => {
    const mine = { ...a, raiders: [{ name: 'Aldenmar', class: 'Wizard', dist: 9, tank: false, me: true }, ...a.raiders] };
    const open = load({}).aeRangeHtml(mine);
    expect(open).toMatch(/class="row hot me"><span class="nm">Aldenmar/);
    expect(open).toContain('<span class="aer-n da-chip up">YOU</span>');
    expect(load({ aerange: true }).aeRangeHtml(mine)).toContain('<span class="aer-n da-chip up">YOU</span>');
    expect(load({}).aeRangeHtml(a)).not.toContain('YOU');
  });

  it('draws non-tanks red and tanks plain, with the reach', () => {
    const h = load({}).aeRangeHtml(a);
    expect(h).toMatch(/class="row hot"><span class="nm">Corvale/);
    expect(h).toMatch(/class="row"><span class="nm">Brackwyn/);
    expect(h).toContain('1 non-tank');
    expect(h).toContain('reach 21');
  });

  it('folds to the head with the count and the red chip only', () => {
    const h = load({ aerange: true }).aeRangeHtml(a);
    expect(h).toContain('AE rampage · Quarm (2)');
    expect(h).toContain('1 non-tank');
    expect(h).not.toContain('Corvale');
  });

  it('says when the boss cannot be placed, and escapes names', () => {
    expect(load({}).aeRangeHtml({ name: 'Quarm', radius: 20, placed: false, raiders: [] })).toContain('Boss position unknown');
    expect(load({}).aeRangeHtml({ ...a, raiders: [{ name: '<b>x</b>', dist: 3, tank: false }] })).toContain('&lt;b&gt;x');
  });

  const eng = { name: 'Quarm', hp: 63, hp_age_s: null, tank: { name: 'Brackwyn', age_s: 2 }, ramp: null, slow_seen: true,
    debuffs: [{ name: "Turgur's Insects", kind: 'slow', end_ms: T0 + 72_000 }, { name: 'Malosinia', kind: null, end_ms: T0 }] };
  // The debuffs under the boss fold (folded by default); the card's head, HP and tank line always show. Dates are from now
  // because the folded line picks the strongest slow still running.
  const now = Date.now();
  const engS = (deb, o = {}) => ({ ...eng, debuffs: deb, ...o });
  const turgur = (o = {}) => ({ name: "Turgur's Insects", kind: 'slow', end_ms: now + 72_000, pct: 75, actual: 75, ...o });
  const malo = { name: 'Malosinia', kind: null, end_ms: now + 140_000 };
  const tash = { name: 'Tashania', kind: null, end_ms: now + 9_000 };

  it('starts folded: the slow lands for 57% of its 75% on a boss with 25 slow mitigation, its clock, and (+2 more)', () => {
    const h = load({ engdebuffs: true }).engagedHtml(engS([turgur({ actual: 57 }), malo, tash]));
    expect(h).toContain('Engaged · Quarm');
    expect(h).toContain('Tank <b>Brackwyn</b>');
    expect(h).toContain('Slow <b>57%</b> of 75% <span class="da-chip up" data-eng-end="' + (now + 72_000) + '"></span>');
    expect(h).toContain('(+2 more)');
    expect(h).not.toContain('Malosinia');
  });
  it('a slow that lands whole shows just its %; open, every debuff is listed', () => {
    expect(load({ engdebuffs: true }).engagedHtml(engS([turgur(), malo]))).toMatch(/Slow <b>75%<\/b> <span/);
    const open = load({ engdebuffs: false }).engagedHtml(engS([turgur(), malo]));
    expect(open).toContain('Malosinia');
    expect(open).toContain('▾');
  });
  it('picks the strongest slow still running, and says when there is none', () => {
    const old = turgur({ name: 'Drowsy', pct: 35, actual: 35, end_ms: now - 5_000 });
    expect(load({ engdebuffs: true }).engagedHtml(engS([old, turgur({ actual: 57 }), malo]))).toContain('Slow <b>57%</b>');
    expect(load({ engdebuffs: true }).engagedHtml(engS([malo, tash], { slow_seen: false }))).toContain('No slow seen <span class="cls">(+2 more)</span>');
    expect(load({ engdebuffs: true }).engagedHtml(engS([turgur({ pct: undefined, actual: undefined })]))).toContain("Slow Turgur's Insects");
  });
  it('is folded on first run, before anyone has clicked it', () => {
    const seed = sliceBlock(cmd, '  var _collapsedSections = {};', "_collapsedSections.engdebuffs = true;");
    // eslint-disable-next-line no-new-func
    const c = new Function('localStorage', seed + '\nreturn _collapsedSections;')({ getItem: () => null });
    expect(c.engdebuffs).toBe(true);
    // eslint-disable-next-line no-new-func
    const kept = new Function('localStorage', seed + '\nreturn _collapsedSections;')({ getItem: () => '{"engdebuffs":false}' });
    expect(kept.engdebuffs).toBe(false);
  });
});

describe('_ccEngagedSlows (how hard the slow lands)', () => {
  const src = sliceBlock(agent, 'function _ccEngagedSlows(engaged, character) {', '  return Object.assign({}, engaged, { debuffs, slow_mitigation: mit });\n}');
  const run = (mit, eng) => {
    const env = {
      _zealState: { Aldenmar: { zone: 223 } },
      _mobInfoByName: new Map(mit === undefined ? [] : [['quarm|223', { at: Date.now(), mob: { slow_mitigation: mit } }]]),
      _mobInfoCacheKey: (n, z) => String(n).toLowerCase() + '|' + z,
      MOB_INFO_TTL_MS: 6 * 3600_000,
      fetchMobInfo: () => {},
      _slowMagnitude: (n) => ({ "turgur's insects": 75, 'drowsy': 35 })[String(n).toLowerCase()] || 0,
    };
    // eslint-disable-next-line no-new-func
    return new Function(...Object.keys(env), src + '\nreturn _ccEngagedSlows;')(...Object.values(env))(eng, 'Aldenmar');
  };
  const eng = { name: 'Quarm', debuffs: [{ name: "Turgur's Insects", kind: 'slow', end_ms: 1 }, { name: 'Malosinia', kind: null, end_ms: 2 }] };

  it('takes the mitigation off the way the server does, in whole numbers', () => {
    expect(run(25, eng).debuffs[0]).toMatchObject({ pct: 75, actual: 57 });   // 75 - trunc(18.75)
    expect(run(80, eng).debuffs[0]).toMatchObject({ pct: 75, actual: 15 });
    expect(run(0, eng).debuffs[0]).toMatchObject({ pct: 75, actual: 75 });
  });
  it('leaves actual unknown until the boss\'s mob info arrives, and touches only slows', () => {
    const out = run(undefined, eng);
    expect(out.debuffs[0]).toMatchObject({ pct: 75, actual: null });
    expect(out.debuffs[1]).toEqual(eng.debuffs[1]);
    expect(eng.debuffs[0].pct).toBeUndefined();   // a copy
  });
});
