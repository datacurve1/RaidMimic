// test/rathe-mez-timer.test.js — the Rathe Council's ten-minute mez clock.
//
// The guild lead, 2026-12-04: "We need countdowns for the 10 minute timer then, so we can refresh and do a bit of damage then
// remez." poearthb/A_Rathe_Councilman.lua (SecretsOTheP/quests 572bc06, lines 136-165): a mezzed councilman's "ten_min" timer starts
// at the FIRST moment of the continuous mez and stops the moment it is not mezzed; still mezzed at 600 s it wipes its hate list. A
// refresh does not reset it; the mez has to end (expire, or a damage break: "<mob> is no longer mezzed. (<attacker> - melee)") first.
//
// Behaviour, not text: the real ring/mez-run functions from the agent and the real mezChip / ringMezHtml from both overlays.
// Times are passed in, so nothing here depends on the clock. Ids are small, like Zeal's.
//
// Run: npx vitest run test/rathe-mez-timer.test.js

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readSource, AGENT_INDEX, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const agent = readSource(AGENT_INDEX);
const mobinfo = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'mobinfo.html'), 'utf8');
const extarget = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'extarget.html'), 'utf8');

const NAME = 'A Rathe Councilman';
const ZONE = 'poearthb';
const T0 = Date.UTC(2026, 11, 6, 1, 30, 0);   // a Sunday raid night, UTC
const S = 1000;
const LINE = (who, how = 'melee') => `[Sun Dec 06 20:41:02 2026] ${NAME} is no longer mezzed. (${who} - ${how})`;

let R, pushed, own, shared, zeal;

function load() {
  pushed = [];
  own = new Set(['corvale']);
  shared = { rows: [], pulledAt: 0 };
  zeal = {
    Aldenmar: { zone: 222, target_id: 37, target_name: NAME },
    Brackwyn: { zone: 222, target_id: 41, target_name: NAME },
  };
  const ring = sliceBlock(agent, 'const RING_ENCOUNTERS = [', '\n// ── Live character state → bot');
  const swap = sliceBlock(agent, 'function _mapServerXY(loc) {', '\n}\n');
  const harness = `
    const _zealState = H.zeal;
    const _mapSync = { targets: { poearthb: H.shared } };
    function _mapNormName(n){ return String(n == null ? '' : n).toLowerCase().replace(/_/g, ' ').trim(); }
    function _mapZoneShort(z){ return Number(z) === 222 ? 'poearthb' : (Number(z) === 71 ? 'airplane' : null); }
    function _mapRaidPosFor(){ return null; }
    function _isMezSpell(n){ return /enthrall|mesmerize|dazzle|entrance/i.test(String(n)); }
    function _isOwnCharacterName(n){ return H.own.has(String(n).toLowerCase()); }
    function _pushOverlay(o){ H.pushed.push(o); return true; }
    const _targetBuffsByName = new Map();
    function fetchTargetBuffs(){}
    function _relayCacheKey(n, c){ return String(n) + '|' + String(c); }
    function _sanitizeRemoteBuffs(b){ return b; }
    ${swap}
  `;
  const H = { zeal, shared, own, pushed };
  // eslint-disable-next-line no-new-func
  return new Function('H', harness + ring + `\nreturn { RING_ENCOUNTERS, ringNote, ringInfoFor, ringZoneTick, ringMezLand, ringMezEnd, ringMezWornOff,
    ringMezRunFor, ringMezBreakLine, ringMezIngestRows, ringMezWarnings, ringMezSpeak, ringEncounterFor, _attachRingToExtRows, _ringForTarget,
    _ringMezRuns, _ringMem, _targetBuffsByName };`)(H);
}

// The home point of clock 6 is server (2051, 340); clock 3 is (1984, 408).
const HOME6 = { x: 2051, y: 340 };
const run = (id, atMs) => R.ringInfoFor(ZONE, NAME, id, HOME6, atMs)?.mez_run ?? null;

beforeEach(() => { R = load(); R.ringZoneTick(ZONE); });

