// Plane of Disease (podisease): Grummus and the Planar Projection, plus the optional Aramin, Gryme and Rallius Rattican fights. The data file
// (podisease.json: walls by floor, the named mobs and their script notes, the placed trash, the path grids, the zone lines) is built, not written:
//   node scripts/route-planner/build-zone.js podisease
// from scripts/route-planner/data/podisease/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist step, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './podisease.json';

const settings: ZoneSettings = {
  zone: 'podisease',
  zoneId: 205,
  name: 'Plane of Disease',
  title: 'Plane of Disease route planner',
  blurb: 'Plane of Disease. Plan Grummus and the Planar Projection to the Crypt of Decay, and the optional Aramin, Gryme and Rallius Rattican, bend the route around walls.',
  popKeys: ['flag_grummus'],
  trashColors: {
    'diseased rat': '#8b949e', 'pestilent rat': '#d29922', 'Lightcrawler Pest': '#79c0ff', 'Diseased Underbulk': '#f0883e',
    'arachnae terranis': '#bc8cff', 'deathbone magus': '#ff7b72', 'pestilence priest': '#56d364', 'firebone caster': '#e3b341',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (podisease), each with a link to the exact lines.',
  // From podisease/*.lua. Grummus's death spawns the Planar Projection where he fell (#Grummus.lua:5-7); the optional fights are Aramin
  // (#Aramin_the_Spider_Guardian.lua) and Rallius Rattican (encounters/Ratboss.lua). Gryme has no script.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls); Grummus and his Planar Projection come first, then the optional keep fights and the rat sump.',
    checklist: 'Built in the order the scripts need: Grummus, then the Planar Projection to hail. Aramin, Gryme and Rallius Rattican set no flag and are laid down after, as optional.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    {
      id: 'grummus', rank: 1, popKey: 'flag_grummus',
      pins: [
        { mob: 'grummus', note: 'Flag boss; walks a path from his spawn point' },
        { mob: 'proj', note: 'Hail the Planar Projection where Grummus falls: up to 144 hails, gone after 20 minutes. Then push the pipe aside and drop into the Crypt of Decay' },
      ],
    },
    { id: 'aramin', rank: 2, pins: [{ mob: 'aramin', optional: true, note: 'Optional, no flag' }, { mob: 'aramin_serioun', optional: true }, { mob: 'aramin_maleveler', optional: true }] },
    { id: 'gryme', rank: 3, pins: [{ mob: 'gryme', optional: true, note: 'Optional; no script covers him' }] },
    {
      id: 'rallius', rank: 4,
      pins: [
        { mob: 'rallius', optional: true, note: 'Optional; the first fight starts the wave event' },
        { mob: 'rat_spiders', optional: true }, { mob: 'rat_cronies', optional: true }, { mob: 'rat_youths', optional: true },
      ],
    },
  ],
};

export const podisease = makeZone(settings, json as unknown as ZoneJson);
