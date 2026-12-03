// test/local-replay-mesh.test.js — walls for My replay's 3D view: GET /api/local/track/mesh on the agent.
//
// LocalReplay passed a mesh URL the agent did not serve, so every zone said "No wall mesh for <zone> yet". The agent already
// downloads and decodes EQEmu's base/<zone>.map for the radar; this route packs the same triangles in the website's wire format
// (web/lib/zoneMesh.ts packMesh) so Replay3D's unpackMesh reads them unchanged.
//
// The proof is byte equality: the agent's packer and the website's packMesh run on the same triangles and must give identical
// buffers (walls, floors=1, floors=only, and a tiny cap that forces the largest-by-area cut), and unpackMesh reads the agent's
// answer back to the same triangles within one quantisation step.
//
// Run: npx vitest run test/local-replay-mesh.test.js

import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { readSource, sliceBlock, stripJs, AGENT_INDEX } from './_source-slice.js';
import { packMesh, unpackMesh } from '../web/lib/zoneMesh.ts';

const require = createRequire(import.meta.url);
const agent = require('../packages/wolfpack-logsync/index.js');
const AGENT_RAW = readSource(AGENT_INDEX);
const BLOCK = sliceBlock(AGENT_RAW, 'const MAP_MESH_BASE', '// ── end Zone meshes ──');
const { _meshPack, _meshDecode } = new Function('fs', 'zlib', 'path', 'https', '_mapPaths',
  BLOCK + '\nreturn { _meshPack, _meshDecode };')(fs, zlib, path, null, { mesh: null });

// A v2 .map holding only zone triangles (the same layout as test/radar-mesh.test.js trisFile).
function trisFile(list) {
  const parts = [], u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); parts.push(b); }, f32 = (v) => { const b = Buffer.alloc(4); b.writeFloatLE(v); parts.push(b); };
  [list.length * 3, list.length * 3, 0, 0, 0, 0, 0, 0, 1].forEach(u32); f32(10);
  list.forEach((t) => t.forEach(f32));
  for (let i = 0; i < list.length * 3; i++) u32(i);
  const payload = Buffer.concat(parts), z = zlib.deflateSync(payload), head = Buffer.alloc(12);
  head.writeUInt32LE(0x02000000, 0); head.writeUInt32LE(z.length, 4); head.writeUInt32LE(payload.length, 8);
  return Buffer.concat([head, z]);
}

// Walls of different sizes, floors, a sliver and a steep slope, so every filter and the cap have something to do.
const TRIS = [
  [0, 0, 0, 100, 0, 0, 0, 0, 50],          // wall, area 2500
  [100, 0, 0, 100, 100, 0, 100, 0, 30],    // wall, area 1500
  [0, 100, 0, 40, 100, 0, 0, 100, 20],     // wall, area 400
  [0, 0, 0, 80, 0, 0, 0, 80, 0],           // floor, area 3200
  [200, 200, 5, 260, 200, 5, 200, 250, 5], // floor, area 1500
  [0, 0, 0, 0.5, 0, 0, 0, 0.5, 0],         // sliver: dropped always
  [300, 0, 0, 340, 0, 0, 300, 0, 40],      // wall, area 800
  [-50, -20, -8, 10, 60, 33, 22, -70, 4],  // slanted
  [400, 400, 0, 440, 400, 0, 400, 440, 60],  // steep slope (normal 0.55 from flat): a wall, so the 0.7 line matters
];
const flat = (list) => Float32Array.from(list.flat());
const asAb = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
// The website's packer wants indexed triangles; here every vertex is its own.
const web = (T, opts) => packMesh(T, Uint32Array.from({ length: T.length / 3 }, (_, i) => i), opts);

