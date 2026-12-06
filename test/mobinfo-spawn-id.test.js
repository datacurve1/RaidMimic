// test/mobinfo-spawn-id.test.js — Target Info shows the target's spawn id (the guild lead, 2026-12-03: "TARGET info
// should have spawn ID on it as well").
//
// The agent's buildMobInfo sends target_id (Zeal's id for the target; null when the client sends none, and 0 means no
// target, never spawn zero). mobinfo.html's spawnIdHtml prints it as "#<id>" beside the name, and the mini view puts it
// in the name's tooltip. Runs the real spawnIdHtml; the wiring checks read comment-stripped source.
//
// Run: npx vitest run test/mobinfo-spawn-id.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, AGENT_INDEX, sliceBlock, evalBlock, stripJs } from './_source-slice.js';

const src = fs.readFileSync(path.join(ROOT, 'apps', 'mimic', 'mobinfo.html'), 'utf8');
const agent = fs.readFileSync(AGENT_INDEX, 'utf8');

const { spawnIdHtml } = evalBlock(
  sliceBlock(src, '  function spawnIdHtml(mi){', '\n  }\n'),
  ['spawnIdHtml'],
);

describe('Target Info spawn id', () => {
  it('prints #<id> for a positive integer id', () => {
    const h = spawnIdHtml({ target_id: 4127 });
    expect(h).toContain('>#4127</span>');
    expect(h).toContain('class="sid"');
  });

  it('prints nothing with no id, a zero id, or junk', () => {
    for (const v of [undefined, null, 0, -3, 1.5, 'abc', '']) {
      expect(spawnIdHtml({ target_id: v })).toBe('');
    }
    expect(spawnIdHtml(null)).toBe('');
  });

  it('the full view puts it beside the name, the mini view in the name tooltip', () => {
    const code = stripJs(src);
    expect(code).toMatch(/<span class="nm">'\+esc\(nm\)\+'<\/span>'\+spawnIdHtml\(mi\)/);
    expect(code).toMatch(/mini-nm wp-mini-name"' \+ \(spawnIdHtml\(mi\) \? ' title="Spawn ID #'/);
  });

  it('the agent sends target_id from the Zeal target, null unless positive', () => {
    const body = stripJs(sliceBlock(agent, 'function buildMobInfo() {', '\n}\n'));
    expect(body).toMatch(/target_id:\s*_curIdForRelay > 0 \? _curIdForRelay : null,/);
    expect(body).toMatch(/const _curIdForRelay = Number\.isFinite\(st\.target_id\) \? st\.target_id : null;/);
  });
});