describe('a run, from landing to the wipe', () => {
  it('a landing starts a run, and left_s counts down from 600', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    expect(run(41, T0)).toMatchObject({ since: T0, wipe_s: 600, left_s: 600, by: 'Corvale' });
    expect(run(41, T0 + 138 * S).left_s).toBe(462);   // 7:42
    expect(run(41, T0 + 300 * S).left_s).toBe(300);
    expect(R.ringInfoFor(ZONE, NAME, 41, HOME6, T0).clock).toBe(6);   // the clock chip is still there beside it
  });

  it('a landing while the mez is still on is a refresh: the clock keeps its since', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 200 * S);
    R.ringMezLand(NAME, 41, 'Corvale', T0 + 150 * S, T0 + 350 * S);   // refreshed before it broke
    expect(run(41, T0 + 160 * S)).toMatchObject({ since: T0, left_s: 440 });
    expect(run(41, T0 + 340 * S)).not.toBe(null);   // the refresh carried the mez to 350 s
    expect(R._ringMezRuns.get(41).until).toBe(T0 + 350 * S);
  });

  it('expiry with no refresh ends the run, and the next mez starts a fresh 10:00', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 200 * S);
    expect(run(41, T0 + 201 * S)).toBe(null);
    R.ringMezLand(NAME, 41, 'Corvale', T0 + 230 * S, T0 + 430 * S);
    expect(run(41, T0 + 230 * S)).toMatchObject({ since: T0 + 230 * S, left_s: 600 });
  });

  it('a break line attributed by the attacker\'s own target ends that id only; the re-mez starts fresh at 10:00', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    R.ringMezLand(NAME, 37, 'Corvale', T0 + 5 * S, T0 + 485 * S);
    // Brackwyn's own Zeal target is 41
    const r = R.ringMezBreakLine(LINE('Brackwyn'), 'Aldenmar', T0 + 400 * S);
    expect(r).toMatchObject({ id: 41, attributed: true, ended: true });
    expect(run(41, T0 + 401 * S)).toBe(null);
    expect(run(37, T0 + 401 * S)).not.toBe(null);   // the other one is untouched
    R.ringMezLand(NAME, 41, 'Corvale', T0 + 410 * S, T0 + 890 * S);
    expect(run(41, T0 + 410 * S)).toMatchObject({ since: T0 + 410 * S, left_s: 600 });
  });

  it('a break attributed through the raid\'s shared targets (by raider)', () => {
    R.ringMezLand(NAME, 44, 'Corvale', T0, T0 + 480 * S);
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    shared.rows = [{ id: 44, name: NAME, x: 1, y: 1, z: 0, age: 0, by: ['nyssara'] }, { id: 41, name: NAME, x: 1, y: 1, z: 0, age: 0, by: ['rethlan'] }];
    expect(R.ringMezBreakLine(LINE('Nyssara', 'Frost Spear'), 'Aldenmar', T0 + 90 * S)).toMatchObject({ id: 44, attributed: true });
    expect(run(44, T0 + 91 * S)).toBe(null);
    expect(run(41, T0 + 91 * S)).not.toBe(null);
  });

  it('two active runs and no attacker target: the break changes nothing and is marked unattributed', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    R.ringMezLand(NAME, 37, 'Corvale', T0, T0 + 480 * S);
    const r = R.ringMezBreakLine(LINE('Zarrin'), 'Aldenmar', T0 + 60 * S);   // nobody knows Zarrin's target
    expect(r).toEqual({ id: null, attributed: false, ended: false });
    expect(run(41, T0 + 61 * S)).not.toBe(null);
    expect(run(37, T0 + 61 * S)).not.toBe(null);
  });

  it('exactly one active run and no attacker target: that one ends', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    expect(R.ringMezBreakLine(LINE('Zarrin'), 'Aldenmar', T0 + 60 * S)).toMatchObject({ id: 41, attributed: true, ended: true });
    expect(run(41, T0 + 61 * S)).toBe(null);
  });

  it('a known attacker target with no run changes nothing (no fallback to another mob)', () => {
    R.ringMezLand(NAME, 37, 'Corvale', T0, T0 + 480 * S);
    // Brackwyn is on 41, which is not mezzed: the one mezzed mob (37) must not be ended on a guess
    expect(R.ringMezBreakLine(LINE('Brackwyn'), 'Aldenmar', T0 + 60 * S)).toMatchObject({ id: 41, attributed: true, ended: false });
    expect(run(37, T0 + 61 * S)).not.toBe(null);
  });

  it('other lines, other mobs and other zones are ignored', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    expect(R.ringMezBreakLine('[Sun Dec 06 20:41:02 2026] A Rathe Guard is no longer mezzed. (Brackwyn - melee)', 'Aldenmar', T0)).toBe(null);
    expect(R.ringMezBreakLine('[Sun Dec 06 20:41:02 2026] You begin casting Enthrall.', 'Aldenmar', T0)).toBe(null);
    zeal.Aldenmar.zone = 71;   // the logging character is elsewhere
    expect(R.ringMezBreakLine(LINE('Brackwyn'), 'Aldenmar', T0)).toBe(null);
    expect(run(41, T0 + 1 * S)).not.toBe(null);
  });

  it('a stale landing (a relayed row that outlived a break) does not restart the run', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    R.ringMezEnd(41, T0 + 100 * S);
    expect(R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S)).toBe(null);
    expect(run(41, T0 + 101 * S)).toBe(null);
  });

  it('the caster\'s worn-off ends the run, unless another caster\'s newer landing is what keeps it mezzed', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    R.ringMezLand(NAME, 41, 'Nyssara', T0 + 100 * S, T0 + 580 * S);   // another enchanter's mez over it
    R.ringMezWornOff({ target_id: 41, landed_at: T0 }, T0 + 120 * S);
    expect(run(41, T0 + 121 * S)).not.toBe(null);
    R.ringMezWornOff({ target_id: 41, landed_at: T0 + 100 * S }, T0 + 580 * S - 1);
    expect(run(41, T0 + 580 * S - 1)).toBe(null);
  });

  it('a relayed raid row (target-buffs) opens a run with its caster', () => {
    R.ringMezIngestRows([
      { name: 'Enthrall', target_id: 44, owner: 'Nyssara', observed_at_ms: T0, total_secs: 400 },
      { name: 'Frost Spear', target_id: 44, owner: 'Nyssara', observed_at_ms: T0, total_secs: 400 },   // not a mez
      { name: 'Enthrall', target_id: 0, owner: 'Nyssara', observed_at_ms: T0, total_secs: 400 },      // no id
    ], T0 + 10 * S);
    expect(R._ringMezRuns.size).toBe(1);
    expect(run(44, T0 + 10 * S)).toMatchObject({ since: T0, by: 'Nyssara' });
  });

  it('nothing for other mobs, other zones or an encounter with no mezWipeSec', () => {
    expect(R.ringMezLand('a rathe guard', 41, 'Corvale', T0, T0 + 480 * S)).toBe(null);
    expect(R._ringMezRuns.size).toBe(0);
    expect(R.ringInfoFor('airplane', NAME, 41, HOME6, T0)).toBe(null);
    R.RING_ENCOUNTERS.push({ zone: 'poearthb', name: 'a plain ring mob', center: { x: 0, y: 0 }, snap: 15, points: [], tip: '' });
    expect(R.ringMezLand('a plain ring mob', 51, 'Corvale', T0, T0 + 480 * S)).toBe(null);
    R.RING_ENCOUNTERS.pop();
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    R.ringZoneTick('airplane');   // leaving the zone drops every run
    expect(R._ringMezRuns.size).toBe(0);
  });

  it('a mezzed councilman with no known clock still carries its run; the payload reaches Target Info and Extended Target rows', () => {
    R.ringMezLand(NAME, 55, 'Corvale', T0, T0 + 480 * S);
    expect(R.ringInfoFor(ZONE, NAME, 55, null, T0 + 30 * S)).toMatchObject({ clock: null, mez: null, src: 'run', mez_run: { left_s: 570 } });
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 480 * S);
    zeal.Brackwyn.target_loc = { x: 340, y: 2051, z: 0 };   // pipe frame: server (2051, 340), clock 6
    const rows = R._attachRingToExtRows([{ name: NAME, kind: 'npc', spawn_id: 41 }, { name: NAME, kind: 'npc', spawn_id: 99 }], 'Brackwyn', T0 + 138 * S);
    expect(rows[0].ring).toMatchObject({ clock: 6, mez: true, mez_run: { left_s: 462 } });
    expect(rows[1].ring).toBeUndefined();
    const ti = R._ringForTarget({ zone: 222, target_name: NAME, target_id: 41, target_loc: { x: 340, y: 2051, z: 0 } }, 'Brackwyn');
    expect(ti.mez_run === undefined || ti.mez_run.since === T0).toBe(true);
  });
});

