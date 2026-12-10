// test/mimic-testing-mode.test.js — Raid Mimic "Testing mode" (the guild lead's local EQ test server).
//
// A client copy whose eqhost.txt points at this PC or the home network, logs eqlog_<Name>_local.txt. Nothing from it may reach
// the guild, and Mimic must never replace Zeal in it. The detection, the scan skip, the Zeal updater refusal, the pipe
// tagging and the agent's guest hand-off run as real code here. The `_local` LOG suffix is already off-guild (EQ_SERVERS);
// that is asserted too, since the whole sandbox leans on it.
//
// FIXTURES: eqhost.txt contents are the shape the EQ client reads (Host=<name>:<port> under [LoginServer]); the folder names
// and characters are invented.
//
// Run: npx vitest run test/mimic-testing-mode.test.js

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSource, sliceBlock, stripJs, ROOT, AGENT_INDEX } from './_source-slice.js';

const require_ = createRequire(import.meta.url);
const ti = require_(path.join(ROOT, 'apps', 'mimic', 'testInstall.js'));
const zealUpdater = require_(path.join(ROOT, 'apps', 'mimic', 'zealUpdater.js'));
const agent = require_(AGENT_INDEX);
const mainSrc = readSource(path.join(ROOT, 'apps', 'mimic', 'main.js'));
const mainCode = stripJs(mainSrc);

function eqDir(hostLines) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-testmode-'));
  if (hostLines != null) fs.writeFileSync(path.join(d, 'eqhost.txt'), hostLines);
  return d;
}
const tick = () => new Promise(r => setTimeout(r, 5));

describe('which hosts are local', () => {
  it('this PC and private LAN ranges are; public hosts and neighbours of the ranges are not', () => {
    for (const h of ['127.0.0.1', 'localhost', 'LOCALHOST:6000', '10.1.2.3', '192.168.0.50:6000', '172.16.0.1', '172.31.255.1'])
      expect(ti.hostIsLocal(h), h).toBe(true);
    for (const h of ['login.example-quarm.net', '8.8.8.8', '172.15.0.1', '172.32.0.1', '192.169.0.1', '11.0.0.1', '', null])
      expect(ti.hostIsLocal(h), String(h)).toBe(false);
  });
});

describe('eqhost.txt', () => {
  it('a local login server marks the install', () => {
    expect(ti.eqhostIsLocal('[LoginServer]\r\nHost=127.0.0.1:6000\r\n')).toBe(true);
    expect(ti.eqhostIsLocal('[LoginServer]\nHost=localhost:6000\n')).toBe(true);
    expect(ti.eqhostIsLocal('[LoginServer]\nHost=192.168.1.20:6000\n')).toBe(true);
    expect(ti.eqhostIsLocal('127.0.0.1:6000\n')).toBe(true);   // older clients: a bare host
  });
  it('a public login server, an empty file and comments do not', () => {
    expect(ti.eqhostIsLocal('[LoginServer]\nHost=login.example-quarm.net:5999\n')).toBe(false);
    expect(ti.eqhostIsLocal('')).toBe(false);
    expect(ti.eqhostIsLocal('; Host=127.0.0.1:6000\n# Host=localhost\n[LoginServer]\nHost=login.example-quarm.net:5999\n')).toBe(false);
  });
});

