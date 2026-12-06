// Vitest setup (vitest.config.js setupFiles): the dashboard's guild helpers as globals.
//
// Many tests slice one function out of dashboard.html and eval it alone (see _source-slice.js). Those functions now
// call wpGuildSite / wpGuildSiteWord / wpGuildName / wpGuildAccount / wpGuildRecord, which live in the dashboard's own
// script and read window.__wpLastState.guild. So that a sliced function finds them, the REAL helper block is cut from
// dashboard.html here and evaluated once against a stand-in window whose state names a linked guild (Wolf Pack, the
// built-in one), which keeps those tests reading what they always read. __wpTestWindow lets a test change the guild;
// test/wording-guild-neutral.test.js builds its own copies to prove the no-guild and named-guild wording.
//
// No global `window` is defined: other code tests `typeof window`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dash = fs.readFileSync(path.join(root, 'packages', 'wolfpack-logsync', 'dashboard.html'), 'utf8');
const start = dash.indexOf('// The guild this install is linked to');
const end = dash.indexOf('\nasync function refresh() {', start);
if (start < 0 || end < 0) throw new Error('dashboard guild helpers not found');

// wpReplayWebHref builds on wpGuildSite; the Replay card tests slice renderReplayCard and need it too.
const rStart = dash.indexOf('function wpReplayWebHref(fromMs, toMs) {');
const rEnd = dash.indexOf('\n}\n', rStart) + 3;
if (rStart < 0) throw new Error('wpReplayWebHref not found');

const names = ['wpGuild', 'wpGuildName', 'wpGuildAccount', 'wpGuildRecord', 'wpGuildSite', 'wpGuildSiteWord', 'wpReplayWebHref'];
const fake = { __wpLastState: { guild: { name: 'Wolf Pack', site: 'https://wolfpack.quest' } } };
const fns = new Function('window', dash.slice(start, end) + '\n' + dash.slice(rStart, rEnd) + '\nreturn { ' + names.join(', ') + ' };')(fake);
globalThis.__wpTestWindow = fake;
for (const n of names) globalThis[n] = fns[n];
