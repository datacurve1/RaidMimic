// Plane of Earth (poeartha): the four earth rings and A Mystical Arbitor of Earth. The data file (poeartha.json: walls by floor,
// the ring triggers and temples, the placed trash, the pathers, the doors) is built, not written:
//   node scripts/route-planner/build-zone.js poeartha
// from scripts/route-planner/data/poeartha/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist step, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './poeartha.json';

const settings: ZoneSettings = {
  zone: 'poeartha',
  zoneId: 218,
  name: 'Plane of Earth',
  title: 'Plane of Earth route planner',
  blurb: 'Plane of Earth. Plan the Stone, Mud, Dust and Vine rings, Tantisala Jaggedtooth and A Mystical Arbitor of Earth, bend the route around walls.',
  popKeys: ['flag_arbitor', 'earth_key'],
  trashColors: {
    'Gemmed Guardian': '#79c0ff', 'Majestic Gemwalker': '#bc8cff', 'Crystalline Formation': '#56d364', 'Gemmed Protector': '#d29922',
    'Earthen Mudslinger': '#8b949e', 'Deadly Earth Armadillo': '#f0883e', 'Stone Abomination': '#ff7b72', 'Earthen Warden': '#3fb950',
    'Fearsome Earthcrafter': '#e3b341', 'Earthcrafted Assassin': '#ffa657', 'Korascian Hunter': '#a5d6ff', 'Mass of Living Earth': '#7ee787',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (poeartha), each with a link to the exact lines.',
  // From poeartha/*.lua. Each ring is started by killing its trigger mobs and ends with a signal to arbitor_guy.lua, which spawns the
  // Arbitor once all four signals are inside 48 hours (the checklist text says 24; the script says 48). The Passkey comes from hailing the Projection.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls and floors); each ring is its trigger mobs, then the temple stages, then the boss; the Arbitor and his Projection come last.',
    checklist: 'Built in the order the scripts allow: the four rings (any order, all inside 48 hours), Tantisala for the optional tunnel key, then the Arbitor and the Planar Projection.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // The rings can go in any order; this walks from the zone-in (north-west) to the Stone temple, across the Mud temple, down to the Dust and Vine temples.
    { id: 'stone', rank: 1, popKey: 'flag_arbitor', pins: [{ mob: 'stone_triggers', note: 'All eight, two of each kind; each kind raises its fortifications' }, { mob: 'stone_forts' }, { mob: 'stone_boss' }] },
    { id: 'mud', rank: 2, popKey: 'flag_arbitor', pins: [{ mob: 'mud_blue', note: 'All sixteen must be up when the first one dies' }, { mob: 'mud_reds' }, { mob: 'mud_boss', note: 'After the Sludge Lurker and four Filth Gorgers' }] },
    { id: 'dust', rank: 3, popKey: 'flag_arbitor', pins: [{ mob: 'dust_warder' }, { mob: 'dust_devotees' }, { mob: 'dust_tri' }, { mob: 'dust_boss' }] },
    { id: 'vine', rank: 4, popKey: 'flag_arbitor', pins: [{ mob: 'vine_beasts', note: 'Thirty beasts; every third raises a Bloodthirsty Vegerog' }, { mob: 'vine_boss' }] },
    { id: 'tantisala', rank: 5, popKey: 'earth_key', pins: [{ mob: 'tantisala', optional: true, note: 'Optional: drops the Gem-Etched Key for the tunnel door' }] },
    {
      id: 'arbitor', rank: 6, popKey: 'flag_arbitor', last: true,
      pins: [
        { mob: 'arbitor', note: 'Spawns when all four rings are done inside 48 hours of each other' },
        { mob: 'proj', note: 'Hail A Planar Projection where the Arbitor falls for the Passkey of the Twelve (up to 72 raiders)' },
      ],
    },
  ],
};

export const poeartha = makeZone(settings, json as unknown as ZoneJson);
