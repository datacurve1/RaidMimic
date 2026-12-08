// test/agent-notes.test.js — every agent version carries notes a raider can read, and the dashboard shows the ones this PC has
// not acknowledged (the guild lead, 2026-12-07: "agent updates should carry what they contain so the user can review on their
// mimic"). The notes live in the agent's index.js between two marker lines as strict JSON; the bot parses that text.
//
// The guard: an agent bump with no entry for its version fails here. The dashboard's selection logic and the agent's
// acknowledgement file are RUN (sliced from the shipped sources), not copied.
//
// Run: npx vitest run test/agent-notes.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, AGENT_INDEX, readSource, sliceBlock } from './_source-slice.js';

const agentSrc = readSource(AGENT_INDEX);
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'wolfpack-logsync', 'package.json'), 'utf8'));
const BEGIN = '// ── AGENT_NOTES BEGIN ──';
const END = '// ── AGENT_NOTES END ──';

// The bot's reading: the text between the markers, minus `const AGENT_NOTES =` and the trailing `;`.
export function parseNotes(src) {
  const a = src.indexOf(BEGIN), b = src.indexOf(END);
  if (a < 0 || b < a) throw new Error('markers missing');
  const body = src.slice(a + BEGIN.length, b).trim();
  const m = /^const AGENT_NOTES =\s*([\s\S]*?);$/.exec(body);
  if (!m) throw new Error('const AGENT_NOTES = {...}; shape missing');
  return JSON.parse(m[1]);
}
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const CODE_LIKE = /[a-z]+[A-Z][a-zA-Z]*\(|_[a-z]+[A-Z]|\(\)|=>/;

describe('AGENT_NOTES block', () => {
  const notes = parseNotes(agentSrc);
  const versions = Object.keys(notes);

  it('parses as strict JSON between the markers', () => {
    expect(versions.length).toBeGreaterThan(0);
  });
  it('has an entry for the current agent version (every bump carries notes)', () => {
    expect(notes[PKG.version], `packages/wolfpack-logsync/package.json is ${PKG.version}: add its AGENT_NOTES entry`).toBeTruthy();
  });
  it('covers 4.0.150 through the current version without a gap', () => {
    for (let p = 150; p <= Number(PKG.version.split('.')[2]); p++) expect(notes['4.0.' + p], '4.0.' + p).toBeTruthy();
  });
  it('is sorted newest first', () => {
    for (let i = 1; i < versions.length; i++) expect(cmp(versions[i - 1], versions[i]), versions[i - 1] + ' before ' + versions[i]).toBeGreaterThan(0);
  });
  it('holds 1-4 plain bullets of at most 200 characters per version', () => {
    for (const v of versions) {
      const items = notes[v];
      expect(Array.isArray(items) && items.length >= 1 && items.length <= 4, v + ' bullet count').toBe(true);
      for (const t of items) {
        expect(typeof t === 'string' && t.trim().length > 0, v + ' empty').toBe(true);
        expect(t.length, v + ' length').toBeLessThanOrEqual(200);
        expect(t.includes('`'), v + ' backtick').toBe(false);
        expect(CODE_LIKE.test(t), v + ' reads like code: ' + t).toBe(false);
      }
    }
  });
});

describe('the acknowledgement file (agent side)', () => {
  const block = sliceBlock(agentSrc, 'const NOTES_SEEN_FILE',
    'function _notesPayload() { return { version: AGENT_VERSION, seen: _notesSeenRead() || AGENT_VERSION, notes: AGENT_NOTES }; }');
  const load = (dir, version) => new Function('fs', 'path', '__dirname', 'AGENT_VERSION', 'AGENT_NOTES',
    block + '\nreturn { NOTES_SEEN_FILE, _notesSeenRead, _notesSeenWrite, _notesPayload };')(fs, path, dir, version, { [version]: ['x'] });
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notes-seen-'));

  it('a fresh install records the running version silently', () => {
    const dir = tmp(); const a = load(dir, '4.0.163');
    expect(fs.existsSync(path.join(dir, 'logsync.notes-seen.json'))).toBe(true);
    expect(a._notesPayload().seen).toBe('4.0.163');
  });
  it('an existing file is left alone at start, and Got it overwrites it', () => {
    const dir = tmp(); load(dir, '4.0.150');
    const a = load(dir, '4.0.163');
    expect(a._notesSeenRead()).toBe('4.0.150');
    expect(a._notesSeenWrite('4.0.163')).toBe(true);
    expect(a._notesSeenRead()).toBe('4.0.163');
  });
  it('an unreadable file reads as nothing acknowledged and is not rewritten at start', () => {
    const dir = tmp(); fs.writeFileSync(path.join(dir, 'logsync.notes-seen.json'), '{nope');
    const a = load(dir, '4.0.163');
    expect(a._notesSeenRead()).toBe(null);
    expect(fs.readFileSync(path.join(dir, 'logsync.notes-seen.json'), 'utf8')).toBe('{nope');
  });
});

describe('the dashboard card (selection logic)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'packages', 'wolfpack-logsync', 'dashboard.html'), 'utf8');
  const BLOCK = sliceBlock(html, "// ── What's new:", "// ── /What's new ──");
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const api = new Function('esc', 'document', 'morphInto', 'fetch',
    BLOCK + '\nreturn { wpNotesPending, wpNotesVersions, wpNotesPanelsHtml };')(esc, {}, () => false, () => Promise.reject(new Error('no fetch')));
  const mk = (from, to) => { const o = {}; for (let p = to; p >= from; p--) o['4.0.' + p] = ['change ' + p]; return o; };

  it('selects only versions newer than the acknowledged one, newest first', () => {
    expect(api.wpNotesPending(mk(150, 163), '4.0.160', '4.0.163', 10)).toEqual(['4.0.163', '4.0.162', '4.0.161']);
  });
  it('caps at 10 versions', () => {
    expect(api.wpNotesPending(mk(100, 163), '4.0.100', '4.0.163', 10)).toHaveLength(10);
  });
  it('shows nothing when current is acknowledged, or when nothing was ever recorded', () => {
    expect(api.wpNotesPending(mk(150, 163), '4.0.163', '4.0.163', 10)).toEqual([]);
    expect(api.wpNotesPending(mk(150, 163), null, '4.0.163', 10)).toEqual([]);
  });
  it('compares numerically, not as text (4.0.99 is older than 4.0.100)', () => {
    expect(api.wpNotesPending({ '4.0.100': ['a'], '4.0.99': ['b'] }, '4.0.99', '4.0.100', 10)).toEqual(['4.0.100']);
  });
  it('paints the card with a Got it button only when something is pending; the history list always shows the last 10', () => {
    const data = { version: '4.0.163', seen: '4.0.162', notes: mk(140, 163) };
    const card = api.wpNotesPanelsHtml(data, false);
    expect(card).toContain('Got it');
    expect(card).toContain('4.0.163');
    expect(card).not.toContain('4.0.162');
    expect(api.wpNotesPanelsHtml({ ...data, seen: '4.0.163' }, false)).toBe('');
    const hist = api.wpNotesPanelsHtml({ ...data, seen: '4.0.163' }, true);
    expect((hist.match(/<b>4\.0\.\d+<\/b>/g) || []).length).toBe(10);
    expect(api.wpNotesPanelsHtml(data, true)).toBe(api.wpNotesPanelsHtml(data, true));
  });
  it('escapes note text', () => {
    expect(api.wpNotesPanelsHtml({ version: '4.0.2', seen: '4.0.1', notes: { '4.0.2': ['<b>x</b>'] } }, false)).toContain('&lt;b&gt;');
  });
});
