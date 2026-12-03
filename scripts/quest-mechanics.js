// scripts/quest-mechanics.js — boss tricks that exist only in the server's quest scripts, found by reading a
// per-NPC script as text (nothing is executed). Used by scripts/quest-scripted-extract.js, which writes the
// result into data/quest-scripted.json as `mechanics`; Mob Info shows each one on the target.
//
// Conservative on purpose: a pattern is emitted only when every part of it is literal in the script, and a
// script that does something similar in a shape these regexes do not recognise is skipped, not guessed at.
//   hate_drop   `math.random() < p` inside a repeating timer, then `SetHate(target, ... hate * m ...)`
//               -> { type, pct: m*100, every_s: 1/p x the timer's period, script }
//   hate_wipe   `WipeHateList()` directly under ONE coordinate test (`if ( e.self:GetX() < -137 )`)
//               -> { type, axis, op, value, script }
//   reset_heal  event_combat's leave branch: `GMMove` home + `SetHP(GetHP() + floor(GetMaxHP() * m))`
//               -> { type, pct: m*100, below_hp_pct?, script }  (below_hp_pct: the `ratio < N` half of the gate)
// Every entry's `script` is `<zone>/<file>.lua:<line>` of the call that does it.

// Blank out comments but keep every newline, so line numbers stay true.
function stripLua(src) {
  let s = src.replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, m => m.replace(/[^\n]/g, ' '));
  let res = '';
  for (const line of s.split('\n')) {
    let inS = null, cut = -1;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inS) { if (c === '\\') i++; else if (c === inS) inS = null; }
      else if (c === '"' || c === "'") inS = c;
      else if (c === '-' && line[i + 1] === '-') { cut = i; break; }
    }
    res += (cut < 0 ? line : line.slice(0, cut)) + '\n';
  }
  return res.slice(0, -1);
}

const num = (t) => { const v = Number(String(t).trim()); return Number.isFinite(v) ? v : null; };
// "0.05", "1/45", "(1.0 / 45.0)" -> number, else null
function literalChance(expr) {
  const m = String(expr).trim().replace(/^\(\s*|\s*\)$/g, '').match(/^(\d*\.?\d+)(?:\s*\/\s*(\d*\.?\d+))?$/);
  if (!m) return null;
  const v = m[2] ? num(m[1]) / num(m[2]) : num(m[1]);
  return v > 0 && v < 1 ? v : null;
}
const roundPct = (v) => Math.round(v * 1e6) / 1e4;   // 0.01 -> 1, 0.3 -> 30, no float tails

// s: the script text (comments are stripped here); rel: '<zone>/<file>.lua' for the cite.
function detectMechanics(src, rel) {
  const lines = stripLua(src).split('\n');
  const text = lines.join('\n');
  const out = [];
  const at = (i) => rel + ':' + (i + 1);

  // The repeating timers the script starts, name -> period ms.
  const periods = new Map();
  for (const m of text.matchAll(/eq\.set_timer\(\s*"([^"]+)"\s*,\s*(\d+)\s*\)/g)) periods.set(m[1], Number(m[2]));

  lines.forEach((ln, i) => {
    // hate_drop: the SetHate line, a chance test above it, and the timer branch that holds both.
    const sh = ln.match(/:SetHate\(\s*[\w.]+\s*,\s*math\.max\(\s*1\s*,\s*math\.floor\(\s*hate\s*\*\s*(\d*\.?\d+)\s*\)\s*\)\s*\)/);
    if (sh) {
      let chance = null, timer = null;
      for (let j = i - 1; j >= 0 && i - j <= 15; j--) {
        const r = lines[j].match(/math\.random\(\s*\)\s*<\s*(\([^)]*\)|[\d./]+)/);
        if (r && chance === null) chance = literalChance(r[1]);
        const t = lines[j].match(/e\.timer\s*==\s*"([^"]+)"/);
        if (t) { timer = t[1]; break; }
      }
      if (chance !== null && timer && periods.has(timer)) {
        out.push({ type: 'hate_drop', pct: roundPct(Number(sh[1])), every_s: Math.round(periods.get(timer) / 1000 / chance), script: at(i) });
      }
    }

    // hate_wipe: only when the `if` right above it is a single coordinate test.
    if (/:WipeHateList\(\s*\)/.test(ln)) {
      for (let j = i - 1; j >= 0 && i - j <= 4; j--) {
        if (!/^\s*if\b/.test(lines[j])) continue;
        const tests = [...lines[j].matchAll(/:Get([XYZ])\(\)\s*([<>]=?)\s*(-?\d+(?:\.\d+)?)/g)];
        if (tests.length === 1 && !/\b(and|or)\b/.test(lines[j].replace(/^\s*if\s*\(/, ''))) {
          out.push({ type: 'hate_wipe', axis: tests[0][1].toLowerCase(), op: tests[0][2], value: Number(tests[0][3]), script: at(i) });
        }
        break;
      }
    }

    // reset_heal: the heal line, with the home warp just above it.
    const hp = ln.match(/:SetHP\(\s*[\w.:]*GetHP\(\)\s*\+\s*math\.floor\(\s*[\w.:]*GetMaxHP\(\)\s*\*\s*(\d*\.?\d+)\s*\)\s*\)/);
    if (hp) {
      let warp = false, below = null;
      for (let j = i - 1; j >= 0 && i - j <= 3; j--) {
        if (/:GMMove\(/.test(lines[j])) warp = true;
        const g = lines[j].match(/\bratio\s*<\s*(\d+)\s+or\b/);
        if (g) below = Number(g[1]);
      }
      if (warp) out.push({ type: 'reset_heal', pct: roundPct(Number(hp[1])), ...(below !== null ? { below_hp_pct: below } : {}), script: at(i) });
    }
  });
  return out;
}

module.exports = { detectMechanics, stripLua };
