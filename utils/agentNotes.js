// Release notes carried inside the agent file (the guild lead, 2026-12-07: "agent updates should carry what they contain
// so the user can review on their mimic"). packages/wolfpack-logsync/index.js holds, between two marker lines,
//   const AGENT_NOTES = { "4.0.163": ["…"], … };
// as strict JSON, newest first. The update manifest downloads that file already; this reads the block out of it.
// An older agent file has no block, so every failure here is quiet and returns [].

const BEGIN = '// ── AGENT_NOTES BEGIN ──';
const END = '// ── AGENT_NOTES END ──';
const KEEP = 10;
const MAX_ITEMS = 4;
const MAX_LEN = 200;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

function cmpVersion(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

// index.js text -> [{ version, items }], newest first, at most 10. Never throws.
function parseAgentNotes(src) {
  try {
    if (typeof src !== 'string') return [];
    const lines = src.split(/\r?\n/);
    const b = lines.findIndex(l => l.trim() === BEGIN);
    const e = lines.findIndex(l => l.trim() === END);
    if (b < 0 || e <= b) return [];
    const body = lines.slice(b + 1, e).join('\n').trim()
      .replace(/^const\s+AGENT_NOTES\s*=\s*/, '').replace(/;\s*$/, '');
    const obj = JSON.parse(body);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
    const out = [];
    for (const [version, items] of Object.entries(obj)) {
      if (!VERSION_RE.test(version) || !Array.isArray(items)) continue;
      if (items.length < 1 || items.length > MAX_ITEMS) continue;
      if (!items.every(s => typeof s === 'string' && s.length > 0 && s.length <= MAX_LEN)) continue;
      out.push({ version, items });
    }
    return out.sort((p, q) => cmpVersion(q.version, p.version)).slice(0, KEEP);
  } catch { return []; }
}

// Optional `have=<version>` on the request URL: keep only versions newer than it. A missing or invalid value keeps all.
function notesNewerThan(notes, have) {
  const list = Array.isArray(notes) ? notes : [];
  if (typeof have !== 'string' || !VERSION_RE.test(have)) return list;
  return list.filter(n => cmpVersion(n.version, have) > 0);
}

function haveFromUrl(url) {
  const m = /[?&]have=([^&]*)/.exec(String(url || ''));
  if (!m) return null;
  // A malformed escape (`?have=%`) must not throw: the route is unauthenticated and an exception there left the request
  // unanswered and raised an error line (Tribunal, Flame, 2026-12-07). Junk then fails the version check and means "all".
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

module.exports = { parseAgentNotes, notesNewerThan, haveFromUrl, BEGIN, END };
