// test/agent-wake-capture.test.js — Wake the Dead capture: arm on the local begin-cast, keep ~75s, write a local file.
//
// Behaviour, not text: the real wakeCapTap / wakeCapFlush / wakeCapStatus from the agent, run against a real temp
// directory, with parseEqTimestamp and STATS_FILE supplied by the harness. Character and pet names are invented.
//
// Run: npx vitest run test/agent-wake-capture.test.js

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, AGENT_INDEX } from './_source-slice.js';

const src = readSource(AGENT_INDEX);
const tsBlock = sliceBlock(src, 'const TS_RX =', '  return isNaN(d.getTime()) ? null : d;\n}');
const wakeBlock = sliceBlock(src, '// ── Wake the Dead capture ', '// ── end Wake the Dead capture ');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wake-cap-'));
afterAll(() => { try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* best effort */ } });

function load(dir) {
  // eslint-disable-next-line no-new-func
  const make = new Function('fs', 'path', 'STATS_FILE',
    tsBlock + '\n' + wakeBlock + '\nreturn { wakeCapTap, wakeCapFlush, wakeCapStatus, WAKE_CAP_MAX_LINES, WAKE_CAP_WINDOW_MS };');
  return make(fs, path, path.join(dir, 'logsync.stats.json'));
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BASE = new Date(2026, 11, 2, 20, 31, 0).getTime();   // local time, like the real log
function stamp(offsetSec) {
  const d = new Date(BASE + offsetSec * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `[${DAYS[d.getDay()]} ${MONS[d.getMonth()]} ${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} ${d.getFullYear()}]`;
}
const at = (sec, msg) => `${stamp(sec)} ${msg}`;
const BEGIN = at(0, 'You begin casting Wake the Dead.');

let dir, cap;
beforeEach(() => { dir = fs.mkdtempSync(path.join(tmpRoot, 'd-')); cap = load(dir); });

const files = () => fs.readdirSync(dir).filter(f => f.startsWith('wake_capture_'));

describe('wake capture: arming', () => {
  it('does nothing for ordinary lines, other casts and bystander text', () => {
    cap.wakeCapTap(at(0, 'a gnoll pup hits YOU for 12 points of damage.'), 'Aldenmar');
    cap.wakeCapTap(at(1, 'You begin casting Minor Shielding.'), 'Aldenmar');
    cap.wakeCapTap(at(2, 'Brackwyn begins to cast a spell. Wake the Dead'), 'Aldenmar');
    cap.wakeCapTap(at(3, 'You begin casting Wake the Dead Again.'), 'Aldenmar');
    expect(cap.wakeCapStatus()).toBeNull();
    expect(files()).toEqual([]);
  });

  it('arms on the exact local begin-cast and starts recording', () => {
    cap.wakeCapTap(BEGIN, 'Aldenmar');
    const st = cap.wakeCapStatus();
    expect(st.capturing).toHaveLength(1);
    expect(st.capturing[0]).toMatchObject({ character: 'Aldenmar', lines: 1 });
  });
});

describe('wake capture: recording', () => {
  it('keeps the begin line plus pet combat inside 75s, drops the line after the window, writes one file', () => {
    cap.wakeCapTap(BEGIN, 'Aldenmar');
    cap.wakeCapTap(at(5,  'a skeleton pet hits a gnoll pup for 41 points of damage.'), 'Aldenmar');
    cap.wakeCapTap(at(30, 'a gnoll pup hits a skeleton pet for 9 points of damage.'), 'Aldenmar');
    cap.wakeCapTap(at(74, 'a skeleton pet has been slain by a gnoll pup!'), 'Aldenmar');
    cap.wakeCapTap(at(80, 'a line after the window.'), 'Aldenmar');          // closes the capture, not kept
    const f = files();
    expect(f).toHaveLength(1);
    expect(f[0]).toMatch(/^wake_capture_Aldenmar_.*\.log$/);
    const body = fs.readFileSync(path.join(dir, f[0]), 'utf8').trim().split('\n');
    expect(body).toHaveLength(4);
    expect(body[0]).toBe(BEGIN);
    expect(body.join('\n')).not.toContain('after the window');
    const st = cap.wakeCapStatus();
    expect(st.capturing).toEqual([]);
    expect(st.last).toMatchObject({ character: 'Aldenmar', lines: 4, file: f[0], error: null, truncated: false });
  });

  it('wakeCapFlush (the quiet-log timer path) writes what is buffered', () => {
    cap.wakeCapTap(BEGIN, 'Aldenmar');
    cap.wakeCapTap(at(2, 'a skeleton pet hits a gnoll pup for 7 points of damage.'), 'Aldenmar');
    cap.wakeCapFlush('aldenmar');
    expect(files()).toHaveLength(1);
    cap.wakeCapFlush('aldenmar');                       // idempotent
    expect(files()).toHaveLength(1);
  });

  it('is bounded: 5000 in-window lines produce a file of exactly the cap, flagged truncated', () => {
    cap.wakeCapTap(BEGIN, 'Aldenmar');
    for (let i = 0; i < 5000; i++) cap.wakeCapTap(at(10, `a skeleton pet hits a gnoll pup for ${i} points of damage.`), 'Aldenmar');
    const f = files();
    expect(f).toHaveLength(1);
    const lines = fs.readFileSync(path.join(dir, f[0]), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(cap.WAKE_CAP_MAX_LINES);
    expect(cap.wakeCapStatus().last.truncated).toBe(true);
  });

  it('keeps tells and guild chat out of the file', () => {
    cap.wakeCapTap(BEGIN, 'Aldenmar');
    cap.wakeCapTap(at(3, "Brackwyn tells you, 'private words'"), 'Aldenmar');
    cap.wakeCapTap(at(4, "You told Brackwyn, 'private reply'"), 'Aldenmar');
    cap.wakeCapTap(at(5, "Corvale tells the guild, 'guild words'"), 'Aldenmar');
    cap.wakeCapTap(at(6, 'a skeleton pet hits a gnoll pup for 3 points of damage.'), 'Aldenmar');
    cap.wakeCapFlush('aldenmar');
    const body = fs.readFileSync(path.join(dir, files()[0]), 'utf8');
    expect(body).not.toMatch(/private|guild words/);
    expect(body).toContain('a skeleton pet hits a gnoll pup');
  });

  it('captures per character and does not cross them', () => {
    cap.wakeCapTap(BEGIN, 'Aldenmar');
    cap.wakeCapTap(at(2, 'Rethlan line that belongs to another log.'), 'Rethlan');
    cap.wakeCapTap(at(3, 'a skeleton pet hits a gnoll pup for 5 points of damage.'), 'Aldenmar');
    cap.wakeCapFlush('aldenmar');
    const body = fs.readFileSync(path.join(dir, files()[0]), 'utf8');
    expect(body).not.toContain('Rethlan');
    expect(cap.wakeCapStatus().capturing).toEqual([]);
  });
});

describe('wake capture: degradation', () => {
  it('an unwritable state directory never throws; the failure lands in the status', () => {
    const bad = load(path.join(dir, 'does', 'not', 'exist'));
    expect(() => {
      bad.wakeCapTap(BEGIN, 'Aldenmar');
      bad.wakeCapTap(at(2, 'a skeleton pet hits a gnoll pup for 5 points of damage.'), 'Aldenmar');
      bad.wakeCapFlush('aldenmar');
    }).not.toThrow();
    const st = bad.wakeCapStatus();
    expect(st.last.file).toBeNull();
    expect(st.last.error).toBeTruthy();
  });

  it('junk input never throws', () => {
    expect(() => { cap.wakeCapTap(null, 'Aldenmar'); cap.wakeCapTap('x', null); cap.wakeCapTap(undefined, undefined); }).not.toThrow();
  });
});

describe('wake capture: wiring (text, comments stripped)', () => {
  const code = stripJs(src);
  it('the tail callback taps right after _noteOwnRawLine and the state object serves the status', () => {
    expect(code).toMatch(/_noteOwnRawLine\(line, b\.character\);[^\n]*\n\s*wakeCapTap\(line, b\.character\);/);
    expect(code).toMatch(/wakeCapture:\s+wakeCapStatus\(\)/);
  });
  it('nothing in the capture block queues an upload or touches the encounter builders', () => {
    const block = stripJs(wakeBlock);
    expect(block).not.toMatch(/enqueueUpload|fetch\(|https?\.request|\.builder|noteSelfCast|parseEvent/);
  });
});
