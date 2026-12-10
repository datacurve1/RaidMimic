// Plane of Water (powater): Coirnav, the Avatar of Water, behind the Guardian of Coirnav. The data file (powater.json: walls by
// depth band, the named mobs and their script notes, the placed trash and the swimmers' paths, the portal back to Tranquility) is built, not written:
//   node scripts/route-planner/build-zone.js powater
// from scripts/route-planner/data/powater/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist step, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './powater.json';

const settings: ZoneSettings = {
  zone: 'powater',
  zoneId: 216,
  name: 'Plane of Water',
  title: 'Plane of Water route planner',
  blurb: 'Plane of Water. Plan the Guardian of Coirnav, the three fiend waves, the three minibosses and Coirnav, and see where the zone\'s named mobs stand.',
  popKeys: ['flag_coirnav'],
  trashColors: {
    'a hraquis mystic': '#bc8cff', 'a hraquis hunter': '#bc8cff', 'a hraquis magus': '#bc8cff', 'a hraquis scout': '#bc8cff', 'a hraquis faith warden': '#bc8cff',
    'a triloun gatherer': '#f0883e', 'a triloun keeper': '#f0883e', 'a triloun diviner': '#f0883e', 'a triloun champion': '#f0883e', 'a triloun water guardian': '#f0883e',
    'a regrua defender': '#3fb950', 'a regrua guardian': '#3fb950', 'a regrua sentry': '#3fb950',
    'a deepwater kraken': '#ff7b72', 'a greater deepwater kraken': '#ff7b72',
    'a great white shark': '#79c0ff', 'a large hammerhead shark': '#79c0ff', 'a reef shark': '#79c0ff', 'a reef hammerhead shark': '#79c0ff',
    'a greater anglerfish': '#d29922', 'an anglerfish': '#d29922',
    'a swarm': '#e3b341',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (powater), each with a link to the exact lines. The four named mobs have no script.',
  // From powater/encounters/Coirnav.lua. The Guardian's death starts a 15-minute clock (never extended): three waves of 25 fiends
  // (waves 2 and 3 at 3 and 5 minutes whether or not the last is dead); Coirnav can be fought only after all 75 are down, the three
  // summoned minibosses take him to 250,000 HP, then he dies and the Essence of Water spawns where he stood.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls and the depth floors); the Guardian, the three waves, the three minibosses, Coirnav and the Essence of Water stay in the order the script forces.',
    checklist: 'Built in the order the script needs: the Guardian of Coirnav (his death starts the 15-minute clock), the three fiend waves, Pwelon, Nrinda and Vamuil, Coirnav, then the Essence of Water to hail.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    {
      id: 'coirnav', rank: 1, popKey: 'flag_coirnav', mimicRaid: 'coirnav',
      pins: [
        { mob: 'guardian', note: 'Kill it to start the attempt: the 15-minute clock runs from its death and wave 1 spawns' },
        { mob: 'wave1', note: 'Wave 1 at once; wave 2 at 3 minutes and wave 3 at 5 minutes, together 75 fiends that must all die' },
        { mob: 'pwelon', note: 'Summoned when the 75th fiend dies; all three must fall before Coirnav can be cut down to 250,000 HP' },
        { mob: 'nrinda' },
        { mob: 'vamuil' },
        { mob: 'coirnav', note: 'Fightable once the fiends are dead; ling waves every 49 seconds in the last phase; a miss of the 15 minutes resets everything for 20 minutes' },
        { mob: 'proj', note: 'Hail Essence of Water where he falls: the Sphere of Coalesced Water, up to 72 raiders' },
      ],
    },
  ],
};

export const powater = makeZone(settings, json as unknown as ZoneJson);
