#!/usr/bin/env node
/*
 * build-zone.js: build web/lib/routePlanner/zones/<zone>.json for the raid route planner.
 *
 *   node scripts/route-planner/build-zone.js <zone> [--map <file>] [--scripts <dir>] [--flip auto|yes|no] [--out <file>] [--check]
 *
 * Deterministic: the same input files and the same map give a byte-identical json (no clock, no network answer
 * ends up in it except the map's sha256 and the script files' git blob ids, which pin what was read).
 *
 * INPUTS, all in scripts/route-planner/data/<zone>/ (committed; see queries.sql for how to produce the tables):
 *   spawns.json       eqemu_spawn2 x eqemu_spawnentry x eqemu_npc_types           REQUIRED
 *   zone.json         the eqemu_zone row (zone id, name, safe point)              REQUIRED
 *   doors.json        eqemu_doors rows                                            optional
 *   zone_points.json  eqemu_zone_points rows (+ the target zone's short name)     optional
 *   grids.json        eqemu_zone_grids.grids (+ pathgrid -> spawn mapping is read from spawns.json)   optional
 *   npcs.json         eqemu_npc_types rows for npcs that have no spawn point      optional
 *   curation.json     the hand-written part: floors, named mobs and their script notes, door notes, boxes
 * Every table file is {"cols": [...], "rows": [[...], ...]}; grids.json is the grids jsonb as it is.
 *
 * NOT committed, fetched each run: Quarm's own EQMacEmu/Maps <zone>.map (GPL-derived, like the walls it makes), sliced with
 * web/lib/zoneMap/slice.ts (needs Node >= 22.18, which strips the types; older 22.x: node --experimental-strip-types).
 * The quest scripts named in curation.json are fetched at its pinned commit (or read from --scripts <dir>) only to check that
 * every cited line range exists and to record each file's git blob id in meta.
 *
 * What it will NOT do: invent. A door, a teleport or a zone line only appears when the data (or curation.json) says so; what
 * it left out is printed at the end so a person can decide.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT_DIR = path.join(ROOT, 'web', 'lib', 'routePlanner', 'zones');
const MAPS_URL = 'https://raw.githubusercontent.com/EQMacEmu/Maps/master';
const FLOOR_TOL = 15;            // a spawn counts as standing on a floor band when its z is within this of the band's centre

// ---------------------------------------------------------------- small helpers
const die = m => { console.error('build-zone: ' + m); process.exit(1); };
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const rnd = (n, d = 1) => { const k = 10 ** d; const r = Math.round(n * k) / k; return r === 0 ? 0 : r; };
const sha1Blob = buf => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest('hex');

/** {"cols","rows"} -> [{col: value}] */
function table(dir, name, required) {
  const f = path.join(dir, name);
  if (!fs.existsSync(f)) { if (required) die(`missing ${f}`); return null; }
  const t = readJson(f);
  if (!t || !Array.isArray(t.cols) || !Array.isArray(t.rows)) die(`${name} is not {"cols","rows"}`);
  return t.rows.map((r, i) => {
    if (r.length !== t.cols.length) die(`${name} row ${i}: ${r.length} values for ${t.cols.length} columns`);
    const o = {}; t.cols.forEach((c, k) => { o[c] = r[k]; }); return o;
  });
}

