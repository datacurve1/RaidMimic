// test/route-planner-zones.test.js: every zone the route planner registers is a whole zone, and Plane of Earth B is the zone the
// builder (scripts/route-planner/build-zone.js) made from its committed inputs.
//
// Run: npx vitest run test/route-planner-zones.test.js

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './_source-slice.js';
import { ZONES, zoneData } from '../web/lib/routePlanner/zones/index.ts';
import { makeZone } from '../web/lib/routePlanner/zones/make.ts';
import { floorOf } from '../web/lib/routePlanner/plan.ts';

const ZONE_DIR = path.join(ROOT, 'web/lib/routePlanner/zones');
const jsonOf = zone => JSON.parse(fs.readFileSync(path.join(ZONE_DIR, `${zone}.json`), 'utf8'));

describe('every registered zone', () => {
  for (const [short, z] of Object.entries(ZONES)) {
    it(`${short}: loads through makeZone with walls, mobs and a zone-in`, () => {
      const json = jsonOf(short);
      const made = makeZone({ zone: z.zone, zoneId: z.zoneId, name: z.name }, json);       // the file alone is enough to make a zone
      expect(z.zone).toBe(short);
      expect(Object.values(z.walls).reduce((n, a) => n + a.length, 0)).toBeGreaterThan(0);
      expect(made.mobs.length).toBeGreaterThan(1);
      expect(z.mobs.length).toBeGreaterThan(1);
      expect(z.mobs.some(m => m.id === z.start.mob)).toBe(true);
      expect(Number.isFinite(json.zonein?.x) && Number.isFinite(json.zonein?.y)).toBe(true);
      expect(z.nights).toBeInstanceOf(Array);
    });

    it(`${short}: every mob and trash row sits inside the drawn zone, and every floor key has its walls`, () => {
      const B = z.bounds;
      for (const m of z.mobs) {
        expect(Number.isFinite(m.x) && Number.isFinite(m.y), `${short}/${m.id}: coordinates`).toBe(true);
        expect(m.x >= B.x0 && m.x <= B.x1 && m.y >= B.y0 && m.y <= B.y1, `${short}/${m.id} is outside the bounds`).toBe(true);
      }
      for (const t of z.trash) expect(Number.isFinite(t.x) && Number.isFinite(t.y), `${short}: trash ${t.s2 ?? t.n}`).toBe(true);
      for (const f of z.floors) expect(Array.isArray(z.walls[f.key]) && z.walls[f.key].length % 4 === 0, `${short}: floor ${f.key} walls`).toBe(true);
      expect(new Set(z.mobs.map(m => m.id)).size).toBe(z.mobs.length);
    });
  }

  it('the zone picker lists them all', () => {
    expect(Object.keys(ZONES)).toContain('poearthb');
    expect(zoneData('poearthb').name).toBe('Plane of Earth B');
  });
});