describe('the spoken warning at 1:00', () => {
  beforeEach(() => { R.ringNote(ZONE, NAME, 41, HOME6); });

  it('fires once per run, at 1:00 left, with the clock in it', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 900 * S);
    expect(R.ringMezWarnings(T0 + 530 * S, (n) => own.has(n.toLowerCase()))).toEqual([]);   // 70 s left
    const w = R.ringMezWarnings(T0 + 540 * S, (n) => own.has(n.toLowerCase()));   // exactly 60 s left
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ id: 41, clock: 6, text: "Break and re-mez 6 o'clock" });
    expect(R.ringMezWarnings(T0 + 545 * S, (n) => own.has(n.toLowerCase()))).toEqual([]);   // once per run
    expect(R.ringMezWarnings(T0 + 600 * S, (n) => own.has(n.toLowerCase()))).toEqual([]);   // and not at 0 either
  });

  it('only on the Mimic whose character cast the mez; a refresh by someone else does not move it', () => {
    R.ringMezLand(NAME, 41, 'Nyssara', T0, T0 + 900 * S);   // another machine's caster
    expect(R.ringMezWarnings(T0 + 545 * S, (n) => own.has(n.toLowerCase()))).toEqual([]);
    expect(R.ringMezWarnings(T0 + 545 * S, () => true)).toHaveLength(1);   // the caster's own machine would
  });

  it('a new run after a break warns again', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 900 * S);
    expect(R.ringMezWarnings(T0 + 545 * S, () => true)).toHaveLength(1);
    R.ringMezEnd(41, T0 + 560 * S);
    R.ringMezLand(NAME, 41, 'Corvale', T0 + 570 * S, T0 + 1470 * S);
    expect(R.ringMezWarnings(T0 + 570 * S + 545 * S, () => true)).toHaveLength(1);
  });

  it('goes out through the trigger overlay buffer with the builtin rule key and the same words spoken and shown', () => {
    R.ringMezLand(NAME, 41, 'Corvale', T0, T0 + 900 * S);
    R.ringMezSpeak(T0 + 545 * S);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ text: "Break and re-mez 6 o'clock", tts: "Break and re-mez 6 o'clock", rule_key: 'builtin:rathe_mez', test: false });
    R.ringMezSpeak(T0 + 546 * S);
    expect(pushed).toHaveLength(1);
  });

  it('says it without a clock when the id was never seen at home', () => {
    R.ringMezLand(NAME, 55, 'Corvale', T0, T0 + 900 * S);
    expect(R.ringMezWarnings(T0 + 545 * S, () => true)[0]).toMatchObject({ id: 55, clock: null, text: 'Break and re-mez' });
  });
});