describe('testInstallReason', () => {
  it('reads eqhost.txt from the folder', () => {
    const d = eqDir('[LoginServer]\nHost=127.0.0.1:6000\n');
    expect(ti.testInstallReason(d, [])).toBe('eqhost');
    expect(ti.isTestInstall(d)).toBe(true);
  });
  it('re-reads it when the file changes (the cache is keyed on size and time)', () => {
    const d = eqDir('[LoginServer]\nHost=127.0.0.1:6000\n');
    expect(ti.isTestInstall(d)).toBe(true);
    fs.writeFileSync(path.join(d, 'eqhost.txt'), '[LoginServer]\nHost=login.example-quarm.net:5999\n# padded so the size differs\n');
    expect(ti.isTestInstall(d)).toBe(false);
  });
  it('a folder in cfg.testInstalls is a test install whatever its eqhost.txt says; case and trailing slash do not matter', () => {
    const d = eqDir('[LoginServer]\nHost=login.example-quarm.net:5999\n');
    expect(ti.testInstallReason(d, [])).toBe(null);
    expect(ti.testInstallReason(d, [d.toUpperCase() + path.sep])).toBe('listed');
    expect(ti.testInstallReason(d, ['/somewhere/else'])).toBe(null);
  });
  it('no eqhost.txt, no folder, no list: a normal install (fail open)', () => {
    expect(ti.testInstallReason(eqDir(null), undefined)).toBe(null);
    expect(ti.testInstallReason('/no/such/folder/anywhere', [])).toBe(null);
    expect(ti.testInstallReason('', [])).toBe(null);
  });
});

