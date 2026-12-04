// test/ch-chain-letters.test.js — the LETTERS CH chain, run beside the numbers chain.
//
// The guild lead, 2026-12-04, mid-raid: two CH chains at once on two warriors, a numbers chain ("003 - CH - <tank> - Mana: 61%")
// and a letters chain ("CCC -CH- <tank> - Mana 100%", "DDD CH ~~~{ <tank> }~~~, druid mana 56%", "DDD GO GO GO!"). Then:
// "add letters chain support to the CH chain overlay".
//
// The REAL tracker (trackChChainLine / trackChChainInterrupt / chChainSnapshot / chChainLettersSnapshot) runs over a mixed log, and the
// overlay's real lettersBlockHtml / renderLetters run as shipped against a small fake page. Names are invented.
//
// Mutation-checked (by hand, 2026-12-04): drop the swap-back in _chRunAsLetters's finally and "a letters line never moves the numbers
// chain" fails; make _CH_LET_SLOT case-insensitive and "only uppercase letters" fails; change the speech label back to the
// padded number and "speaks the letter" fails; anchor the block above the title and "always under the numbers block" fails.
//
// Run: npx vitest run test/ch-chain-letters.test.js

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, stripCss, ROOT } from './_source-slice.js';

const agent = createRequire(import.meta.url)('../packages/wolfpack-logsync/index.js');

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const z2 = n => String(n).padStart(2, '0');
const T0 = new Date(2026, 11, 4, 20, 30, 0).getTime();
function stamp(sec) {
  const d = new Date(T0 + sec * 1000);
  return `[${DAY[d.getDay()]} ${MON[d.getMonth()]} ${z2(d.getDate())} `
    + `${z2(d.getHours())}:${z2(d.getMinutes())}:${z2(d.getSeconds())} ${d.getFullYear()}]`;
}
let watched;
function say(sec, body) {
  vi.setSystemTime(T0 + sec * 1000 + 500);
  watched.lastSeen = Date.now();
  const line = `${stamp(sec)} ${body}`;
  agent.trackChChainLine(line, 'Corvale');
  agent.trackChChainInterrupt(line, 'Corvale');
}
const shout = (who, text) => `${who} shouts, '${text}'`;
const ooc = (who, text) => `${who} says out of character, '${text}'`;
const nums = () => JSON.parse(JSON.stringify(agent.chChainSnapshot()));
const lets = () => JSON.parse(JSON.stringify(agent.chChainLettersSnapshot()));
const spoken = () => agent._activeOverlaysForTest().filter(o => o.trigger === 'CH GO').map(o => o.tts).reverse();

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(T0); agent._resetChChainForTest();
  watched = { character: 'Corvale', lastSeen: Date.now() };
  agent._setWatchedLogsForTest([watched]);
  agent._activeOverlaysForTest().length = 0;
});
afterEach(() => {
  vi.useRealTimers(); agent._setWatchedLogsForTest([]); agent._activeOverlaysForTest().length = 0; agent._resetChChainForTest();
});

