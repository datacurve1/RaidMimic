// test/mimic-port-config.test.js — Mimic's local port is configurable and checked at first run (the guild lead, 2026-12-06:
// "port needs to be configurable in the application, check ports first at install").
//
// Before: BASE_PORT 7779 and a silent drift upward whenever it was taken, so the port changed between launches.
// Now: cfg.agentPort (1024-65535 or automatic), a notice when a chosen port is busy, one first-run probe that saves a port,
// a Settings field, and ui-studio.html no longer fetches a hard-coded 7779. The helpers run for real against a fake `net`;
// the wiring reads comment-stripped source.
//
// Run: npx vitest run test/mimic-port-config.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sliceBlock, stripJs } from './_source-slice.js';

const read = (f) => fs.readFileSync(path.join(ROOT, 'apps', 'mimic', f), 'utf8');
const main = read('main.js');
const preload = read('preload.js');
const settings = read('settings.html');
const studio = read('ui-studio.html');

// A `net` whose listen() fails on the ports in `busy`; everything else binds and closes.
function build(busy, cfgStore) {
  const net = {
    createServer() {
      const h = {};
      const srv = {
        once(ev, fn) { h[ev] = fn; return srv; },
        close(cb) { if (cb) cb(); },
        listen(port) { setImmediate(() => (busy.has(port) ? h.error && h.error(new Error('EADDRINUSE')) : h.listening && h.listening())); },
      };
      return srv;
    },
  };
  const log = [];
  const block = sliceBlock(main, '// ── Free-port probe', '// ── end local port ──')
    .replace('const _FIRST_RUN_RECHECK_MS = 3000;', 'const _FIRST_RUN_RECHECK_MS = 5;');   // the recheck wait, shortened for tests
  // eslint-disable-next-line no-new-func
  const make = new Function('net', 'BASE_PORT', 'appendAgentLog', 'loadConfig', 'saveConfig', 'process',
    block + '\nreturn { _validPort, _choosePort, _firstRunPortCheck, _parseNetstatPid, _parseTasklistName, _portHolder };');
  const lib = make(net, 7779, (l) => log.push(l), () => Object.assign({}, cfgStore.cfg), (c) => { cfgStore.cfg = Object.assign({}, c); }, { platform: 'linux' });
  return { lib, log };
}

describe('cfg.agentPort validation', () => {
  const { lib } = build(new Set(), { cfg: {} });
  it('accepts 1024-65535 integers (and digit strings); everything else is automatic', () => {
    expect(lib._validPort(7790)).toBe(7790);
    expect(lib._validPort('8123')).toBe(8123);
    for (const bad of [1023, 65536, 0, -5, 7779.5, 'abc', '80 80', null, undefined, NaN, {}]) expect(lib._validPort(bad)).toBeNull();
  });
});

describe('launch port choice', () => {
  it('a free chosen port is used with no notice', async () => {
    const { lib } = build(new Set(), { cfg: {} });
    expect(await lib._choosePort({ agentPort: 8123 })).toEqual({ port: 8123, notice: '' });
  });
  it('no choice, or an invalid one, starts at 7779 and says nothing', async () => {
    const { lib } = build(new Set(), { cfg: {} });
    expect(await lib._choosePort({})).toEqual({ port: 7779, notice: '' });
    expect(await lib._choosePort({ agentPort: 99999 })).toEqual({ port: 7779, notice: '' });
  });
  it('a busy chosen port falls back to automatic, logs one line and returns a notice', async () => {
    const { lib, log } = build(new Set([8123, 7779]), { cfg: {} });
    const r = await lib._choosePort({ agentPort: 8123 });
    expect(r.port).toBe(7780);
    expect(r.notice).toMatch(/8123/);
    expect(r.notice).toMatch(/7780/);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatch(/8123.*busy.*7780/);
  });
});

