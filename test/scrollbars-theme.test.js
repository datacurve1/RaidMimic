// test/scrollbars-theme.test.js — scrollbars in the theme, not Windows' grey ones (the guild lead, 2026-12-01: "These default
// scrollbars are ugly and don't match theme"). Every Mimic window gets the rule from the preload's injected stylesheet; the agent
// dashboard carries the same rule itself (it is also opened in a plain browser). Both use the theme's dim grey at an alpha, no new hex.
//
// Mutation-check (by hand): drop `+ _WP_SCROLL_CSS` from the preload's stylesheet and the first test fails.
//
// Run: npx vitest run test/scrollbars-theme.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, stripJs, stripCss, ROOT } from './_source-slice.js';

const PRE = stripJs(readSource(path.join(ROOT, 'apps', 'mimic', 'preload.js')));
const DASH = readSource(path.join(ROOT, 'packages', 'wolfpack-logsync', 'dashboard.html'));

describe('themed scrollbars', () => {
  it('every Mimic window: the preload defines the rule and puts it in the stylesheet it injects', () => {
    expect(PRE).toMatch(/const _WP_SCROLL_CSS = '::-webkit-scrollbar\{width:10px;height:10px\}'/);
    expect(PRE).toMatch(/::-webkit-scrollbar-thumb\{background-color:rgba\(110,118,129,0\.55\);/);
    expect(PRE).toMatch(/\+ _WP_NAME_CSS\s*\+ _WP_SCROLL_CSS\s*\+ \(WP_IS_DOCKED \? '' : _WP_OPACITY_CSS\);\s*document\.head\.appendChild\(st\);/);
  });
  it('the dashboard: the same thumb, and the "On this tab" strip names its colour (scrollbar-width would otherwise win)', () => {
    const css = stripCss(DASH);
    expect(css).toMatch(/::-webkit-scrollbar-thumb \{ background-color:rgba\(110,118,129,0\.55\); border:2px solid transparent; background-clip:padding-box; border-radius:6px; \}/);
    expect(css).toMatch(/scrollbar-width:thin; scrollbar-color:rgba\(110,118,129,0\.55\) transparent; \}/);
  });
});
