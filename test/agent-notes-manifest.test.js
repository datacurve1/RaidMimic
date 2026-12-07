// The agent update manifest carries each version's release notes (the guild lead, 2026-12-07: "agent updates should
// carry what they contain so the user can review on their mimic"). The parser and the `have` filter are run for real;
// the manifest wiring in index.js is a text check with comments stripped.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ROOT, readSource, stripJs } from './_source-slice.js';

const require = createRequire(import.meta.url);
const { parseAgentNotes, notesNewerThan, haveFromUrl, BEGIN, END } = require('../utils/agentNotes.js');

const wrap = (obj, body) => `x();\n${BEGIN}\nconst AGENT_NOTES = ${body ?? JSON.stringify(obj, null, 2)};\n${END}\ny();\n`;

describe('parseAgentNotes', () => {
  it('reads a good block, newest first by semver (not by text)', () => {
    const out = parseAgentNotes(wrap({ '4.0.9': ['a'], '4.0.163': ['b', 'c'], '4.0.20': ['d'] }));
    expect(out).toEqual([
      { version: '4.0.163', items: ['b', 'c'] },
      { version: '4.0.20', items: ['d'] },
      { version: '4.0.9', items: ['a'] },
    ]);
  });

  it('keeps the newest 10', () => {
    const o = {};
    for (let i = 1; i <= 14; i++) o[`4.0.${i}`] = ['n'];
    const out = parseAgentNotes(wrap(o));
    expect(out).toHaveLength(10);
    expect(out[0].version).toBe('4.0.14');
    expect(out[9].version).toBe('4.0.5');
  });

  it('returns [] for a missing block, one marker, reversed markers, malformed JSON, non-strings', () => {
    expect(parseAgentNotes('const a = 1;\n')).toEqual([]);
    expect(parseAgentNotes(`${BEGIN}\nconst AGENT_NOTES = {"4.0.1":["a"]};\n`)).toEqual([]);
    expect(parseAgentNotes(`${END}\nconst AGENT_NOTES = {"4.0.1":["a"]};\n${BEGIN}\n`)).toEqual([]);
    expect(parseAgentNotes(wrap(null, '{ "4.0.1": ["a",], }'))).toEqual([]);
    expect(parseAgentNotes(wrap(null, '[1,2]'))).toEqual([]);
    expect(parseAgentNotes(undefined)).toEqual([]);
    expect(parseAgentNotes(null)).toEqual([]);
  });

  it('skips bad entries and keeps the good ones', () => {
    const out = parseAgentNotes(wrap({
      '4.0.5': ['ok'],
      '4.0.4': [],                              // none
      '4.0.3': ['1', '2', '3', '4', '5'],       // too many
      '4.0.2': ['x'.repeat(201)],               // too long
      '4.0.1': [7],                             // not a string
      'latest': ['bad version'],
      '4.0.0': 'not an array',
      '3.9.9': ['x'.repeat(200)],               // exactly at the cap is fine
    }));
    expect(out.map(n => n.version)).toEqual(['4.0.5', '3.9.9']);
  });

  it('only the exact marker lines open the block, not other mentions of AGENT_NOTES', () => {
    const src = `// AGENT_NOTES is read by the bot\nlet AGENT_NOTES_X = 1;\n${wrap({ '4.0.1': ['a'] })}`;
    expect(parseAgentNotes(src)).toEqual([{ version: '4.0.1', items: ['a'] }]);
  });

  it('tolerates CRLF line endings', () => {
    const out = parseAgentNotes(wrap({ '4.0.1': ['a'] }).replace(/\n/g, '\r\n'));
    expect(out).toEqual([{ version: '4.0.1', items: ['a'] }]);
  });
});

describe('have filter', () => {
  const notes = [{ version: '4.0.12', items: ['a'] }, { version: '4.0.9', items: ['b'] }, { version: '4.0.3', items: ['c'] }];
  it('keeps only versions newer than have (numeric compare)', () => {
    expect(notesNewerThan(notes, '4.0.9').map(n => n.version)).toEqual(['4.0.12']);
    expect(notesNewerThan(notes, '4.0.2').map(n => n.version)).toEqual(['4.0.12', '4.0.9', '4.0.3']);
    expect(notesNewerThan(notes, '4.0.12')).toEqual([]);
  });
  it('ignores a missing or invalid have, and a non-list', () => {
    expect(notesNewerThan(notes, null)).toEqual(notes);
    expect(notesNewerThan(notes, 'banana')).toEqual(notes);
    expect(notesNewerThan(undefined, '4.0.1')).toEqual([]);
  });
  it('reads have from the request URL', () => {
    expect(haveFromUrl('/api/agent/latest-version?channel=beta&have=4.0.9')).toBe('4.0.9');
    expect(haveFromUrl('/api/agent/latest-version?have=4.0.9&channel=beta')).toBe('4.0.9');
    expect(haveFromUrl('/api/agent/latest-version')).toBe(null);
  });
});

describe('manifest wiring in index.js', () => {
  const src = stripJs(readSource(path.join(ROOT, 'index.js')));
  const fn = (name) => { const i = src.indexOf(`function ${name}(`); return src.slice(i, src.indexOf('\n}\n', i)); };

  it('both refreshes parse the notes off the downloaded agent file', () => {
    expect(fn('_refreshAgentManifest')).toMatch(/notes: parseAgentNotes\(idxBuf\.toString\('utf8'\)\)/);
    expect(fn('_refreshAgentManifestBeta')).toMatch(/notes: parseAgentNotes\(idxBuf\.toString\('utf8'\)\)/);
  });
  it('both manifests include notes and keep their old fields', () => {
    for (const f of ['_agentManifest', '_agentManifestBeta']) {
      const b = fn(f);
      expect(b).toMatch(/notes:/);
      expect(b).toMatch(/latest_agent_version:/);
      expect(b).toMatch(/sha256:/);
    }
  });
  it('the route trims notes by have before answering', () => {
    const at = src.indexOf("req.url.startsWith('/api/agent/latest-version')");
    const route = src.slice(at, at + 2500);
    expect(route).toMatch(/manifest\.notes = notesNewerThan\(manifest\.notes, haveFromUrl\(req\.url\)\)/);
    expect(route.indexOf('notesNewerThan')).toBeLessThan(route.indexOf('JSON.stringify(manifest)'));
  });
  it('logs nothing about a missing block', () => {
    expect(readSource(path.join(ROOT, 'utils', 'agentNotes.js'))).not.toMatch(/console\./);
  });
});

describe('the end marker is matched exactly', () => {
  it('a note mentioning END inside the block does not close it early', () => {
    const out = parseAgentNotes(wrap({ '4.0.2': ['Raid END screen fixed'], '4.0.1': ['a'] }));
    expect(out.map(n => n.version)).toEqual(['4.0.2', '4.0.1']);
  });
});

describe('a malformed have never throws', () => {
  it('?have=% and a broken escape read as no filter (all notes), without an exception', () => {
    expect(() => haveFromUrl('/api/agent/latest-version?have=%')).not.toThrow();
    expect(haveFromUrl('/api/agent/latest-version?have=%')).toBeNull();
    expect(haveFromUrl('/api/agent/latest-version?have=%E0%A4%A')).toBeNull();
  });
});
