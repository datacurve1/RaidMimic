// docs/wiki is published to the GitHub wiki by .github/workflows/publish-wiki.yml.
// A broken sidebar link or a dead image is invisible until someone reads the wiki,
// and a wiki page is public: no member mentions, no private build talk.
//
// Run: npx vitest run test/wiki-pages.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIKI = path.join(ROOT, 'docs', 'wiki');
const files = fs.readdirSync(WIKI).filter(f => f.endsWith('.md')).sort();
const pages = new Set(files.map(f => f.replace(/\.md$/, '')));
const read = f => fs.readFileSync(path.join(WIKI, f), 'utf8');

// Every [text](target) and ![alt](target) in a page, code fences ignored.
function links(md) {
  const text = md.replace(/```[\s\S]*?```/g, '');
  return [...text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)/g)].map(m => m[1]);
}
const internal = t => !/^[a-z][a-z0-9+.-]*:/i.test(t) && !t.startsWith('#');

describe('docs/wiki', () => {
  it('has the core pages', () => {
    for (const p of ['Home', '_Sidebar', '_Footer']) expect(pages.has(p), p).toBe(true);
  });

  it('every page linked from _Sidebar exists', () => {
    const targets = links(read('_Sidebar.md')).filter(internal);
    expect(targets.length).toBeGreaterThan(10);
    for (const t of targets) expect(pages.has(t.split('#')[0]), `sidebar link ${t}`).toBe(true);
  });

  it('every page is reachable from the sidebar', () => {
    const linked = new Set(links(read('_Sidebar.md')).filter(internal).map(t => t.split('#')[0]));
    for (const p of pages) if (!p.startsWith('_')) expect(linked.has(p), `${p} is not in _Sidebar`).toBe(true);
  });

  for (const f of files) {
    describe(f, () => {
      const md = read(f);

      it('internal wiki links resolve to a page', () => {
        for (const t of links(md).filter(internal)) expect(pages.has(t.split('#')[0]), `${f} -> ${t}`).toBe(true);
      });

      it('repo images and blob links point at files that exist', () => {
        for (const t of links(md)) {
          const m = t.match(/^https:\/\/(?:raw\.githubusercontent\.com\/davehess\/RaidMimic\/main|github\.com\/davehess\/RaidMimic\/(?:blob|tree)\/main)\/([^#?]+)/);
          if (m) expect(fs.existsSync(path.join(ROOT, m[1])), `${f} -> ${m[1]}`).toBe(true);
        }
      });

      it('has no @ mentions and no Discord ids', () => {
        const text = md.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
        expect(text, `${f} has an @ mention`).not.toMatch(/(^|[\s(])@[A-Za-z0-9_]/);
        expect(md, `${f} has a Discord id`).not.toMatch(/\b\d{17,20}\b/);
      });

      it('does not mention a modified or uncapped Zeal', () => {
        expect(md, f).not.toMatch(/\b(forks?|forked|uncapped|test build|modified zeal)\b/i);
      });
    });
  }

  it('no page uses a screenshot that is not safe for the public wiki', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/shots\/(zeal|sync)\.webp/);
  });
});