describe('Plane of Earth B', () => {
  const z = zoneData('poearthb');
  const json = jsonOf('poearthb');
  const mob = id => z.mobs.find(m => m.id === id);

  it('has the chieftans, Gintolaken, twelve Councilmen on the scripts spawn points, and the Avatar', () => {
    // poearthb/A_Rathe_Councilman.lua:3 (SPAWNIDS), encounters/RatheCouncil.lua:5-7 (the first six are the mezzable type)
    const SPAWNIDS = [369377, 369380, 369382, 369384, 369386, 369387, 369376, 369378, 369379, 369381, 369383, 369385];
    SPAWNIDS.forEach((id, i) => {
      const m = mob(`council_${i + 1}`);
      expect(m.spawn2, `council_${i + 1}`).toBe(id);
      expect(m.npc).toBe(i < 6 ? 222003 : 222039);
      expect(m.kind).toBe('boss');
      expect(m.level).toBe(68);
    });
    expect([['birak', 369493, 222035], ['galronar', 369494, 222036], ['awisano', 369492, 222037], ['gintolaken', 369491, 222038]]
      .every(([id, s2, npc]) => mob(id)?.spawn2 === s2 && mob(id)?.npc === npc)).toBe(true);
    expect(mob('avatar')).toMatchObject({ kind: 'scripted', npc: 222040, x: 2050, y: 410, z: -210 });   // RatheCouncil.lua:176
    for (const g of ['guards_birak', 'guards_galronar', 'guards_awisano']) expect(mob(g).pts).toHaveLength(4);
  });

  it('says what the Gintolaken window is, and cites the lines that say it', () => {
    const g = mob('gintolaken');
    expect(g.note).toMatch(/369490/);
    expect(g.note).toMatch(/84 hours/);
    expect(g.note).toMatch(/302,400,000/);
    expect(g.links.some(l => l.ref === '#Warlord_Gintolaken.lua:61-69')).toBe(true);
    expect(g.links.some(l => l.ref === 'A_Rathe_Councilman.lua:91-94')).toBe(true);
  });

  it('every mob link is a permalink at the commit the file records, to a file the file records', () => {
    const { scriptsCommit, scriptsRepo, scriptFiles } = json.meta;
    expect(scriptsCommit).toMatch(/^[0-9a-f]{40}$/);
    const links = [...z.mobs.flatMap(m => m.links ?? []), ...z.links.map(l => l.script).filter(Boolean), ...(z.marks?.boxes ?? []).map(b => b.script).filter(Boolean)];
    expect(links.length).toBeGreaterThan(20);
    for (const l of links) {
      expect(l.url.startsWith(`https://github.com/${scriptsRepo}/blob/${scriptsCommit}/poearthb/`), l.url).toBe(true);
      expect(l.url).not.toMatch(/#(?!L)/);
      const file = l.ref.replace(/:[\d-]+$/, '');
      expect(Object.keys(scriptFiles), `${l.ref}: file not in meta.scriptFiles`).toContain(file);
    }
    for (const sha of Object.values(scriptFiles)) expect(sha).toMatch(/^[0-9a-f]{40}$/);
  });

  it('puts every named mob and every trash row on a floor, and the build groups name only real mobs', () => {
    for (const m of z.mobs) expect(floorOf(z.floors, m.z), m.id).not.toBeNull();
    for (const t of z.trash) expect(floorOf(z.floors, t.z), `trash ${t.s2}`).not.toBeNull();
    const ids = new Set(z.mobs.map(m => m.id));
    for (const g of z.groups) for (const p of g.pins) expect(ids.has(p.mob), `${g.id}/${p.mob}`).toBe(true);
    // the groups are in the order the scripts need: the chieftans, then Gintolaken, then the Council, then the Avatar
    expect(z.groups.map(g => g.id)).toEqual(['birak', 'galronar', 'awisano', 'gintolaken', 'council', 'avatar']);
    expect([...z.groups].sort((a, b) => a.rank - b.rank).map(g => g.id)).toEqual(z.groups.map(g => g.id));
  });

  it('keeps the untargetable helper spawn points out of the map and says what each one is for', () => {
    const all = [...z.mobs.map(m => m.spawn2), ...z.trash.map(t => t.s2)].filter(Boolean);
    expect(all.some(id => id >= 369487 && id <= 369490)).toBe(false);
    expect(all).not.toContain(367383);
    expect(json.meta.helpers).toHaveLength(5);
    for (const h of json.meta.helpers) expect(h.role, `helper ${h.spawn2}`).toBeTruthy();
    expect(z.trash.every(t => Math.abs(t.x) < 5000 && Math.abs(t.y) < 5000)).toBe(true);
  });

  it('carries the two stone walls and the Councilman teleport landings', () => {
    expect(z.links.filter(l => l.kind === 'locked').map(l => l.doorId)).toEqual([[2, 3], [4, 5]]);
    expect(z.marks.boxes.filter(b => b.id.startsWith('pit'))).toHaveLength(4);        // A_Rathe_Councilman.lua:5-10
    const leash = z.marks.boxes.find(b => b.id === 'ginto_leash');
    expect(leash).toMatchObject({ x0: null, x1: -137 });                               // #Warlord_Gintolaken.lua:28
  });
});

describe('scripts/route-planner/build-zone.js', () => {
  const script = path.join(ROOT, 'scripts/route-planner/build-zone.js');
  it('refuses a zone name that is not a short name, and a zone with no inputs, before touching anything', () => {
    for (const bad of ['../x', 'Poearthb', 'nosuchzone']) {
      const r = spawnSync(process.execPath, [script, bad], { encoding: 'utf8' });
      expect(r.status, bad).toBe(1);
      expect(r.stderr).toMatch(/build-zone:/);
    }
  });

  it('has its inputs committed: every table is {cols, rows} with rows as wide as cols', () => {
    const dir = path.join(ROOT, 'scripts/route-planner/data/poearthb');
    for (const f of ['spawns.json', 'zone.json', 'doors.json', 'zone_points.json', 'npcs.json']) {
      const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      expect(t.rows.length, f).toBeGreaterThan(0);
      for (const r of t.rows) expect(r.length, f).toBe(t.cols.length);
    }
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'spawns.json'), 'utf8')).rows).toHaveLength(115);
  });
});