describe('overlay chips (both pages)', () => {
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pages = {
    'Target Info': mobinfo,
    'Extended Target': extarget,
  };
  for (const [label, html] of Object.entries(pages)) {
    const block = sliceBlock(html, '  function mezFmt(s){', '\n  function paintMez(').replace(/function paintMez\($/, '');
    const { mezChip, ringMezHtml, mezFmt } = evalBlock('const esc = ' + esc.toString() + ';' + block, ['mezChip', 'ringMezHtml', 'mezFmt']);
    const at = (leftSec) => mezChip({ since: T0, wipe_s: 600 }, T0 + (600 - leftSec) * S);

    describe(label, () => {
      it('formats m:ss', () => { expect(mezFmt(462)).toBe('7:42'); expect(mezFmt(72)).toBe('1:12'); expect(mezFmt(0)).toBe('0:00'); });

      it('states: normal above 2:00, amber at 2:00, red at 1:00, WIPED? at 0', () => {
        expect(at(462)).toMatchObject({ text: 'MEZ 7:42', cls: '' });
        expect(at(121)).toMatchObject({ text: 'MEZ 2:01', cls: '' });
        expect(at(120)).toMatchObject({ text: 'MEZ 2:00', cls: 'amber' });
        expect(at(72)).toMatchObject({ text: 'MEZ 1:12', cls: 'amber' });
        expect(at(61)).toMatchObject({ text: 'MEZ 1:01', cls: 'amber' });
        expect(at(60)).toMatchObject({ text: 'MEZ 1:00', cls: 'red' });
        expect(at(48)).toMatchObject({ text: 'MEZ 0:48', cls: 'red' });
        expect(at(1)).toMatchObject({ text: 'MEZ 0:01', cls: 'red' });
        expect(at(0)).toMatchObject({ text: 'WIPED?', cls: 'wiped' });
        expect(mezChip({ since: T0, wipe_s: 600 }, T0 + 900 * S)).toMatchObject({ text: 'WIPED?', cls: 'wiped' });   // stays WIPED?, never negative
      });

      it('the tooltip says how long it has been mezzed and that refreshing does not reset the clock', () => {
        expect(at(462).tip).toBe('Mezzed for 2:18. At 10:00 it wipes its hate list. Refreshing does not reset this; break it (a bit of damage) and re-mez.');
      });

      it('the emitted chip is byte-stable (since + wipe only: the page ticks the time itself) and absent without a run', () => {
        const h = ringMezHtml({ mez_run: { since: T0, wipe_s: 600, left_s: 462, by: 'Corvale' } });
        expect(h).toBe(`<span class="ring mezt" data-since="${T0}" data-wipe="600">MEZ</span>`);
        expect(ringMezHtml({ mez_run: { since: T0, wipe_s: 600, left_s: 100 } })).toBe(h);   // a later poll emits the same bytes
        for (const r of [null, undefined, {}, { mez_run: null }, { mez_run: { since: 0, wipe_s: 600 } }, { mez_run: { since: T0, wipe_s: 0 } }]) expect(ringMezHtml(r)).toBe('');
      });
    });
  }

  it('both pages place it next to the clock chip, tick once a second from their own clock, and keep it 11px or more', () => {
    const mi = stripJs(mobinfo), ex = stripJs(extarget);
    expect(mi).toMatch(/ringChipHtml\(mi\)\+\(mi\.past \? '' : ringMezHtml\(mi\.target_ring\)\)/);   // a past card is history: no countdown
    expect(mi).toMatch(/ringChipHtml\(mi\) \+ ringMezHtml\(mi\.target_ring\)/);
    expect(ex).toMatch(/ringChipHtml\(t\.ring\) \+ ringMezHtml\(t\.ring\)/g);
    for (const code of [mi, ex]) {
      expect(code).toMatch(/setInterval\(function\(\)\{ paintMez\(document, Date\.now\(\)\); \}, 1000\)/);
      expect(code).toMatch(/paintMez\((bodyEl|rowsEl), Date\.now\(\)\)/);
    }
    for (const css of [mobinfo, extarget]) {
      expect(/^\s*\.ring\{font-size:(\d+)px/m.exec(css)[1] >= 11).toBe(true);
      expect(css).toMatch(/\.ring\.mezt\.amber\{color:var\(--wp-orange\)\}/);
      expect(css).toMatch(/\.ring\.mezt\.red,\.ring\.mezt\.wiped\{color:var\(--wp-red\)\}/);
    }
  });
});

describe('where each event reaches a run', () => {
  const code = stripJs(agent);
  it('the table entry carries mezWipeSec; the ring block is the only reader of it', () => {
    expect(code).toMatch(/mezWipeSec: 600,/);
    expect(code).toMatch(/e\.mezWipeSec && e\.name === _ringName\(name\)/);
  });
  it('landing, worn-off, break line and the 1:00 tick are wired to it', () => {
    expect(code).toMatch(/_isMezSpell\(entry\.name\)\) ringMezLand\(entry\.target_name, entry\.target_id, entry\.cast_by, entry\.landed_at/);
    expect(code).toMatch(/ringMezWornOff\(best, best\.worn_off_at\)/);
    expect(code).toMatch(/ringMezBreakLine\(line, b\.character, Date\.now\(\)\)/);
    expect(code).toMatch(/setInterval\(\(\) => \{ try \{ ringMezSpeak\(Date\.now\(\)\); \}/);
  });
  it('Target Info and Extended Target pull the raid\'s relayed mez rows before reading', () => {
    expect(code).toMatch(/_ringMezPullRemote\(enc, character, now\);\s+return ringInfoFor/);
    // per_spawn: every Councilman's newest mez, not one row per spell name (bot 4.1.27), under its own cache key.
    expect(code).toMatch(/fetchTargetBuffs\(enc\.name, character, 'per_spawn'\);/);
    expect(code).toMatch(/_relayCacheKey\(enc\.name, character, 'per_spawn'\)/);
    expect(code).toMatch(/if \(targetId === 'per_spawn'\) url \+= '&per_spawn=1';/);
    expect(code).toMatch(/_ringMezPullRemote\(e, character, now\)/);
    expect(code).toMatch(/target_ring: _ringForTarget\(st, selfChar\)/);
  });
});