/** An NPC name as the game shows it: the catalog stores underscores and a leading # for a unique. */
const display = n => String(n).replace(/^#/, '').replace(/_/g, ' ').trim();
const groupOf = n => display(n).replace(/^(A|An|The) /, '');

function parseArgs(argv) {
  const a = { zone: null, map: null, scripts: null, flip: 'auto', out: null, check: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--map') a.map = argv[++i];
    else if (v === '--scripts') a.scripts = argv[++i];
    else if (v === '--flip') a.flip = argv[++i];
    else if (v === '--out') a.out = argv[++i];
    else if (v === '--check') a.check = true;
    else if (v.startsWith('--')) die(`unknown option ${v}`);
    else if (!a.zone) a.zone = v;
    else die(`unexpected argument ${v}`);
  }
  if (!a.zone || !/^[a-z0-9_]{2,32}$/.test(a.zone)) die('usage: build-zone.js <zone_short_name> [--map f] [--scripts dir] [--flip auto|yes|no] [--out f] [--check]');
  if (!['auto', 'yes', 'no'].includes(a.flip)) die('--flip is auto, yes or no');
  return a;
}

// ---------------------------------------------------------------- walls and floors
async function loadSlicer() {
  process.removeAllListeners('warning');   // the typeless-package notice for slice.ts is noise here
  try { return await import(pathToFileURL(path.join(ROOT, 'web', 'lib', 'zoneMap', 'slice.ts')).href); }
  catch (e) { die(`cannot load web/lib/zoneMap/slice.ts (${e.message}). Needs Node >= 22.18, or run with --experimental-strip-types.`); }
}

async function loadMap(zone, file) {
  if (file) return fs.readFileSync(file);
  const res = await fetch(`${MAPS_URL}/${zone}.map`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) die(`EQMacEmu/Maps has no ${zone}.map (HTTP ${res.status}); pass --map <file>`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Some meshes wind their floors up, some down, and slice.ts assumes one way. Slice both and keep the orientation whose floor
 * bands sit under more of the zone's spawn points (the only independent record of where the floors are).
 */
function sliceBest(slicer, buf, zs, flipMode) {
  const { V, I } = slicer.parseEqemuMap(buf);
  const flipped = Uint32Array.from(I);
  for (let t = 0; t + 2 < flipped.length; t += 3) { const x = flipped[t + 1]; flipped[t + 1] = flipped[t + 2]; flipped[t + 2] = x; }
  const tries = { no: slicer.sliceZoneMap(V, I), yes: slicer.sliceZoneMap(V, flipped) };
  const hits = s => zs.filter(z => s.bands.some(b => Math.abs(z - b) <= FLOOR_TOL)).length;
  const h = { no: hits(tries.no), yes: hits(tries.yes) };
  const pick = flipMode === 'auto' ? (h.yes > h.no ? 'yes' : 'no') : flipMode;
  return { slice: tries[pick], flipped: pick === 'yes', hits: h, spawns: zs.length };
}

const floorKey = (floors, z) => {
  if (typeof z !== 'number') return undefined;
  const f = floors.find(f => (f.zmin === undefined || z >= f.zmin) && (f.zmax === undefined || z <= f.zmax));
  return f ? f.key : undefined;
};
/** The floor nearest a z that no floor holds (open gaps between curated floors). */
function nearestFloor(floors, z) {
  let best = floors[0], bd = Infinity;
  for (const f of floors) {
    const lo = f.zmin === undefined ? -Infinity : f.zmin, hi = f.zmax === undefined ? Infinity : f.zmax;
    const d = z < lo ? lo - z : z > hi ? z - hi : 0;
    if (d < bd) { bd = d; best = f; }
  }
  return best.key;
}

function autoFloors(bands) {
  // one floor per band, cut halfway between neighbours; the caller is expected to replace this with curated floors
  return bands.map((b, i) => {
    const f = { key: `z${b < 0 ? 'n' : 'p'}${Math.abs(b)}`, label: `Floor at z about ${b}` };
    if (i > 0) f.zmin = Math.floor((bands[i - 1] + b) / 2);
    if (i < bands.length - 1) f.zmax = Math.floor((b + bands[i + 1]) / 2) - 1;
    return f;
  });
}

// ---------------------------------------------------------------- script citations
function makeScriptLinker(zone, scripts, scriptsDir, report) {
  const blobs = {}, cache = new Map();
  const base = `https://github.com/${scripts.repo}/blob/${scripts.commit}/${zone}`;
  async function text(file) {
    if (cache.has(file)) return cache.get(file);
    let buf;
    if (scriptsDir) {
      const f = path.join(scriptsDir, file);
      if (!fs.existsSync(f)) die(`--scripts ${scriptsDir} has no ${file}`);
      buf = fs.readFileSync(f);
    } else {
      const u = `https://raw.githubusercontent.com/${scripts.repo}/${scripts.commit}/${zone}/${file.split('/').map(encodeURIComponent).join('/')}`;
      const res = await fetch(u, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) die(`cannot read ${file} at ${scripts.commit} (HTTP ${res.status}); pass --scripts <dir>`);
      buf = Buffer.from(await res.arrayBuffer());
    }
    blobs[file] = sha1Blob(buf);
    const t = buf.toString('utf8'); cache.set(file, t); return t;
  }
  async function link(l) {
    const t = await text(l.file);
    const m = /^(\d+)(?:-(\d+))?$/.exec(String(l.lines));
    if (!m) die(`bad line range "${l.lines}" for ${l.file}`);
    const a = +m[1], b = m[2] ? +m[2] : a, n = t.split('\n').length;
    if (a < 1 || b < a || b > n) die(`${l.file}:${l.lines} is outside the file (${n} lines)`);
    const enc = l.file.split('/').map(s => s.replace(/#/g, '%23').replace(/ /g, '%20')).join('/');
    return { label: l.label, url: `${base}/${enc}#L${a}${m[2] ? `-L${b}` : ''}`, ref: `${l.file}:${l.lines}` };
  }
  return { link, links: async arr => { const out = []; for (const l of arr || []) out.push(await link(l)); return out; }, blobs, report };
}

// ---------------------------------------------------------------- the build
async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dir = path.join(__dirname, 'data', args.zone);
  if (!fs.existsSync(dir)) die(`no ${path.relative(ROOT, dir)}/ (see queries.sql for the inputs)`);
  const cur = fs.existsSync(path.join(dir, 'curation.json')) ? readJson(path.join(dir, 'curation.json')) : {};
  const zoneRow = (table(dir, 'zone.json', true))[0];
  const spawns = table(dir, 'spawns.json', true);
  const doors = table(dir, 'doors.json') || [];
  const zpoints = table(dir, 'zone_points.json') || [];
  const npcRows = table(dir, 'npcs.json') || [];
  const gridsFile = path.join(dir, 'grids.json');
  const grids = fs.existsSync(gridsFile) ? readJson(gridsFile) : null;
  const left = [];   // what the data had that the output does not carry, printed at the end

  const isHelper = r => r.body === 66 || Math.abs(r.x) >= 9000 || Math.abs(r.y) >= 9000;
  const real = spawns.filter(r => !isHelper(r));

  // walls + floors
  const slicer = await loadSlicer();
  const mapBuf = await loadMap(args.zone, args.map);
  // A zone with no placed spawns (Time B) gives "auto" nothing to test against, so its curation.json pins the choice with
  // "flip": "yes" | "no"; --flip on the command line still wins, so a person can try the other one.
  if (cur.flip !== undefined && !['yes', 'no'].includes(cur.flip)) die('curation.json "flip" is "yes" or "no"');
  const flipMode = args.flip !== 'auto' ? args.flip : (cur.flip || 'auto');
  const best = sliceBest(slicer, mapBuf, real.map(r => r.z), flipMode);
  const { slice } = best;
  const floors = cur.floors && cur.floors.length ? cur.floors : autoFloors(slice.bands);
  const keys = floors.map(f => f.key);
  if (new Set(keys).size !== keys.length) die('duplicate floor keys');
  const walls = Object.fromEntries(keys.map(k => [k, []]));
  let dropped = 0;
  for (const [x1, y1, x2, y2, band] of slice.segs) {
    if (cur.dropWallsLongerThan && Math.hypot(x2 - x1, y2 - y1) > cur.dropWallsLongerThan) { dropped++; continue; }
    const z = slice.bands[band];
    walls[floorKey(floors, z) || nearestFloor(floors, z)].push(x1, y1, x2, y2);
  }
  const floorOf = z => (typeof z === 'number' ? floorKey(floors, z) || nearestFloor(floors, z) : undefined);

  // scripts
  const scripts = cur.scripts || null;
  const linker = scripts ? makeScriptLinker(args.zone, scripts, args.scripts, left) : null;
  const L = async arr => (linker ? linker.links(arr) : (arr && arr.length ? die('curation cites scripts but has no "scripts" {repo, commit}') : []));

  // named mobs (curated) ---------------------------------------------------
  const bySpawn = new Map(spawns.map(r => [r.spawn2, r]));
  const claimed = new Set();
  const mobs = [];
  const zi = { x: zoneRow.safe_x, y: zoneRow.safe_y, z: zoneRow.safe_z };
  mobs.push({
    tier: 1, id: 'zonein', name: 'Zone-in (safe point)', kind: 'door', x: zi.x, y: zi.y, z: zi.z,
    note: (cur.zonein && cur.zonein.note) || 'eqemu_zone safe point.', f: floorOf(zi.z),
  });
  for (const c of cur.named || []) {
    const rows = (c.spawn2 || []).map(id => bySpawn.get(id) || die(`${c.id}: spawn point ${id} is not in spawns.json`));
    if (!rows.length) die(`${c.id}: named mob with no spawn2`);
    rows.forEach(r => claimed.add(r.spawn2));
    const r0 = rows[0];
    // `at` [x, y, z] replaces the spawn table's point when that point is wrong (a row stored at 0,0); `atSource` says where it
    // came from, and the output keeps the table's own point beside it.
    let x = rnd(rows.reduce((s, r) => s + r.x, 0) / rows.length, 0), y = rnd(rows.reduce((s, r) => s + r.y, 0) / rows.length, 0);
    let z = rnd(rows.reduce((s, r) => s + r.z, 0) / rows.length, 1);
    const stored = [x, y, z];
    if (Array.isArray(c.at) && c.at.length === 3) {
      if (!c.atSource) die(`${c.id}: "at" needs "atSource" saying where the position came from`);
      [x, y, z] = c.at;
    }
    const m = { tier: c.tier || 1, id: c.id, name: c.name || display(r0.name), kind: c.kind || 'named', npc: r0.npc, level: r0.level, hp: r0.hp, x, y, z, spawn2: r0.spawn2 };
    if (rows.length > 1) m.spawn2_all = rows.map(r => r.spawn2);
    if (c.respawn !== false) m.respawn_s = r0.respawn;
    if (c.checklist) m.checklist = c.checklist;
    if (c.note) m.note = c.note;
    if (c.at) { m.at_source = c.atSource; m.stored_at = stored; }
    if (rows.length > 1) m.pts = rows.map(r => [r.x, r.y]);
    const ln = await L(c.links); if (ln.length) m.links = ln;
    m.f = floorOf(z);
    mobs.push(m);
  }
  const npcById = new Map([...npcRows, ...spawns.map(r => ({ id: r.npc, name: r.name, level: r.level, hp: r.hp }))].map(r => [r.id, r]));
  for (const c of cur.scripted || []) {
    const n = npcById.get(c.npc);
    const m = { tier: c.tier || 1, id: c.id, name: c.name || (n ? display(n.name) : c.id), kind: c.kind || 'scripted', npc: c.npc };
    if (n) { m.level = n.level; m.hp = n.hp; }
    Object.assign(m, { x: c.x, y: c.y, z: c.z });
    for (const k of ['checklist', 'note', 'trigger']) if (c[k]) m[k] = c[k];
    const ln = await L(c.links); if (ln.length) m.links = ln;
    m.f = floorOf(c.z);
    mobs.push(m);
  }
  if (new Set(mobs.map(m => m.id)).size !== mobs.length) die('duplicate mob ids');

  // trash: every other placed, targetable spawn point ------------------------
  const skip = new Set(cur.skipNpcs || []);
  const trash = real.filter(r => !claimed.has(r.spawn2) && !skip.has(r.npc))
    .sort((a, b) => a.npc - b.npc || a.spawn2 - b.spawn2)
    .map(r => ({ g: groupOf(r.name), n: display(r.name), npc: r.npc, l: r.level, x: r.x, y: r.y, z: r.z, f: floorOf(r.z), s2: r.spawn2 }));
  const helpers = spawns.filter(isHelper).map(r => ({ spawn2: r.spawn2, npc: r.npc, x: r.x, y: r.y, ...((cur.helpers || {})[r.spawn2] ? { role: cur.helpers[r.spawn2] } : {}) }));
  for (const h of helpers) if (!h.role) left.push(`helper spawn point ${h.spawn2} (npc ${h.npc}) has no role in curation.helpers`);

  // pathers (grids) --------------------------------------------------------
  const pathers = [];
  if (grids) {
    for (const gid of Object.keys(grids).sort((a, b) => a - b)) {
      const g = grids[gid];
      const users = real.filter(r => String(r.pathgrid) === gid);
      if (!users.length) { left.push(`grid ${gid} is used by no spawn point here`); continue; }
      const type = Number(g.type);
      pathers.push({
        id: `grid-${gid}`, grid: Number(gid), npc_names: [...new Set(users.map(r => display(r.name)))], npcs: [...new Set(users.map(r => r.npc))],
        spawn2: users.map(r => r.spawn2), home: users.map(r => [r.x, r.y, r.z]), points: g.pts.map(p => [p[0], p[1], p[2]]),
        loop: type === 0, wander: [2, 3, 6, 8, 9].includes(type), type, floors: [...new Set(g.pts.map(p => floorOf(p[2])))].filter(Boolean),
      });
    }
  } else if (real.some(r => r.pathgrid)) left.push('spawn points name a pathgrid but there is no grids.json');

  // links: doors, zone lines ----------------------------------------------
  const links = [];
  const doorsByNo = new Map(doors.map(d => [d.doorid, d]));
  const used = new Set();
  for (const c of cur.doors || []) {
    const ds = c.doorIds.map(n => doorsByNo.get(n) || die(`curation door ${n} is not in doors.json`));
    ds.forEach(d => used.add(d.doorid));
    const at = c.at || [rnd(ds.reduce((s, d) => s + d.x, 0) / ds.length, 1), rnd(ds.reduce((s, d) => s + d.y, 0) / ds.length, 1), rnd(ds.reduce((s, d) => s + d.z, 0) / ds.length, 1)];
    const l = { id: `door-${c.doorIds.join('-')}`, kind: c.kind, from: at, to: c.to || null, doorId: c.doorIds.length > 1 ? c.doorIds : c.doorIds[0], doorName: [...new Set(ds.map(d => d.name))].join('/'), source: c.source || 'eqemu_doors', f: floorOf(at[2]), label: c.label };
    if (c.key) l.key = c.key;
    if (c.script) l.script = (await L([{ label: 'script', ...c.script }]))[0];
    links.push(l);
  }
  for (const d of doors) {
    if (used.has(d.doorid)) continue;
    if (d.dest_zone && d.dest_zone.toLowerCase() === args.zone && (d.dest_x || d.dest_y || d.dest_z)) {   // a teleporter inside this zone
      links.push({ id: `door-${d.doorid}`, kind: 'teleport', from: [d.x, d.y, d.z], to: [d.dest_x, d.dest_y, d.dest_z], doorId: d.doorid, doorName: d.name, source: 'eqemu_doors (dest_x/y/z)', f: floorOf(d.z), tf: floorOf(d.dest_z), label: `${d.name}: teleports within the zone` });
    } else left.push(`door ${d.doorid} (${d.name} at ${rnd(d.x)}, ${rnd(d.y)}, ${rnd(d.z)}, opentype ${d.opentype}) is not drawn: nothing in the data or curation says what it does`);
  }
  for (const z of zpoints) {
    if (!z.x && !z.y && !z.z) { left.push(`zone point ${z.number} to zone ${z.target_zone_id} sits at 0,0,0 and is not drawn`); continue; }
    links.push({ id: `zonepoint-${z.number}`, kind: 'zoneline', from: [z.x, z.y, z.z], to: null, label: `Zone line to ${z.target_short || 'zone ' + z.target_zone_id}`, source: 'eqemu_zone_points', f: floorOf(z.z) });
  }
  links.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));

  // marks ----------------------------------------------------------------
  const boxes = [];
  for (const b of cur.boxes || []) {
    const o = { id: b.id, label: b.label, x0: b.x0 ?? null, x1: b.x1 ?? null, y0: b.y0 ?? null, y1: b.y1 ?? null };
    if (b.f) { if (!keys.includes(b.f)) die(`box ${b.id}: floor ${b.f} is not one of the zone's floors`); o.f = b.f; }
    if (b.script) o.script = (await L([{ label: 'script', ...b.script }]))[0];
    boxes.push(o);
  }

  const out = {
    meta: {
      zone: args.zone, zoneName: cur.zoneName || zoneRow.long_name, zoneId: zoneRow.zone_id,
      coords: 'x,y,z as eqemu_spawn2 / eqemu_doors (server frame; /loc prints y, x; screen = (-x, -y), north up)',
      ...(scripts ? { scriptsRepo: scripts.repo, scriptsCommit: scripts.commit, scriptsRead: scripts.read, scriptFiles: Object.fromEntries(Object.entries(linker.blobs).sort(([a], [b]) => a.localeCompare(b))) } : {}),
      walls: `Quarm's own EQMacEmu/Maps ${args.zone}.map (sha256 ${crypto.createHash('sha256').update(mapBuf).digest('hex')}) sliced with web/lib/zoneMap/slice.ts; `
        + (best.flipped ? 'triangle winding flipped (the floor bands then sit under more spawn points: ' : 'floor bands kept as sliced (')
        + `${best.hits.yes} flipped vs ${best.hits.no} as-is, of ${best.spawns} spawn points)`
        + (dropped ? `; ${dropped} walls longer than ${cur.dropWallsLongerThan} dropped` : '') + '; floors from curation.json' + (cur.floors ? '' : ' (none: one per band)'),
      spawns: `eqemu_spawn2 x eqemu_spawnentry x eqemu_npc_types, ${spawns.length} rows (${helpers.length} untargetable helper rows kept out of the map)`,
      helpers,
      ...(cur.notes ? { notes: cur.notes } : {}),
      built: cur.built || null,
    },
    floors,
    walls,
    nights: [],
    mobs,
    minor: [],
    trash,
    pathers,
    links,
    marks: { boxes },
    zonein: { x: zi.x, y: zi.y, z: zi.z },
  };

  // one line per top-level key: diffable, and the same compact style as the other zone files
  const text = '{' + Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n') + '}\n';
  const dest = args.out ? path.resolve(args.out) : path.join(OUT_DIR, `${args.zone}.json`);
  if (args.check) {
    const same = fs.existsSync(dest) && fs.readFileSync(dest, 'utf8') === text;
    console.log(same ? `${path.relative(ROOT, dest)} is up to date` : `${path.relative(ROOT, dest)} DIFFERS from what the inputs build`);
    process.exitCode = same ? 0 : 1;
  } else {
    fs.writeFileSync(dest, text);
    console.log(`wrote ${path.relative(ROOT, dest)} (${(text.length / 1024).toFixed(0)} KB)`);
  }
  const nWalls = Object.values(walls).reduce((s, a) => s + a.length / 4, 0);
  console.log(`  floors ${floors.length}, wall lines ${nWalls}, mobs ${mobs.length}, trash ${trash.length}, pathers ${pathers.length}, links ${links.length}, boxes ${boxes.length}, helpers ${helpers.length}`);
  for (const f of floors) console.log(`    ${f.key.padEnd(10)} ${String(walls[f.key].length / 4).padStart(5)} walls, ${mobs.filter(m => m.f === f.key).length + trash.filter(t => t.f === f.key).length} mobs/trash`);
  for (const l of left) console.log('  left out: ' + l);
}

main().catch(e => die(e && e.stack || String(e)));
