// test/shield-defensives.test.js — warrior /shield on the Command Center's Defensives card.
//
// The guild lead, 2026-12-10: "we want it on the command center with discs where their defensives are" ·
// "it's moreso for the cooldown" · "it's not DA callout, it's Defensive text". So /shield rides the same
// _daBroadcasts map the Defensive discipline's combat-log text feeds (trackDefensiveDiscLine), read off the
// server's own lines (EQMacEmu 9e215290 zone/mob.cpp StartShield/EndShield, client_packet.cpp Handle_OP_Shielding):
// every warrior's reuse is a flat 180 s, so another warrior's cooldown is exact. Names are invented.
//
// Run: npx vitest run test/shield-defensives.test.js

import { describe, it, expect, beforeEach } from 'vitest';
import { readSource, AGENT_INDEX, sliceBlock, evalBlock } from './_source-slice.js';

const src = readSource(AGENT_INDEX);
const line = (re) => { const m = src.match(re); if (!m) throw new Error('not found: ' + re); return m[0]; };
const block = [
  line(/const DA_BROADCAST_TTL_MS = [^\n]+/),
  line(/const _PROT_ACTIVE_SECS {3}= [^\n]+/),
  line(/const _PROT_COOLDOWN_SECS = [^\n]+/),
  line(/const _daBroadcasts = new Map\(\);[^\n]*/),
  sliceBlock(src, 'function _recordProt(key, name, kind, atMs, up, secs) {', '\n}'),
  sliceBlock(src, 'function trackShieldLine(line, character) {', '\n}'),
  sliceBlock(src, 'function daBroadcastsSnapshot() {', '\n}'),
  line(/const _ME_SHIELD_START_RX = [^\n]+/),
  line(/const _ME_SHIELD_END_RX = [^\n]+/),
  line(/const _ME_AA_REFUSAL_RX = [^\n]+/),
].join('\n');

// The real parser returns a Date from the bracketed timestamp; the HUD's rank lookup is stubbed (rank 0 → 12 s,
// or whatever a test sets).
const HARNESS = `
  function parseEqTimestamp(line){
    var m = /^\\[(.+?)\\]/.exec(line);
    if (!m) return null;
    var d = new Date(m[1]);
    return isNaN(d.getTime()) ? null : d;
  }
  var __ownMs = 12000;
  function _meShieldMs(cl) { return __ownMs; }
  function __setOwnMs(ms) { __ownMs = ms; }
`;

const T0 = Date.parse('Wed Dec 09 2026 21:00:00');
const stamp = (ms) => '[' + new Date(ms).toString().slice(0, 24) + '] ';
let clock;
const realNow = Date.now;
beforeEach(() => { clock = T0; Date.now = () => clock; return () => { Date.now = realNow; }; });

const build = () => evalBlock(HARNESS + block, ['trackShieldLine', 'daBroadcastsSnapshot', '__setOwnMs']);
const say = (h, msg, me = 'Aldenmar') => h.trackShieldLine(stamp(clock) + msg, me);
const shields = (h) => h.daBroadcastsSnapshot().filter(r => r.kind === 'Shield');

describe('/shield on the Defensives card', () => {
  it('your shield: up for your length, then a 3-minute cooldown counting down', () => {
    const h = build();
    h.__setOwnMs(48_000);   // Living Shield 3/3
    say(h, 'Brackwyn begins to use Aldenmar as a living shield!');
    expect(shields(h)).toEqual([{ name: 'Aldenmar', kind: 'Shield', state: 'up', seconds: 48, cooldown_secs: 180 }]);
    clock += 50_000;
    expect(shields(h)).toEqual([{ name: 'Aldenmar', kind: 'Shield', state: 'cooldown', seconds: null, cooldown_secs: 130 }]);
    clock += 130_000;
    expect(shields(h)).toEqual([]);
  });

  it('another warrior\'s shield: their exact 180 s cooldown from the start line, the hold cut short by their end line', () => {
    const h = build();
    say(h, 'Corvale begins to use Rethlan as a living shield!');
    expect(shields(h)).toEqual([{ name: 'Rethlan', kind: 'Shield', state: 'up', seconds: 48, cooldown_secs: 180 }]);
    clock += 12_000;
    say(h, 'Rethlan ceases protecting Corvale.');
    expect(shields(h)).toEqual([{ name: 'Rethlan', kind: 'Shield', state: 'cooldown', seconds: null, cooldown_secs: 168 }]);
  });

  it('an end line with no start seen still dates the cooldown back from the shortest hold', () => {
    const h = build();
    say(h, 'Rethlan ceases protecting Corvale.');
    expect(shields(h)).toEqual([{ name: 'Rethlan', kind: 'Shield', state: 'cooldown', seconds: null, cooldown_secs: 168 }]);
  });

  it('your refusal line sets your cooldown exactly; it never speaks for anyone else', () => {
    const h = build();
    say(h, 'You can use the ability /shield again in 1 minute(s) 5 seconds.');
    expect(shields(h)).toEqual([{ name: 'Aldenmar', kind: 'Shield', state: 'cooldown', seconds: null, cooldown_secs: 65 }]);
    say(h, 'You can use the ability Boastful Bellow again in 0 minute(s) 20 seconds.');   // not /shield
    expect(shields(h)).toHaveLength(1);
  });

  it('sits in the same list as the Defensive discipline, and the tail feeds it', () => {
    const h = build();
    say(h, 'Corvale begins to use Rethlan as a living shield!');
    expect(h.daBroadcastsSnapshot().map(r => r.kind)).toEqual(['Shield']);
    expect(src).toMatch(/\n\s+if \(!_sourceExcluded\) \{ try \{ trackShieldLine\(line, b\.character\); \} catch \{\} \}/);
  });
});
