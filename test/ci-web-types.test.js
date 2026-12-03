// test/ci-web-types.test.js — CI type-checks the website before a merge (the guild lead, 2026-12-02: "we need to diagnose
// this so we don't need to do this in the future"; DECISIONS §670). A missing field in web/lib/roadmapData.ts passed every
// CI check, then failed `next build`'s type check on Vercel for every production deploy from web v2.2.42 to v2.2.48, and
// wolfpack.quest stayed on the last good build with nobody told. This pins the job that now catches it.
//
// Run: npx vitest run test/ci-web-types.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './_source-slice.js';

const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'test.yml'), 'utf8')
  .split('\n').filter(l => !/^\s*#/.test(l)).join('\n');

describe('CI type-checks web/', () => {
  it('test.yml has a web-types job that installs web/ and runs tsc --noEmit', () => {
    const job = yml.slice(yml.indexOf('\n  web-types:'));
    expect(yml).toMatch(/\n {2}web-types:\n/);
    expect(job).toMatch(/npm ci --prefix web/);
    expect(job).toMatch(/working-directory: web\n\s+run: npx tsc --noEmit -p \./);
  });
  it('runs on pull requests, so a type error fails the PR instead of production', () => {
    expect(yml).toMatch(/^on:\n {2}pull_request:/m);
  });
  it('web/ declares the TypeScript it checks with', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'web', 'package.json'), 'utf8'));
    expect({ ...pkg.dependencies, ...pkg.devDependencies }.typescript).toBeTruthy();
  });
});
