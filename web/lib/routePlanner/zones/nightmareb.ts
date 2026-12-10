// The Lair of Terris Thule (nightmareb): Terris Thule and the Planar Projection that follows her. The data file (nightmareb.json:
// walls by floor, Terris and her script notes, the four statue posts, the placed trash, the way back, her chamber box) is built,
// not written:
//   node scripts/route-planner/build-zone.js nightmareb
// from scripts/route-planner/data/nightmareb/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist step, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './nightmareb.json';

const settings: ZoneSettings = {
  zone: 'nightmareb',
  zoneId: 221,
  name: 'The Lair of Terris Thule',
  title: 'The Lair of Terris Thule route planner',
  blurb: 'The Lair of Terris Thule. Plan the long climb from the zone-in to Terris Thule and the Planar Projection hail, bend the route around walls.',
  popKeys: ['flag_tthule'],
  trashColors: {
    'Sustainer of Nightmares': '#bc8cff', 'Sentry of Nightmares': '#ff7b72', 'Guardian of Terris': '#79c0ff', 'Protector of Terris': '#d29922',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (nightmareb), each with a link to the exact lines.',
  // From nightmareb/*.lua. The zone has one flag boss: Terris Thule (Terris_Thule.lua), whose death spawns the Planar Projection
  // (A_Planar_Projection.lua) that gives the Thelin flag step. Nothing gates her: the path is the trash between the zone-in at the
  // east end and her chamber in the far west.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls); Terris Thule in the far west chamber, then the Planar Projection where she falls.',
    checklist: 'Built in the order the script needs: Terris Thule, then the Planar Projection to hail. The trash on the way is not on the plan; add the stretches you will clear.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    {
      id: 'terris', rank: 1, popKey: 'flag_tthule',
      pins: [
        { mob: 'terris', note: 'Defilers at 79% and 69% (one per player who has damaged her), cancel-magic AE at 50%, four gargoyles at 40%; keep her inside her chamber or she resets at full HP' },
        { mob: 'proj', note: 'Hail the Planar Projection where she falls, within 20 minutes, in the raid or group that killed her' },
      ],
    },
  ],
};

export const nightmareb = makeZone(settings, json as unknown as ZoneJson);
