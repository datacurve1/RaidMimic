// Plane of Time A (potimea): the lobby of the Plane of Time. It holds no bosses: its five portals (doors 8 to 12) carry a raid into the
// guild's own copy of Time B, where the trials and phases are fought. The data file (potimea.json: walls by floor, the five portals,
// the graveyard door) is built, not written:
//   node scripts/route-planner/build-zone.js potimea
// from scripts/route-planner/data/potimea/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build group and the checklist step.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './potimea.json';

const settings: ZoneSettings = {
  zone: 'potimea',
  zoneId: 219,
  name: 'Plane of Time (Time A)',
  title: 'Plane of Time A route planner',
  blurb: 'Plane of Time A. Plan which of the five portals each part of the raid takes into Time B, and bend the walk around walls.',
  popKeys: ['time_join_late'],
  trashColors: {},
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog (all untargetable scenery here). Portals and notes: from SecretsOTheP/quests (potimea), each with a link to the exact lines.',
  // From potimea/player.lua and potimea/219053.lua. The portals need no earlier phase and no order: level 65, a raid of 7 or more, room inside
  // (90 in all; 18 per wing in Phase 1; 36 / 18 / 36 in Phase 2). Phase 1 and 2 land in the wing you clicked; from Phase 3 on, every portal lands at that phase's own spot (219053.lua:12-17).
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls); the five portals are far apart, round the edge of the plane.',
    checklist: 'The five portals in a ring from the zone-in: Air, Water, Earth, Fire, Undead. The scripts set no order; each part of the raid goes through its own, up to 18 a wing in Phase 1.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    {
      id: 'portals', rank: 1, popKey: 'time_join_late',
      pins: [
        { mob: 'portal_air', note: 'Door 8. Phase 1: 18 at most per wing' },
        { mob: 'portal_water', note: 'Door 9' },
        { mob: 'portal_earth', note: 'Door 10' },
        { mob: 'portal_fire', note: 'Door 11' },
        { mob: 'portal_undead', note: 'Door 12' },
      ],
    },
  ],
};

export const potimea = makeZone(settings, json as unknown as ZoneJson);
