// Temple of Marr (hohonorb): Lord Mithaniel Marr and the three guardians that keep him untargetable. The data file (hohonorb.json:
// walls by floor, the four bosses and their script notes, the placed trash, the return portal, Marr's leash box) is built, not written:
//   node scripts/route-planner/build-zone.js hohonorb
// from scripts/route-planner/data/hohonorb/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist step, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './hohonorb.json';

const settings: ZoneSettings = {
  zone: 'hohonorb',
  zoneId: 220,
  name: 'Temple of Marr',
  title: 'Temple of Marr route planner',
  blurb: 'Temple of Marr. Plan the three guardians (Edium, Halon of Marr, Ralthazor), Lord Mithaniel Marr and the Planar Projection hail, bend the route around walls.',
  popKeys: ['flag_marr'],
  trashColors: {
    'Temple Guardian': '#79c0ff', 'Wrulon Guard': '#f0883e', 'Guardian Wrulon': '#ffa657', 'Wrulon Protector': '#ff7b72',
    'Honorable Protector': '#d29922', 'Honorable Protector of Marr': '#e3b341',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (hohonorb), each with a link to the exact lines.',
  // From hohonorb/*.lua. Mithaniel is untargetable until the three guardians are dead (any order, counted by spawn point 3 s after each death);
  // his death spawns the Projection, whose hail gives the flag.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls and floors); the three guardians, then Lord Mithaniel Marr, then the Projection where he falls.',
    checklist: 'Built in the order the scripts need: the three guardians (the scripts set no order among them), Lord Mithaniel Marr, then the Planar Projection to hail. The trial credits from Halls of Honor decide whether the hail gives the flag.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // The guardians can fall in any order; this one walks east from the zone-in (Edium, Halon, Ralthazor, the nearest to Marr).
    {
      id: 'guardians', rank: 1, popKey: 'flag_marr', mimicRaid: 'marr',
      pins: [
        { mob: 'edium', note: 'Any order: Marr stays untargetable until all three are dead' },
        { mob: 'halon' },
        { mob: 'ralthazor', note: 'The third death makes Marr targetable 3 s later' },
      ],
    },
    {
      id: 'marr', rank: 2, popKey: 'flag_marr',
      pins: [
        { mob: 'marr', note: 'Pulled west of x 2200 he is sent home, hate wiped; keep him in the east end' },
        { mob: 'proj', note: 'Hail the Projection where he falls, within 20 minutes, in the raid or group that won' },
      ],
    },
  ],
};

export const hohonorb = makeZone(settings, json as unknown as ZoneJson);