describe('the Zeal updater leaves a test install alone', () => {
  it('install() refuses before any network call', async () => {
    const d = eqDir('[LoginServer]\nHost=127.0.0.1:6000\n');
    await expect(zealUpdater.install(d, {})).rejects.toThrow(/Test install: Zeal left alone/);
    const listed = eqDir('[LoginServer]\nHost=login.example-quarm.net:5999\n');
    await expect(zealUpdater.install(listed, { testInstalls: [listed] })).rejects.toThrow(/Test install/);
  });
  it('main.js picks the real folder for Zeal over a test one and refuses a test one with a clear status', () => {
    const block = sliceBlock(mainSrc, 'function _zealEqDir() {', "folder marked as a test install.' : null;\n}");
    const make = (cfg, auto) => new Function('loadConfig', '_dirHasEqLogs', 'detectEqDir', '_testInstallOf',
      block + '\nreturn { _zealEqDir, _zealTestRefusal };')(() => cfg, () => true, () => auto, d => (/test/.test(d) ? 'listed' : null));
    const a = make({ eqPaths: ['D:/EQ-test', 'A:/EQ'] }, null);
    expect(a._zealEqDir()).toBe('A:/EQ');                                   // the real client, though the test one is listed first
    const b = make({ eqPaths: ['D:/EQ-test'] }, null);
    expect(b._zealEqDir()).toBe('D:/EQ-test');                              // only a test install exists: still usable for UI Studio
    expect(b._zealTestRefusal('D:/EQ-test')).toMatch(/^Test install: Zeal left alone/);
    expect(b._zealTestRefusal('A:/EQ')).toBe(null);
  });
  it('every Zeal install and update path asks first', () => {
    expect(mainCode).toMatch(/ipcMain\.handle\('zeal-install-update'[\s\S]{0,500}_zealTestRefusal\(eqDir\)/);
    expect(mainCode).toMatch(/ipcMain\.handle\('zeal-check-update'[\s\S]{0,500}_zealTestRefusal\(eqDir\)/);
    expect(mainCode).toMatch(/async function checkZealUpdate[\s\S]{0,600}_zealTestRefusal\(eqDir\)/);
    expect(mainCode).toMatch(/zealUpdater\.install\(eqDir, \{[^}]*testInstalls: cfg\.testInstalls/);
  });
});

describe('the folder auto-scan never adopts a test install', () => {
  it('the probe skips one unless the raider pointed at it themselves', () => {
    expect(mainCode).toMatch(/const test = _testInstallOf\(norm\);\s*if \(test && source !== 'override'\) return;/);
  });
  it('neither the static auto-detect nor the running game adopts one', () => {
    expect(mainCode).toMatch(/!_testInstallOf\(auto\)\) withLogs\.add\(auto\)/);
    expect(mainCode).toMatch(/runningDirs = \(await getRunningEqDirs\(\)\)\.filter\(d => !_testInstallOf\(d\)\)/);
  });
});

describe('a test client\'s pipe', () => {
  const block = sliceBlock(mainSrc, 'const _testPids = new Map();', 'function startZealCapture() {').replace(/function startZealCapture\(\) \{$/, '');
  function rig(isTest) {
    const calls = [], logs = [];
    const api = new Function('zealWatch', '_testInstallOf', '_agentCall', 'appendAgentLog',
      block + '\nreturn { _testNoteEvent, _testDropPids, _testClientNames };')(
      { pidDir: pid => (pid === 7 || pid === 8 ? 'D:/EQ-local' : null) }, d => (isTest(d) ? 'listed' : null),
      async (m, p, b) => { calls.push([m, p, b]); return { ok: true }; }, l => logs.push(l));
    return { api, calls, logs };
  }
  it('names the character to the agent as a test client, once, and says so in the log', async () => {
    const { api, calls, logs } = rig(d => d === 'D:/EQ-local');
    api._testNoteEvent(7, { character: 'Aldenmar', type: 1 });
    api._testNoteEvent(7, { character: 'Aldenmar', type: 2 });
    await tick();
    expect(calls).toEqual([['POST', '/api/test-clients', { characters: ['Aldenmar'] }]]);
    expect(logs.join('')).toMatch(/testing mode: Aldenmar/);
  });
  it('a pid whose folder is a normal install, or cannot be read, is never reported', async () => {
    const { api, calls } = rig(() => false);
    api._testNoteEvent(7, { character: 'Brackwyn' });     // a normal install
    api._testNoteEvent(9, { character: 'Corvale' });      // folder unreadable (pidDir null): fails open
    api._testNoteEvent(7, {});                            // no character on the message
    await tick();
    expect(calls).toEqual([]);
  });
  it('a closed pipe retires the test client', async () => {
    const { api, calls } = rig(d => d === 'D:/EQ-local');
    api._testNoteEvent(7, { character: 'Aldenmar' });
    api._testNoteEvent(8, { character: 'Rethlan' });
    await tick();
    api._testDropPids(new Set([8]));
    await tick();
    expect(calls.map(c => c[2].characters)).toEqual([['Aldenmar'], ['Aldenmar', 'Rethlan'], ['Rethlan']]);
  });
  it('the pipe handler reports before it forwards anything', () => {
    expect(mainCode).toMatch(/onEvent: \(pid, obj\) => \{\s*_zealAnyEventYet = true;\s*_testNoteEvent\(pid, obj\);/);
    expect(mainCode).toMatch(/_testDropPids\(live\);/);
  });
});

describe('the agent keeps a test client off the guild', () => {
  it('holds each test client as a guest, and releases only the ones it made', () => {
    agent.setGuestCharacter('Zarrin', true);                       // already a guest before testing mode
    const r = agent.setTestClients(['Aldenmar', 'Zarrin', 'not a name!']);
    expect(r.test_clients).toEqual(['Aldenmar', 'Zarrin']);
    expect(agent._isGuestChar('Aldenmar')).toBe(true);
    agent.setTestClients([]);
    expect(agent._isGuestChar('Aldenmar')).toBe(false);            // released
    expect(agent._isGuestChar('Zarrin')).toBe(true);               // was the raider's own guest: stays
    agent.setGuestCharacter('Zarrin', false);
  });
  it('a _local log is already off-guild; a Quarm one is not', () => {
    expect(agent.eqServerCaps(agent.eqServerForLog('/eq/eqlog_Aldenmar_local.txt')).guildUpload).toBe(false);
    expect(agent.eqServerCaps(agent.eqServerForLog('/eq/eqlog_Aldenmar_pq.proj.txt')).guildUpload).toBe(true);
  });
  it('the endpoint and the dashboard banner exist', () => {
    const src = stripJs(readSource(AGENT_INDEX));
    expect(src).toMatch(/req\.url === '\/api\/test-clients' && req\.method === 'POST'/);
    expect(src).toMatch(/test_clients:\s+_testClients/);
    expect(readSource(path.join(ROOT, 'packages', 'wolfpack-logsync', 'dashboard.html'))).toMatch(/Testing mode:/);
  });
});