describe('agent packer is byte-compatible with the website packMesh', () => {
  const T = flat(TRIS);
  for (const [name, opts] of [['walls', {}], ['floors=1', { floors: true }], ['floors=only', { floorsOnly: true }], ['a cap of 3', { floors: true, cap: 3 }]]) {
    it(name, () => {
      const a = _meshPack(T, opts), w = web(T, opts);
      expect(a.stats.packed).toBe(w.stats.packed);
      expect(Buffer.from(a.buf).equals(Buffer.from(w.buf))).toBe(true);
    });
  }
  it('walls drop floors and the sliver; floors=only keeps only the flat ones', () => {
    expect(_meshPack(T, {}).stats.packed).toBe(5);
    expect(_meshPack(T, { floorsOnly: true }).stats.packed).toBe(3);
    expect(_meshPack(T, { floors: true }).stats.packed).toBe(8);
  });
  it('unpackMesh reads the agent buffer back to the triangles it packed', () => {
    const u = unpackMesh(asAb(_meshPack(T, { floors: true }).buf));
    expect(u.tris).toBe(8);
    expect(u.floors).toBe(true);
    expect(Array.from(u.pos.slice(0, 9))).toEqual(Array.from(T.slice(0, 9)).map((v) => expect.closeTo(v, 0)));
    expect(u.max[0]).toBeCloseTo(440, 0);
  });
  it('an empty mesh is a header with zero triangles that still unpacks', () => {
    const u = unpackMesh(asAb(_meshPack(new Float32Array(0), {}).buf));
    expect(u.tris).toBe(0);
  });
});

describe('GET /api/local/track/mesh', () => {
  const was = agent._mapPaths._m;
  afterEach(() => { agent._mapPaths.mesh = was; });
  const call = async (url, method = 'GET') => {
    const r = { status: 0, headers: null, body: null, done: null };
    r.done = new Promise((ok) => { r.end = (b) => { r.body = b; ok(); }; });
    r.writeHead = (s, h) => { r.status = s; r.headers = h; };
    const handled = agent._localTrackRoute({ method, url }, r);
    if (handled) await r.done;
    return { handled, status: r.status, headers: r.headers, body: r.body };
  };
  const withZone = async (fn) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmesh-'));
    try {
      fs.writeFileSync(path.join(dir, 'testzone.map'), trisFile(TRIS));
      fs.writeFileSync(path.join(dir, 'nomesh.none'), '');
      agent._mapPaths.mesh = dir;
      await fn();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };

  it('answers the packed walls, and floors=only and floors=1 as the website route does', async () => {
    await withZone(async () => {
      const T = _meshDecode(fs.readFileSync(path.join(agent._mapPaths.mesh, 'testzone.map')));
      for (const [q, opts] of [['', {}], ['&floors=1', { floors: true }], ['&floors=only', { floorsOnly: true }]]) {
        const r = await call('/api/local/track/mesh?zone=testzone' + q);
        expect(r.status).toBe(200);
        expect(r.headers['Content-Type']).toBe('application/octet-stream');
        expect(Buffer.from(r.body).equals(Buffer.from(web(T, opts).buf))).toBe(true);
        expect(r.headers['X-Mesh-Triangles']).toBe(String(web(T, opts).stats.packed));
        expect(unpackMesh(asAb(r.body)).tris).toBe(web(T, opts).stats.packed);
      }
    });
  });
  it('a zone EQEmu has no mesh for is a 404; a bad zone name a 400; POST is not handled here', async () => {
    await withZone(async () => {
      expect((await call('/api/local/track/mesh?zone=nomesh')).status).toBe(404);
      for (const z of ['', '../x', 'a b', 'x', 'x'.repeat(40), 'Up']) expect((await call('/api/local/track/mesh?zone=' + encodeURIComponent(z))).status).toBe(400);
      expect((await call('/api/local/track/mesh?zone=testzone', 'POST')).handled).toBe(false);
    });
  });
  it('with downloads switched off a zone that is not on disk is a 404 and never touches the network', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lmesh-'));
    try {
      agent._mapPaths.mesh = null;
      expect((await call('/api/local/track/mesh?zone=absentzone')).status).toBe(404);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  it('is wired: the route sits in the local router and LocalReplay asks for it with the floors param', () => {
    const code = stripJs(AGENT_RAW);
    expect(code).toContain("u.pathname === '/api/local/track/mesh'");
    const ui = stripJs(readSource(path.join(path.dirname(AGENT_INDEX), '..', '..', 'web', 'local', 'app', 'replay', 'LocalReplay.tsx')));
    expect(ui).toMatch(/mesh: \(zone, floors\) => `\$\{API\}\/mesh\?zone=\$\{encodeURIComponent\(zone\)\}\$\{floors \? `&floors=\$\{floors\}` : ''\}`/);
  });
});
