// test/zeal-builds-admin.test.js — officers edit the guild's Zeal builds on /admin/overlays.
//
// The validator mirrors Mimic's cleanGuildBuilds, but REJECTS a bad entry with a message. The save writes only the
// zeal_builds column (plus audit columns), so the tuning map and class sets are never touched.
// Comments are stripped before any text assertion.
//
// Run: npx vitest run test/zeal-builds-admin.test.js

import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ROOT, readSource, stripJs } from './_source-slice.js';
import { cleanZealBuilds, ZEAL_BUILDS_MAX } from '../web/app/admin/overlays/zealBuilds.ts';

const good = (over = {}) => ({ id: 'wp', label: 'Pack build', repo: 'some-owner/zeal-fork', tag: 'rolling', ...over });

describe('cleanZealBuilds', () => {
  it('a valid list passes untouched', () => {
    const list = [good(), good({ id: 'b2', repo: 'o/n', tag: 'v1.2.3', prefix: 'pk', note: 'hi', hidden: true })];
    const { builds, errors } = cleanZealBuilds(list);
    expect(errors).toEqual([]);
    expect(builds).toEqual([
      { id: 'wp', label: 'Pack build', repo: 'some-owner/zeal-fork', tag: 'rolling' },
      { id: 'b2', label: 'Pack build', repo: 'o/n', tag: 'v1.2.3', prefix: 'pk', note: 'hi', hidden: true },
    ]);
  });

  it('label defaults to the repo and is trimmed and capped', () => {
    expect(cleanZealBuilds([good({ label: '   ' })]).builds[0].label).toBe('some-owner/zeal-fork');
    expect(cleanZealBuilds([good({ label: ' x '.padEnd(300, 'y') })]).builds[0].label.length).toBeLessThanOrEqual(120);
  });

  it('prefix is lowercased, stripped to [a-z0-9] and capped at 16; blank is omitted', () => {
    expect(cleanZealBuilds([good({ prefix: 'Pk-Z_9!' })]).builds[0].prefix).toBe('pkz9');
    expect(cleanZealBuilds([good({ prefix: 'a'.repeat(30) })]).builds[0].prefix).toBe('a'.repeat(16));
    expect('prefix' in cleanZealBuilds([good({ prefix: '  ' })]).builds[0]).toBe(false);
  });

  it('a bad repo, a bad tag and a bad id are rejected with a message', () => {
    for (const bad of [{ repo: 'no-slash' }, { repo: 'a/b/c' }, { tag: 'has space' }, { tag: '' }, { id: 'bad id' }, { id: '' }]) {
      const { builds, errors } = cleanZealBuilds([good(bad)]);
      expect(builds).toEqual([]);
      expect(errors.length).toBe(1);
      expect(errors[0]).toMatch(/^Build 1:/);
    }
  });

  it('a duplicate id is rejected', () => {
    const { builds, errors } = cleanZealBuilds([good(), good({ repo: 'o/other' })]);
    expect(builds.length).toBe(1);
    expect(errors.join(' ')).toMatch(/"wp" is used twice/);
  });

  it('more than 8 entries is rejected', () => {
    const list = Array.from({ length: ZEAL_BUILDS_MAX + 1 }, (_, i) => good({ id: `b${i}` }));
    expect(cleanZealBuilds(list).errors.join(' ')).toMatch(/At most 8/);
    expect(cleanZealBuilds(list.slice(0, 8)).errors).toEqual([]);
  });

  it('a non-list is an error, not a crash', () => {
    expect(cleanZealBuilds(null).errors.length).toBe(1);
  });
});

describe('page.tsx save action', () => {
  const src = stripJs(readSource(path.join(ROOT, 'web/app/admin/overlays/page.tsx')));
  const start = src.indexOf('async function saveZealBuilds');
  const action = src.slice(start, src.indexOf('async function', start + 10) === -1 ? undefined : src.indexOf('async function', start + 10))
    .split('\nconst DANGER_NOTES')[0];

  it('found the action', () => { expect(start).toBeGreaterThan(-1); });
  it('is officer-gated and validates before writing', () => {
    expect(action).toMatch(/isOfficer\(user\.id\)/);
    expect(action.indexOf('cleanZealBuilds')).toBeGreaterThan(-1);
    expect(action.indexOf('cleanZealBuilds')).toBeLessThan(action.indexOf('.upsert('));
  });
  it('upserts zeal_builds and does not write tuning or class_sets', () => {
    expect(action).toMatch(/zeal_builds:\s*builds/);
    expect(action).not.toMatch(/\btuning\b\s*[,:]/);
    expect(action).not.toMatch(/class_sets/);
  });
  it('revalidates the page', () => {
    expect(action).toMatch(/revalidatePath\('\/admin\/overlays'\)/);
  });
});
