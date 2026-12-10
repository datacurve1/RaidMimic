// testInstall.js — which EverQuest folders are TEST installs (Raid Mimic "Testing mode").
//
// The guild lead runs a local EQ test server: a client copy whose eqhost.txt points at this PC or the home network,
// logs eqlog_<Name>_local.txt. Nothing from it may reach the guild platform, and Mimic must never replace Zeal in it
// (a test build of Zeal is usually what that folder is for). Overlays still work against it.
//
// A folder is a test install when (a) the raider listed it (cfg.testInstalls), or (b) its eqhost.txt names this PC
// (127.0.0.1, localhost) or a private LAN address (10.x, 192.168.x, 172.16-31.x). Pure and dependency-free so
// main.js, zealUpdater.js and the tests share the one answer.

'use strict';
const fs   = require('fs');
const path = require('path');

const _LOCAL_HOST_RX = /^(?:localhost|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})$/i;

// True when one host (a bare name or address; a :port is ignored) is this PC or a private LAN address.
function hostIsLocal(host) {
  const h = String(host || '').trim().replace(/^\[|\]$/g, '').replace(/:\d+$/, '');
  return _LOCAL_HOST_RX.test(h);
}

// eqhost.txt holds "Host=<name>:<port>" lines under [LoginServer] (older clients: a bare host per line). True when any
// host it names is local/private. ";" and "#" lines are comments.
function eqhostIsLocal(text) {
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === ';' || line[0] === '#' || line[0] === '[') continue;
    const eq = line.indexOf('=');
    if (eq < 0 && /\s/.test(line)) continue;   // prose, not a host
    if (hostIsLocal(eq >= 0 ? line.slice(eq + 1) : line)) return true;
  }
  return false;
}

function _norm(p) { return String(p || '').trim().replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase(); }

const _cache = new Map();   // dir (normalised) → { sig: "size:mtimeMs", local }
// Reads <dir>/eqhost.txt; cached on size+mtime so a poll costs one stat. Missing or unreadable → false.
function _eqhostLocal(dir) {
  const file = path.join(String(dir), 'eqhost.txt');
  let st;
  try { st = fs.statSync(file); } catch { return false; }
  const sig = st.size + ':' + st.mtimeMs, key = _norm(dir);
  const hit = _cache.get(key);
  if (hit && hit.sig === sig) return hit.local;
  let local = false;
  try { local = eqhostIsLocal(fs.readFileSync(file, 'utf8')); } catch { local = false; }
  _cache.set(key, { sig, local });
  return local;
}

// 'listed' (cfg.testInstalls names the folder), 'eqhost' (eqhost.txt names a local host), or null (a real install).
function testInstallReason(dir, testInstalls) {
  if (!dir) return null;
  const d = _norm(dir);
  if (Array.isArray(testInstalls) && testInstalls.some(p => _norm(p) === d)) return 'listed';
  return _eqhostLocal(dir) ? 'eqhost' : null;
}
function isTestInstall(dir, testInstalls) { return testInstallReason(dir, testInstalls) !== null; }

module.exports = { hostIsLocal, eqhostIsLocal, testInstallReason, isTestInstall };
