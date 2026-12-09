// Plane of Nightmares (ponightmare): Thelin's hedge maze and the portal to the Lair of Terris Thule, plus the optional events
// (Aid Eino's escort, Mujaki's rooms, Deyid on Seilaen's plateau, the hobgoblin chain). The data file (ponightmare.json: walls by
// floor, the named mobs and their script notes, the placed trash, the scripted event spawns, the portals, the room boxes) is built,
// not written:
//   node scripts/route-planner/build-zone.js ponightmare
// from scripts/route-planner/data/ponightmare/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './ponightmare.json';

const settings: ZoneSettings = {
  zone: 'ponightmare',
  zoneId: 204,
  name: 'Plane of Nightmares',
  title: 'Plane of Nightmares route planner',
  blurb: 'Plane of Nightmares. Plan Thelin’s hedge maze and the portal to the Lair of Terris Thule, and the optional events (Aid Eino, Mujaki, Deyid), bend the route around walls.',
  popKeys: ['flag_hedge', 'essences_escort'],
  trashColors: {
    'Horror Hobgoblin': '#f0883e', 'Torment Bat': '#8b949e', 'Terror Bat': '#79c0ff', 'Tremulous Bat': '#56d364', 'Agony Mephit': '#ff7b72',
    'Mephit': '#d29922', 'Misery Mephit': '#bc8cff', 'Ethereal Banshee': '#a371f7', 'Bullyrag Bat': '#db61a2', 'Gnarled Treant': '#3fb950',
    'Blood Raven': '#f85149', 'Young Bat': '#6e7681', 'Dark Visage': '#58a6ff', 'Nightstalker': '#e3b341',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (ponightmare), each with a link to the exact lines.',
  // From ponightmare/encounters/Maze.lua, player.lua, Aid_Eino.lua, encounters/Mujaki.lua, Seilaen.lua and the # scripts.
  // The one flag step is the maze: say ready outside (Thelin flag at 1 needed), say ready inside within 5 minutes, six dagger-piece waves,
  // the construct, the shard, Terris's talk, a hail for the flag, then the portal (player.lua:3-16). Everything else is optional.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls). The maze is one room of three: its pins run in the order Thelin walks.',
    checklist: 'Built in the order the scripts need: Thelin outside, then inside room 1 (his six dagger-piece stops, the construct, Terris), the Lair portal; then the optional events: Aid Eino’s escort, Mujaki, Deyid, the hobgoblin chain and the named uniques.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    {
      id: 'maze', rank: 1, popKey: 'flag_hedge',
      pins: [
        { mob: 'thelin_out', note: 'Needs the Thelin flag at 1 (Adroha). Say ready; your group within 150 units is carried into a free room' },
        { mob: 'thelin_in_1', note: 'Say ready within 5 minutes of the first group arriving; he then walks and the dream is sealed' },
        { mob: 'maze_w1' }, { mob: 'maze_w2' }, { mob: 'maze_w3' }, { mob: 'maze_w4' }, { mob: 'maze_w5' }, { mob: 'maze_w6' },
        { mob: 'maze_construct', note: 'The last of the dagger: it drops the Dagger Blade Shard; hand it to Thelin' },
        { mob: 'maze_terris', note: 'Terris talks, then gates away; hail Thelin for the flag (1 to 2)' },
        { mob: 'lair_door', note: 'Click it with the Thelin flag at 2 or more: that sets the Lair’s zone flag' },
      ],
    },
    {
      id: 'eino', rank: 2, popKey: 'essences_escort',
      pins: [
        { mob: 'eino_start', optional: true, note: 'At night only: say Quellious be my guide beside the tree' },
        { mob: 'eino_w1', optional: true }, { mob: 'eino_w2', optional: true }, { mob: 'eino_w3', optional: true }, { mob: 'eino_w4', optional: true },
        { mob: 'dreamkeeper', optional: true, note: 'Loot the Strand of Nightmare; give it to Eino at the Tranquility portal' },
      ],
    },
    { id: 'mujaki', rank: 3, pins: [{ mob: 'etumer', optional: true, note: 'Only where the Mujaki event is loaded (guild instance)' }, { mob: 'mujaki_adds_1', optional: true }, { mob: 'mujaki_1', optional: true, note: 'Targetable about 18 minutes after the first group arrives' }] },
    { id: 'deyid', rank: 4, pins: [{ mob: 'seilaen', optional: true, note: 'Up to two groups are ported to the plateau' }, { mob: 'deyid', optional: true }] },
    { id: 'hobgoblins', rank: 5, pins: [{ mob: 'bullyrag', optional: true }, { mob: 'painwrack', optional: true }, { mob: 'fearsome', optional: true }, { mob: 'anguish', optional: true, note: 'Its death puts the Bullyrag Bat on 24 hours' }] },
    { id: 'uniques', rank: 6, pins: [{ mob: 'vhaksiz', optional: true }, { mob: 'matriarch', optional: true }, { mob: 'untel', optional: true }] },
  ],
};

export const ponightmare = makeZone(settings, json as unknown as ZoneJson);
