// Plane of Earth B (poearthb): the Rathe Council and the Avatar of Earth. The data file (poearthb.json: walls by floor, the named
// mobs and their script notes, the placed trash, the two stone walls, the Councilman teleport landings) is built, not written:
//   node scripts/route-planner/build-zone.js poearthb
// from scripts/route-planner/data/poearthb/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist step, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './poearthb.json';

const settings: ZoneSettings = {
  zone: 'poearthb',
  zoneId: 222,
  name: 'Plane of Earth B',
  title: 'Plane of Earth B route planner',
  blurb: 'Plane of Earth B. Plan the three chieftans, Warlord Gintolaken, the twelve Rathe Councilmen and the Avatar of Earth, bend the route around walls.',
  popKeys: ['flag_rathe'],
  trashColors: {
    'Council Protector': '#d29922', 'Dirtfilled Earth Golem': '#8b949e', 'Keeper of Earth': '#bc8cff', 'Towering Geomancer': '#79c0ff',
    'Vekerchiki Soldier': '#f0883e', 'Earthen Berserker': '#ff7b72', 'Guardian of the Twelve': '#56d364', 'Bloodthirsty Moss Warlord': '#3fb950',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (poearthb), each with a link to the exact lines.',
  // From poearthb/*.lua. Each chieftan only appears once his four guards are down; Gintolaken only once all three markers are gone (The.lua);
  // the Councilmen are kill-credited for 7 minutes each, and the twelfth death starts the Avatar (encounters/RatheCouncil.lua).
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls); each chieftan comes after his four guards, then Gintolaken, the twelve Councilmen, the Avatar and Essence of Earth.',
    checklist: 'Built in the order the scripts need: the three chieftans (each after his guards), Warlord Gintolaken, the twelve Rathe Councilmen (the six mezzable first), the Avatar of Earth, then Essence of Earth to hail.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // Rank order is the script's own gate: the chieftans and Gintolaken come before the Council. The three chieftans can go in any order;
    // this one walks west to east from the zone-in (Birak, Galronar, Awisano).
    { id: 'birak', rank: 1, popKey: 'flag_rathe', pins: [{ mob: 'guards_birak', note: 'All four Stonefist Clansmen; the last one down lets Birak spawn' }, { mob: 'birak' }] },
    { id: 'galronar', rank: 2, popKey: 'flag_rathe', pins: [{ mob: 'guards_galronar', note: 'All four Rock-Studded Champions; the last one down lets Galronar spawn' }, { mob: 'galronar' }] },
    { id: 'awisano', rank: 3, popKey: 'flag_rathe', pins: [{ mob: 'guards_awisano', note: 'All four Myrmidons of Stone; the last one down lets Awisano spawn' }, { mob: 'awisano' }] },
    { id: 'gintolaken', rank: 4, popKey: 'flag_rathe', pins: [{ mob: 'gintolaken', note: 'Spawns once all three chieftans are down. His death opens the 84-hour window for the Council.' }] },
    {
      id: 'council', rank: 5, popKey: 'flag_rathe', mimicRaid: 'rathe',
      pins: [
        { mob: 'council_1' }, { mob: 'council_2' }, { mob: 'council_3' }, { mob: 'council_4' }, { mob: 'council_5' }, { mob: 'council_6' },
        { mob: 'council_7' }, { mob: 'council_8' }, { mob: 'council_9' }, { mob: 'council_10' }, { mob: 'council_11' }, { mob: 'council_12' },
      ],
    },
    {
      id: 'avatar', rank: 6, popKey: 'flag_rathe',
      pins: [
        { mob: 'avatar', note: 'Spawns when the twelfth Councilman dies (each death counts for 7 minutes)' },
        { mob: 'proj', note: 'Hail Essence of Earth where the Avatar falls: the Mound of Living Stone, up to 72 raiders' },
      ],
    },
  ],
};

export const poearthb = makeZone(settings, json as unknown as ZoneJson);
