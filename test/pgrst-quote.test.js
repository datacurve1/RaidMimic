// test/pgrst-quote.test.js — typed text inside a PostgREST `.or()` filter string is quoted (the guild lead, 2026-12-04: "do
// these search fields prune for malicious sql injection or prompt inputs?").
//
// `.eq()` / `.ilike()` send values as parameters and are safe. A value written INTO an `.or('name.ilike.<v>')` string is
// read as filter syntax unless it is quoted, so the mob-name searches now quote it. Checked against the REST API on
// 2026-12-04: a quoted wildcard search still finds its mob, and filter punctuation inside the quotes is plain text.
//
// Run: npx vitest run test/pgrst-quote.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, stripJs } from './_source-slice.js';
import { pgrstQuote } from '../web/lib/pgrstQuote.ts';

describe('pgrstQuote', () => {
  it('wraps a value in double quotes so , ( ) . : are literal', () => {
    expect(pgrstQuote('%a,b.c%')).toBe('"%a,b.c%"');
    expect(pgrstQuote('%a(b)c:d%')).toBe('"%a(b)c:d%"');
  });
  it('escapes a double quote and a backslash inside', () => {
    expect(pgrstQuote('a"b')).toBe('"a\\"b"');
    expect(pgrstQuote('a\\b')).toBe('"a\\\\b"');
  });
});

describe('every .or() built from typed text uses it', () => {
  const read = (p) => stripJs(fs.readFileSync(path.join(ROOT, p), 'utf8'));
  it('the site search (dropdown and /search page) and /db', () => {
    expect(read('web/app/search/page.tsx')).toMatch(/\.or\(`name\.ilike\.\$\{pgrstQuote\(like\)\},name\.ilike\.\$\{pgrstQuote\(like\.replace\(\/ \/g, '_'\)\)\}`\)/);
    expect(read('web/app/api/search/route.ts')).toMatch(/\.or\(`name\.ilike\.\$\{pgrstQuote\(like\)\},name\.ilike\.\$\{pgrstQuote\(like\.replace\(\/ \/g, '_'\)\)\}`\)/);
    expect(read('web/app/db/page.tsx')).toMatch(/\.or\(`name\.ilike\.\$\{pgrstQuote\(like\)\},name\.ilike\.\$\{pgrstQuote\(likeUnderscored\)\}`\)/);
  });
  it('no other .or() under web/ interpolates raw request text (names there are letters-only or ids)', () => {
    // A guard for the next one: an .or() with ${like} / ${q} / ${term} must go through pgrstQuote.
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
    } };
    walk(path.join(ROOT, 'web'));
    const bad = [];
    for (const f of files) {
      const s = stripJs(fs.readFileSync(f, 'utf8'));
      for (const m of s.matchAll(/\.or\(`[^`]*`\)/g)) {
        if (/\$\{(like|q|term|query|search|needle|likeUnderscored)\b/.test(m[0])) bad.push(path.relative(ROOT, f) + ': ' + m[0].slice(0, 80));
      }
    }
    expect(bad).toEqual([]);
  });
});