describe('the parser: chParseLetters', () => {
  const p = agent.chParseLetters;
  it('reads the three real shapes (invented target)', () => {
    expect(p('CCC -CH- Brackwyn - Mana 100%')).toMatchObject({ kind: 'call', num: 3, target: 'Brackwyn', mana: 100 });
    expect(p('DDD CH ~~~{ Brackwyn }~~~, druid mana 56%')).toMatchObject({ kind: 'call', num: 4, target: 'Brackwyn', mana: 56 });
    expect(p('DDD GO GO GO!')).toMatchObject({ kind: 'go', num: 4 });
  });
  it('a single letter and #C are the slot too; A is 1 and Z is 26', () => {
    expect(p('C - CH - Brackwyn')).toMatchObject({ kind: 'call', num: 3, target: 'Brackwyn', mana: null });
    expect(p('#C CH Brackwyn 61%')).toMatchObject({ num: 3, mana: 61 });
    expect(p('A CH Brackwyn')).toMatchObject({ num: 1 });
    expect(p('ZZZ CH Brackwyn')).toMatchObject({ num: 26 });
    expect(p('BB Complete Heal on Brackwyn')).toMatchObject({ num: 2, target: 'Brackwyn' });
  });
  it('only uppercase A-Z, one repeated letter, and never ordinary chat', () => {
    expect(p('ccc - CH - Brackwyn')).toBeNull();          // lowercase letter
    expect(p('ABC - CH - Brackwyn')).toBeNull();          // not one repeated letter
    expect(p('CH Brackwyn')).toBeNull();                  // CH itself is not slot C
    expect(p('C is for cookie')).toBeNull();
    expect(p('I CH')).toBeNull();                         // no target
    expect(p('CCC - CH - mana 50%')).toBeNull();          // "mana" is not a name
    expect(p('CCC - CH')).toBeNull();
    expect(p('C go')).toBeNull();                         // one GO is a word, GO GO is a cue
    expect(p('we should go go home')).toBeNull();
    expect(p('3 - CH - Brackwyn')).toBeNull();            // numbers are the numbers chain's
    expect(p('WP CCC - CH - Brackwyn')).toBeNull();       // no tag form for letters
  });
});