describe('first-run port check', () => {
  it('saves a port only when 7779 is busy, plus the check time', async () => {
    const free = { cfg: {} };
    const a = build(new Set([7777]), free);
    await a.lib._firstRunPortCheck({});
    expect(free.cfg.agentPort).toBeUndefined();
    expect(free.cfg.portCheckedAt).toBeTruthy();

    const taken = { cfg: {} };
    const b = build(new Set([7779, 7780]), taken);
    await b.lib._firstRunPortCheck({});
    expect(taken.cfg.agentPort).toBe(7781);
    expect(b.log.join('')).toMatch(/7779.*busy.*7781/);
  });
  it('looks at 7779 again before keeping another port (an old engine still exiting after an update)', async () => {
    const busy = new Set([7779]);
    const s = { cfg: {} };
    const { lib } = build(busy, s);
    setTimeout(() => busy.delete(7779), 1);   // the old engine lets go during the recheck wait
    await lib._firstRunPortCheck({});
    expect(s.cfg.agentPort).toBeUndefined();
    expect(s.cfg.portCheckedAt).toBeTruthy();
  });
  it('tries 7779 upward before the Parser.bat ports', async () => {
    const all = new Set();
    for (let p = 7779; p <= 7799; p++) all.add(p);
    const s = { cfg: {} };
    await build(all, s).lib._firstRunPortCheck({});
    expect(s.cfg.agentPort).toBe(7777);
  });
  it('runs once, and never overrides a port the member chose', async () => {
    const s = { cfg: { portCheckedAt: 'x' } };
    const { lib } = build(new Set([7779]), s);
    await lib._firstRunPortCheck({ portCheckedAt: 'x' });
    expect(s.cfg.agentPort).toBeUndefined();
    const t = { cfg: { agentPort: 8123 } };
    await build(new Set([7779]), t).lib._firstRunPortCheck({ agentPort: 8123 });
    expect(t.cfg.agentPort).toBe(8123);
  });
});

describe('who holds a port', () => {
  const { lib } = build(new Set([7779]), { cfg: {} });
  it('parses the LISTENING pid out of netstat and the image name out of tasklist', () => {
    const ns = '  TCP    0.0.0.0:135    0.0.0.0:0    LISTENING    900\r\n  TCP    127.0.0.1:7779    0.0.0.0:0    LISTENING    4242\r\n  TCP    127.0.0.1:7779    127.0.0.1:5000    ESTABLISHED    4242\r\n';
    expect(lib._parseNetstatPid(ns, 7779)).toBe(4242);
    expect(lib._parseNetstatPid(ns, 7780)).toBeNull();
    expect(lib._parseTasklistName('"Parser.exe","4242","Console","1","20,000 K"\r\n')).toBe('Parser.exe');
    expect(lib._parseTasklistName('INFO: No tasks are running')).toBeNull();
  });
  it('off Windows it answers busy and nothing else', async () => {
    expect(await lib._portHolder(7779)).toEqual({ port: 7779, busy: true });
    expect(await lib._portHolder(7790)).toEqual({ port: 7790, busy: false });
  });
});

describe('wiring', () => {
  const code = stripJs(main);
  it('launchAgent uses the chosen port and records the notice', () => {
    expect(code).toMatch(/cfg = await _firstRunPortCheck\(cfg\);\s*const _pc = await _choosePort\(cfg\);\s*agentPort = _pc\.port;\s*_portNotice = _pc\.notice;/);
    expect(code).not.toMatch(/agentPort = await findFreePort\(BASE_PORT\)/);
  });
  it('main handles the three port channels; preload exposes them', () => {
    for (const ch of ['port:status', 'port:check', 'port:set']) expect(code).toContain(`ipcMain.handle('${ch}'`);
    const p = stripJs(preload);
    expect(p).toMatch(/portStatus:\s+\(\) => ipcRenderer\.invoke\('port:status'\)/);
    expect(p).toMatch(/portCheck:\s+\(port\) => ipcRenderer\.invoke\('port:check', port\)/);
    expect(p).toMatch(/portSet:\s+\(port\) => ipcRenderer\.invoke\('port:set', port\)/);
  });
  it('port:set restarts the agent the way relaunch-agent does', () => {
    const h = sliceBlock(code, "ipcMain.handle('port:set'", '\n});');
    expect(h).toMatch(/agentProc\.kill\(\)/);
    expect(h).toMatch(/await launchAgent\(\)/);
  });
  it('ui-studio.html has no literal 7779 URL left and asks main for the port', () => {
    const s = stripJs(studio);
    expect(s).not.toMatch(/127\.0\.0\.1:7779/);
    expect(s).toMatch(/getAgentPort\(\)\.then/);
    expect((s.match(/127\.0\.0\.1:' \+ PORT/g) || []).length).toBe(3);
  });
  it('settings.html has the field inside Connection and no new heading', () => {
    const conn = settings.indexOf('data-nav="Connection"');
    const next = settings.indexOf('<h2', conn + 10);
    const section = settings.slice(conn, next);
    expect(section).toContain('id="portInput"');
    expect(section).toContain('id="portCheckBtn"');
    expect(section).toContain('id="portAutoBtn"');
    // type="text" so it takes the page's dark field style (the Trial of Torture, 2026-12-06: a number input rendered white).
    expect(section).toMatch(/id="portInput" type="text" inputmode="numeric"[^>]*placeholder="automatic"/);
    expect(section).not.toMatch(/PID|engine/);
    expect(settings).toMatch(/window\.mimic\.portSet\(/);
    expect(settings).toMatch(/window\.mimic\.portCheck\(/);
  });
});
