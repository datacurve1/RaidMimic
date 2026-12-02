// test/chat-fold-drift.test.js — a folded Chat window must come back to where it was, and every Chat window can fold
// (the guild lead, 2026-12-02: "each time i hide all overlays and show them again the minimized chat overlay moves further and
// further down on the screen", "I should be able to minimize both"). A grow-upward window keeps its bottom edge when it folds,
// so its top edge moves down; that move was neither undone on unfold nor taken out of the saved bounds, so each hide-all/show
// cycle pushed the window down again by the folded height.
//
// Run: npx vitest run test/chat-fold-drift.test.js

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { readSource, sliceBlock, evalBlock, stripJs, ROOT } from './_source-slice.js';

const main = readSource(path.join(ROOT, 'apps', 'mimic', 'main.js'));

const { _foldWindow } = evalBlock(sliceBlock(main, 'function _foldWindow(win, on) {', '\n}\n'), ['_foldWindow']);
const { _miniCapable, _isFoldKey } = evalBlock(
  sliceBlock(main, 'const _MINI_KEYS = [', '\n') + '\n'
  + sliceBlock(main, 'const _FOLD_KEYS = [', '\n') + '\n'
  + sliceBlock(main, 'function _miniCapable(key) {', '\n') + '\n'
  + sliceBlock(main, 'function _isFoldKey(key) {', '\n'),
  ['_miniCapable', '_isFoldKey']);

// A stand-in BrowserWindow: just the calls _foldWindow makes.
function fakeWin(b) {
  let bounds = { ...b }, min = [200, 120];
  return {
    isDestroyed: () => false,
    getBounds: () => ({ ...bounds }),
    setBounds: (n) => { bounds = { ...bounds, ...n }; },
    getMinimumSize: () => min.slice(),
    setMinimumSize: (w, h) => { min = [w, h]; },
  };
}

describe('folding a grow-upward Chat window', () => {
  it('unfolds back to the top edge it had, however far folding moved it', () => {
    const win = fakeWin({ x: 40, y: 700, width: 420, height: 260 });
    _foldWindow(win, true);
    // what overlay-auto-height does for a grow-upward window: keep the bottom, shrink to the title row
    const b = win.getBounds(), target = 32, y = b.y + b.height - target;
    win.__wpFoldDY = (win.__wpFoldDY || 0) + (y - b.y);
    win.setBounds({ y, height: target });
    expect(win.getBounds()).toMatchObject({ y: 928, height: 32 });
    _foldWindow(win, false);
    expect(win.getBounds()).toMatchObject({ x: 40, y: 700, height: 260 });
    expect(win.__wpFoldDY).toBe(0);
  });

  it('a window that does not grow upward is untouched by the fix', () => {
    const win = fakeWin({ x: 40, y: 700, width: 420, height: 260 });
    _foldWindow(win, true);
    win.setBounds({ height: 32 });          // folds in place: the top edge stays
    _foldWindow(win, false);
    expect(win.getBounds()).toMatchObject({ y: 700, height: 260 });
  });

  it('the saved bounds of a folded window take the move back out, so a hide-all/show cycle cannot add it again', () => {
    const src = stripJs(sliceBlock(main, 'function _applyBounds(cfg, key, win) {', '\n}\n'));
    expect(src).toContain('if (win.__wpFolded && win.__wpFoldPrev) b.height = win.__wpFoldPrev.h;');
    expect(src).toContain('if (win.__wpFolded) b.y -= win.__wpFoldDY || 0;');
    expect(stripJs(main)).toContain('if (win.__wpFolded) win.__wpFoldDY = (win.__wpFoldDY || 0) + (y - bounds.y);');
  });
});

describe('every Chat window can fold', () => {
  it('a breakout (chat:b<N>) is mini-capable and folds like the Chat window', () => {
    for (const k of ['chat', 'chat:b1', 'chat:b12']) {
      expect(_miniCapable(k)).toBe(true);
      expect(_isFoldKey(k)).toBe(true);
    }
    for (const k of ['chat:main', 'chat:b', 'chat:b1x', 'chatb1', '']) expect(_isFoldKey(k)).toBe(false);
  });
});