describe('a mixed log: numbers on shout, letters on OOC, interleaved', () => {
  function playMixed() {
    say(0,  shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(1,  ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    say(3,  shout('Rethlan', '004 - CH - Hawkner - Mana: 55%'));
    say(4,  ooc('Nyssara', 'DDD CH ~~~{ Brackwyn }~~~, druid mana 56%'));
    say(6,  shout('Zarrin', '003 GO GO GO'));
    say(7,  ooc('Corvale', 'DDD GO GO GO!'));
  }

  it('keeps two chains, each with its own target, slots, labels and cue', () => {
    playMixed();
    const n = nums(), l = lets();
    expect(n.target).toBe('Hawkner');
    expect(Object.keys(n.slots).sort()).toEqual(['3', '4']);
    expect(n.slots[3].mana).toBe(61);
    expect(n.slots[3].label).toBeUndefined();
    expect(n.letters).toBeUndefined();                     // the numbers snapshot keeps its shape
    expect(n.last_go.num).toBe(3);

    expect(l.target).toBe('Brackwyn');
    expect(l.letters).toBe(true);
    expect(Object.keys(l.slots).sort()).toEqual(['3', '4']);
    expect(l.slots[3]).toMatchObject({ name: 'Brackwyn', mana: 100, label: 'C' });
    expect(l.slots[4]).toMatchObject({ name: 'Nyssara', mana: 56, label: 'D' });
    expect(l.last_go.num).toBe(4);
    expect(l.next_num).toBe(4);
  });

  it('a letters line never moves the numbers chain', () => {
    say(0, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(3, shout('Rethlan', '004 - CH - Hawkner - Mana: 55%'));
    const before = JSON.stringify(nums());
    say(4, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    say(5, shout('Nyssara', 'DDD CH ~~~{ Brackwyn }~~~, druid mana 56%'));
    say(6, shout('Nyssara', 'DDD GO GO GO!'));
    say(7, shout('Nyssara', 'C CH Brackwyn'));
    expect(JSON.stringify(nums())).toBe(before);
    expect(lets().target).toBe('Brackwyn');
  });

  it('a numbers line never conjures or moves a letters chain', () => {
    say(0, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(2, shout('Rethlan', '004 GO GO GO'));
    expect(agent.chChainLettersSnapshot()).toBeNull();
    say(3, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    const before = JSON.stringify(lets());
    say(5, shout('Aldenmar', '003 - CH - Hawkner - Mana: 50%'));
    say(6, shout('Aldenmar', '003 GO GO GO'));
    expect(JSON.stringify(lets())).toBe(before);
  });

  it('a letters GO needs an existing letters chain with that slot', () => {
    say(0, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(1, ooc('Brackwyn', 'DDD GO GO GO!'));
    expect(agent.chChainLettersSnapshot()).toBeNull();      // no phantom chain
    say(2, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    say(3, ooc('Brackwyn', 'EEE GO GO GO!'));                // slot E was never seen
    expect(lets().last_go).toBeNull();
    say(4, ooc('Brackwyn', 'CCC GO GO GO'));
    expect(lets().last_go.num).toBe(3);
  });

  it('the beat and the order are the letters chain\'s own', () => {
    say(0,  ooc('Brackwyn', 'AAA CH Brackwyn - Mana 90%'));
    say(3,  ooc('Corvale',  'BBB CH Brackwyn - Mana 80%'));
    say(6,  ooc('Nyssara',  'CCC CH Brackwyn - Mana 70%'));
    say(9,  ooc('Zarrin',   'AAA CH Brackwyn - Mana 85%'));
    const l = lets();
    expect(l.beat_ms).toBe(3000);
    expect(l.next_num).toBe(2);
    expect(agent.chChainSnapshot()).toBeNull();
  });

  it('OOC numbers are read exactly as before (the golden pins this); the letters reader adds nothing there', () => {
    say(0, ooc('Zarrin', '005 - CH - Hawkner - Mana: 88%'));
    expect(nums().slots[5].name).toBe('Zarrin');
    expect(agent.chChainLettersSnapshot()).toBeNull();
  });
});

describe('the spoken GO: "GO" and one slot word, never "oh oh four" (the guild lead, 2026-12-04)', () => {
  it('numbers: 004 speaks "GO 4" and 555 speaks "GO 5", the plain number', () => {
    say(0, shout('Corvale', '004 - CH - Hawkner - Mana: 61%'));
    say(1, shout('Corvale', '555 CH Hawkner'));
    say(2, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(3, shout('Aldenmar', '004 GO GO GO'));
    expect(spoken()).toEqual(['GO 4']);
    say(4, shout('Aldenmar', '555 GO'));
    expect(spoken()).toEqual(['GO 4', 'GO 5']);
  });
  it('letters: AAA speaks "GO A" and BBB speaks "GO B", the single letter (A spelled "ay" so TTS does not say "uh")', () => {
    say(0, ooc('Corvale', 'AAA CH Brackwyn - Mana 90%'));
    say(1, ooc('Corvale', 'BBB CH Brackwyn - Mana 80%'));
    say(2, ooc('Nyssara', 'CCC CH Brackwyn - Mana 70%'));
    say(3, ooc('Brackwyn', 'AAA GO GO GO'));
    expect(spoken()).toEqual(['GO ay']);
    say(4, ooc('Brackwyn', 'BBB GO GO GO!'));
    expect(spoken()).toEqual(['GO ay', 'GO B']);
    const shown = agent._activeOverlaysForTest().filter(o => o.trigger === 'CH GO').map(o => o.text).reverse();
    expect(shown).toEqual(['GO A', 'GO B']);   // the screen keeps the letter
  });
  it('a slot is spoken once per cue, however the cue is repeated', () => {
    say(0, ooc('Corvale', 'DDD CH Brackwyn - Mana 56%'));
    say(1, ooc('Nyssara', 'CCC CH Brackwyn - Mana 56%'));
    say(2, ooc('Brackwyn', 'DDD GO GO GO!'));
    say(2, ooc('Zarrin', 'DDD GO GO GO!'));
    say(3, ooc('Brackwyn', 'DDD - go go go'));
    expect(spoken()).toEqual(['GO D']);
  });
  it('our own letters slot speaks the letter, never a number', () => {
    say(0, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    say(2, ooc('Corvale', 'DDD CH ~~~{ Brackwyn }~~~, druid mana 56%'));   // Corvale is slot D (we are Corvale)
    say(4, ooc('Brackwyn', 'DDD GO GO GO!'));
    expect(spoken()).toEqual(['GO D']);
    expect(lets().you_nums).toEqual([4]);
  });
  it('the two chains debounce separately: the same slot number on each still speaks for each', () => {
    say(0, shout('Corvale', '004 - CH - Hawkner - Mana: 61%'));
    say(1, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(2, ooc('Corvale', 'DDD CH Brackwyn - Mana 56%'));
    say(3, shout('Aldenmar', '004 GO GO GO'));
    say(4, ooc('Brackwyn', 'DDD GO GO GO!'));
    expect(spoken()).toEqual(['GO 4', 'GO D']);
  });
});

describe('each chain idles out on its own', () => {
  it('the numbers chain resetting leaves the letters chain, and the other way round', () => {
    say(0, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(240, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    vi.setSystemTime(T0 + 301 * 1000 + 500);            // numbers: 5m01s since its last call; letters: 61s
    expect(agent.chChainSnapshot()).toBeNull();
    expect(lets().target).toBe('Brackwyn');
    vi.setSystemTime(T0 + 600 * 1000);                   // now the letters chain is past 5m too
    expect(agent.chChainLettersSnapshot()).toBeNull();

    agent._resetChChainForTest();
    say(0, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    say(240, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    vi.setSystemTime(T0 + 301 * 1000 + 500);
    expect(agent.chChainLettersSnapshot()).toBeNull();
    expect(nums().target).toBe('Hawkner');
  });
  it('a letters call after its own idle window starts a fresh chain', () => {
    say(0, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
    say(400, ooc('Nyssara', 'DDD CH Hawkner - Mana 50%'));
    const l = lets();
    expect(Object.keys(l.slots)).toEqual(['4']);
    expect(l.target).toBe('Hawkner');
  });
});

describe('an interrupt lands on the chain whose cleric it was', () => {
  it('✕ on the letters slot, numbers untouched', () => {
    say(0, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
    say(1, ooc('Rethlan', 'CCC CH Brackwyn - Mana 70%'));
    say(3, "Rethlan's casting is interrupted!");
    expect(lets().slots[3].interruptedAt).toBeGreaterThan(0);
    expect(nums().slots[3].interruptedAt).toBeUndefined();
  });
});

// ── the overlay ────────────────────────────────────────────────────────────────────────────────────
const HTML = readSource(path.join(ROOT, 'apps', 'mimic', 'chchain.html'));
const CONSTS = sliceBlock(HTML, '  var CH_CLAIM_WINDOW_MS = 120000;', 'var CH_DDR_DISPLAY_MS = 1400;');
const STALE = sliceBlock(HTML, '  var STALE_MS = 60 * 1000;', '\n');
const HELPERS = sliceBlock(HTML, '  function esc(s){', '\n') + sliceBlock(HTML, '  function pad3(n){', '\n')
  + sliceBlock(HTML, '  function manaCls(m){', '    return \'lo\';\n  }') + sliceBlock(HTML, '  function fmtAgo(secs){', '\n  }');
const GAP_CONSTS = sliceBlock(HTML, '  var GAP_LATE_GRACE_MS = 3000;', '\n') + sliceBlock(HTML, '  var LEAD_AUTO_RATIO = 0.25;', '\n');
const LETTERS = sliceBlock(HTML, '  var _lettersShown = false;', '\n  function render(){').replace(/\n  function render\(\)\{$/, '');

function classList() { const s = new Set(); return { toggle: (c, on) => { if (on) s.add(c); else s.delete(c); }, has: (c) => s.has(c) }; }
function boot() {
  const dom = {
    letters: { classList: classList(), innerHTML: '', nextSibling: null, __wpHtml: undefined },
    head: { parentNode: { inserted: [], insertBefore(el, anchor) { this.inserted.push(anchor.id); el.nextSibling = anchor; } }, id: 'head' },
    empty: { parentNode: { inserted: [], insertBefore(el, anchor) { this.inserted.push(anchor.id); el.nextSibling = anchor; } }, id: 'empty' },
  };
  dom.head.parentNode.inserted = []; dom.empty.parentNode.inserted = [];
  const document = { getElementById: (id) => dom[id] || null, querySelector: (sel) => (sel === '.head' ? dom.head : null) };
  // The shared alert settings and the one speech helper, as the page has them; speech is recorded, not spoken.
  const said = [];
  const f = new Function('document', 'said', CONSTS + '\n' + STALE + '\n' + GAP_CONSTS + '\n' + HELPERS
    + '\nvar _leadAuto = true, _leadSec = 1.5;\nfunction speakGap(t){ said.push(t); }\nvar _lastLetters = null;\n' + LETTERS
    + '\nreturn { lettersBlockHtml, renderLetters, lettersOwn, lettersAlerts, set: (v) => { _lastLetters = v; }, shown: () => _lettersShown };');
  return { api: f(document, said), dom, said };
}

function buildMixed(ownLetters) {
  say(0, shout('Aldenmar', '003 - CH - Hawkner - Mana: 61%'));
  say(1, ooc('Brackwyn', 'CCC -CH- Brackwyn - Mana 100%'));
  say(3, shout('Rethlan', '004 - CH - Hawkner - Mana: 55%'));
  say(14, ooc(ownLetters ? 'Corvale' : 'Nyssara', 'DDD CH ~~~{ Brackwyn }~~~, druid mana 56%'));
  say(25, ooc('Brackwyn', 'DDD GO GO GO!'));
  vi.setSystemTime(T0 + 26 * 1000 + 500);   // both casts (10 s) are over, the GO is fresh
  return lets();
}

describe('the overlay\'s letters block', () => {
  it('renders each slot with its letter, name, mana, a GO, and the tank', () => {
    const l = buildMixed(false);
    const { api } = boot();
    const html = api.lettersBlockHtml(l, Date.now());
    expect(html).toContain('Letters');
    expect(html).toContain('CH → Brackwyn');
    expect(html).toMatch(/<span class="num">C<\/span><span class="nm">Brackwyn<\/span><span class="mana hi">100%<\/span>/);
    expect(html).toMatch(/<span class="num">D<\/span><span class="nm">Nyssara<\/span><span class="mana mid">56%<\/span>/);
    expect(html).toContain('gobadge');                      // DDD GO GO GO!
    expect(html).not.toMatch(/<span class="num">00[34]<\/span>/);   // never the numbers
    expect(html).not.toContain(' · you');
  });
  it('a chain with no letters renders nothing and the block stays hidden', () => {
    const { api, dom } = boot();
    expect(api.lettersBlockHtml(null, Date.now())).toBe('');
    expect(api.lettersBlockHtml({ slots: {} }, Date.now())).toBe('');
    api.set(null); api.renderLetters();
    expect(api.shown()).toBe(false);
    expect(dom.letters.classList.has('on')).toBe(false);
    expect(dom.letters.innerHTML).toBe('');
    expect(dom.head.parentNode.inserted).toEqual([]); expect(dom.empty.parentNode.inserted).toEqual([]);
  });
  it('always shows under the numbers block (a secondary section); our own chain is marked, not moved', () => {
    let { api, dom } = boot();
    api.set(buildMixed(false)); api.renderLetters();
    expect(api.shown()).toBe(true);
    expect(dom.letters.classList.has('on')).toBe(true);
    expect(dom.letters.classList.has('own')).toBe(false);
    expect(dom.empty.parentNode.inserted).toEqual(['empty']);
    expect(dom.head.parentNode.inserted).toEqual([]);

    agent._resetChChainForTest();
    ({ api, dom } = boot());
    const own = buildMixed(true);
    expect(own.you_nums).toEqual([4]);
    api.set(own); api.renderLetters();
    expect(dom.letters.classList.has('own')).toBe(true);
    expect(dom.head.parentNode.inserted).toEqual([]);
    expect(dom.empty.parentNode.inserted).toEqual(['empty']);
    expect(dom.letters.innerHTML).toContain('Letters · you');
  });
  it('counts down the next slot and shows the cast bar on the slot that just called', () => {
    say(0,  ooc('Brackwyn', 'AAA CH Brackwyn - Mana 90%'));
    say(6,  ooc('Corvale',  'BBB CH Brackwyn - Mana 80%'));
    say(12, ooc('Nyssara',  'CCC CH Brackwyn - Mana 70%'));
    say(18, ooc('Zarrin',   'AAA CH Brackwyn - Mana 85%'));
    vi.setSystemTime(T0 + 20 * 1000 + 500);   // A and C mid-cast, B (next) 14 s past its own call
    const html = boot().api.lettersBlockHtml(lets(), Date.now());
    expect(html).toMatch(/class="row casting"><span class="num">A</);
    expect(html).toMatch(/class="row next"><span class="num">B<\/span>[^]*?<span class="stat">\d\.\ds<\/span>/);
    expect(html).toContain('beat 6.0s');
  });
});

describe('overlay wiring (comment-stripped source)', () => {
  const code = stripJs(HTML);
  it('reads the second snapshot, paints it every render, and the numbers block\'s "waiting" line steps aside', () => {
    expect(code).toMatch(/_lastLetters = \(s && s\.chChainLetters\) \|\| null;/);
    expect(code).toMatch(/renderIntegrity\(\);\s*renderLetters\(\);/);
    expect(code).toMatch(/emptyEl\.style\.display = _lettersShown \? 'none' : 'block';/);
  });
  it('mini mode hides it', () => {
    expect(stripCss(HTML)).toMatch(/body\.wp-mini #letters\{display:none !important\}/);
  });
});

// ── the letters chain's gap + pivot alerts (the guild lead, 2026-12-04: "add the gap and pivot alerts for letters too") ──
// The letters code is the real renderLetters / lettersAlerts. The numbers chain's gap block is sliced out of the real render() and
// run beside it, so "each in its own section, each spoken once" is observed, not read off the source.
const NUM_GAP = sliceBlock(HTML, "    var gapState = 'idle';", "speakGap('CH gap on ' + gapTank); }\n    }");
function bootNumbers(said) {
  const els = {};
  const el = (id) => els[id] || (els[id] = { style: {}, textContent: '', cls: new Set(),
    classList: { add: (...a) => a.forEach(x => els[id].cls.add(x)), remove: (...a) => a.forEach(x => els[id].cls.delete(x)),
                 toggle: (c, on) => { if (on) els[id].cls.add(c); else els[id].cls.delete(c); } } });
  const document = { getElementById: el };
  const f = new Function('document', 'said', 'pad3', 'STALE_MS', GAP_CONSTS + '\nvar _gapKey = null, _spokeSoon = false, _spokeLate = false, _leadSec = 1.5;\n'
    + 'function speakGap(t){ said.push(t); }\nvar nextEl = document.getElementById("nextrow"), gapEl = document.getElementById("gaprow");\n'
    + 'return function (c, now) { var beatSecs = c.beat_ms / 1000, stale = (now - c.updated_at) > STALE_MS;\n'
    + '  _leadSec = Math.max(0.3, Math.min(3.0, beatSecs * LEAD_AUTO_RATIO));\n' + NUM_GAP + '\n  return gapState; };');
  const run = f(document, said, (n) => String(n).padStart(3, '0'), 60000);
  return { run, gapEl: el('gaprow'), tank: el('gaptank'), cleric: el('gapcleric'), lbl: el('gaplbl') };
}
// Both chains: three calls 3 s apart (beat 3.0 s), next due at +9 s.
function twoChains() {
  say(0, shout('Aldenmar', '001 - CH - Hawkner - Mana: 61%'));
  say(0, ooc('Aldenmar', 'AAA CH Brackwyn - Mana 90%'));
  say(3, shout('Corvale', '002 - CH - Hawkner - Mana: 61%'));
  say(3, ooc('Corvale', 'BBB CH Brackwyn - Mana 80%'));
  say(6, shout('Rethlan', '003 - CH - Hawkner - Mana: 61%'));
  say(6, ooc('Rethlan', 'CCC CH Brackwyn - Mana 70%'));
}
const at = (sec) => vi.setSystemTime(T0 + sec * 1000);

describe('letters gap alert', () => {
  it('SOON then overdue: its own gap row inside the Letters section, each spoken once with "Letters", the slot as a letter', () => {
    twoChains();
    const { api, dom, said } = boot();
    at(8.6);                                           // 0.4 s before the 9 s due time; Auto lead is 0.75 s
    api.set(lets());
    for (let i = 0; i < 5; i++) api.renderLetters();
    expect(dom.letters.innerHTML).toContain('<div class="gaprow show"><span class="label">Letters CH GAP SOON</span>');
    expect(dom.letters.innerHTML).toContain('<span class="tank">Brackwyn</span>');
    expect(dom.letters.innerHTML).toContain('<span class="cleric">A Aldenmar</span>');
    expect(said).toEqual(['Letters CH gap soon on Brackwyn']);
    at(9.6);
    api.set(lets());
    for (let i = 0; i < 5; i++) api.renderLetters();
    expect(dom.letters.innerHTML).toContain('gaprow show late"><span class="label">Letters CH GAP</span>');
    expect(said).toEqual(['Letters CH gap soon on Brackwyn', 'Letters CH gap on Brackwyn']);
    expect(dom.letters.innerHTML).not.toMatch(/001|002|003/);
  });
  it('healthy chain: no gap row, no speech', () => {
    twoChains();
    const { api, dom, said } = boot();
    at(6.5); api.set(lets()); api.renderLetters();
    expect(dom.letters.innerHTML).not.toContain('gaprow');
    expect(said).toEqual([]);
  });
  it('the gap stops being shown once the chain is past the grace window, and a stale chain never alerts', () => {
    twoChains();
    const { api, dom, said } = boot();
    at(9 + 3.5); api.set(lets()); api.renderLetters();
    expect(dom.letters.innerHTML).not.toContain('gaprow');
    expect(said.filter(s => /gap/.test(s))).toEqual([]);
  });
});

describe('letters pivot banner', () => {
  it('a slip shows "Letters: <missed> missed <letter>. Pivot → <next>" and speaks once', () => {
    twoChains();
    const { api, dom, said } = boot();
    at(10.6);                                          // 1.5 x the 3 s beat has passed since the last call
    const l = lets();
    expect(l.slipped).toMatchObject({ missed_num: 1, missed_name: 'Aldenmar', next_after_num: 2, next_after_name: 'Corvale' });   // already on the snapshot
    api.set(l);
    for (let i = 0; i < 6; i++) api.renderLetters();
    expect(dom.letters.innerHTML).toContain('<div class="pivotrow">');
    expect(dom.letters.innerHTML).toContain('Letters: <span class="pivot-missed">Aldenmar</span> missed A.');
    expect(dom.letters.innerHTML).toContain('Pivot → <span class="pivot-next">Corvale</span>');
    expect(said.filter(s => /pivot/.test(s))).toEqual(['Letters pivot — Corvale instead of Aldenmar.']);   // (the gap is also overdue here, spoken once on its own)
    expect(said.length).toBe(2);
  });
  it('a new slip speaks again; the same slip does not', () => {
    twoChains();
    const { api, said } = boot();
    at(10.6); api.set(lets()); api.renderLetters(); api.renderLetters();
    say(11, ooc('Aldenmar', 'AAA CH Brackwyn - Mana 88%'));
    say(14, ooc('Corvale', 'BBB CH Brackwyn - Mana 78%'));
    at(19.5); api.set(lets()); api.renderLetters(); api.renderLetters();
    expect(said.filter(s => /pivot/.test(s)).length).toBe(2);
  });
});

describe('both chains at once', () => {
  it('each shows its own gap in its own section and speaks once; clearing one leaves the other', () => {
    twoChains();
    const { api, dom, said } = boot();
    const nb = bootNumbers(said);
    at(9.6);
    const n = nums(), l = lets();
    expect(nb.run(n, Date.now())).toBe('late');
    api.set(l);
    for (let i = 0; i < 4; i++) { nb.run(n, Date.now()); api.renderLetters(); }
    expect(nb.gapEl.cls.has('show')).toBe(true);
    expect(nb.lbl.textContent).toBe('CH GAP');
    expect(nb.tank.textContent).toBe('Hawkner');
    expect(nb.cleric.textContent).toBe('001 Aldenmar');
    expect(dom.letters.innerHTML).toContain('Letters CH GAP');
    expect(dom.letters.innerHTML).toContain('Brackwyn');
    expect(said.slice().sort()).toEqual(['CH gap on Hawkner', 'Letters CH gap on Brackwyn']);

    // The letters chain recovers (slot A calls): its gap goes and nothing numbers-side is touched or re-spoken.
    say(9.8, ooc('Aldenmar', 'AAA CH Brackwyn - Mana 85%'));
    at(10);
    const l2 = lets();
    api.set(l2);
    for (let i = 0; i < 4; i++) { nb.run(n, Date.now()); api.renderLetters(); }
    expect(dom.letters.innerHTML).not.toContain('gaprow');
    expect(nb.gapEl.cls.has('show')).toBe(true);
    expect(said.length).toBe(2);

    // …and when IT goes overdue it speaks again, once, without the numbers chain repeating itself.
    at(9.8 + 3 + 0.5);
    api.set(lets());
    for (let i = 0; i < 4; i++) { nb.run(n, Date.now()); api.renderLetters(); }
    expect(said.filter(s => s === 'Letters CH gap on Brackwyn').length).toBe(2);
    expect(said.filter(s => s === 'CH gap on Hawkner').length).toBe(1);
  });
  it('a letters pivot and a numbers gap do not suppress each other', () => {
    twoChains();
    const { api, dom, said } = boot();
    const nb = bootNumbers(said);
    at(9.6);
    nb.run(nums(), Date.now());
    at(10.6);
    api.set(lets()); api.renderLetters();
    expect(said.filter(s => /^Letters pivot/.test(s)).length).toBe(1);
    expect(said).toContain('CH gap on Hawkner');
    expect(dom.letters.innerHTML).toContain('pivotrow');
  });
  it('with no letters chain nothing is drawn or spoken, and the alert state resets', () => {
    twoChains();
    const { api, dom, said } = boot();
    at(10.6); api.set(lets()); api.renderLetters();
    const spoke = said.length;
    api.set(null); api.renderLetters();
    expect(dom.letters.innerHTML).toBe('');
    api.set(lets()); api.renderLetters();            // the chain comes back: its alerts are new again
    expect(said.length).toBe(spoke * 2);
  });
  it('the letters alert code never touches the numbers chain\'s state (comment-stripped source)', () => {
    const code = stripJs(sliceBlock(HTML, '  var _lAlert = {', '\n  function lettersBlockHtml'));
    expect(code).not.toMatch(/_gapKey|_spokeSoon|_spokeLate|_lastPivotKey|_leadSec\s*=[^=]/);
  });
  it('letters lines queue behind what is being said; the numbers chain\'s lines still cut in as before', () => {
    // The real speakGap against a fake speechSynthesis: with two chains, a letters pivot + gap in one frame must both play,
    // and must not cut off a numbers line already speaking.
    const calls = [];
    const window = { speechSynthesis: { cancel: () => calls.push('cancel'), speak: (u) => calls.push('speak:' + u.text) } };
    function SpeechSynthesisUtterance(t) { this.text = t; }
    const { speakGap } = evalWith({ window, SpeechSynthesisUtterance },
      'var _muted = false; function _wpMutedNow(){ return false; }\n' + sliceBlock(HTML, '  function speakGap(text, queue){', '\n  }\n'));
    speakGap('CH gap on Hawkner');
    speakGap('Letters pivot — Corvale instead of Brackwyn.', true);
    speakGap('Letters CH gap on Brackwyn', true);
    expect(calls).toEqual(['cancel', 'speak:CH gap on Hawkner', 'speak:Letters pivot — Corvale instead of Brackwyn.', 'speak:Letters CH gap on Brackwyn']);
    expect(stripJs(HTML)).toMatch(/speakGap\(al\.say\[si\], true\)/);
  });
});

function evalWith(scope, code) {
  const names = Object.keys(scope);
  return new Function(...names, code + '\nreturn { speakGap };')(...names.map(n => scope[n]));
}
