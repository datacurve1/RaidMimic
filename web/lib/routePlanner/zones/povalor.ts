// Plane of Valor (povalor): Aerin`Dar and his lair, the glass door and its globe quest, the Halls of Honor portal, and the zone's other
// named mobs and quest NPCs. The data file (povalor.json: walls by floor, the named mobs and their script notes, the placed trash, the
// pathers, the doors and teleports) is built, not written:
//   node scripts/route-planner/build-zone.js povalor
// from scripts/route-planner/data/povalor/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './povalor.json';

const settings: ZoneSettings = {
  zone: 'povalor',
  zoneId: 208,
  name: 'Plane of Valor',
  title: 'Plane of Valor route planner',
  blurb: 'Plane of Valor. Plan the glass-door globe quest, Aerin`Dar and his waking adds, the Planar Projection and the Halls of Honor portal, bend the route around walls.',
  popKeys: ['valor_globe', 'flag_aerindar', 'valor_zone_hoh'],
  trashColors: {
    'Crystalline Arachnae': '#79c0ff', 'Crystalline Golem': '#8b949e', 'Crystalline Crawler': '#a5d6ff', 'Luminii Crawler': '#bc8cff', 'Lucid Arachnae': '#bc8cff',
    'Razorfiend Subduer': '#ff7b72', 'Razorfiend Subjugator': '#ff7b72', 'Razorfiend Suppressor': '#ff7b72', 'Captured Razorfiend': '#ff7b72',
    'Undead Vassal': '#d29922', 'Undead Doorman': '#d29922', 'Undead Footman': '#d29922', 'Diseased Guard': '#d29922', 'Diseased Doorman': '#d29922', 'Skeletal Guardian': '#d29922',
    'a planarian larvae': '#3fb950', 'a festering worm': '#3fb950',
    'Lumbering Beast': '#f0883e', 'Ancient Guardian': '#ffa657',
    'Soldier of Marr': '#56d364', 'Valorian Guard': '#56d364', 'Valorian Sentry': '#56d364', 'Valorian Guardsman': '#56d364', 'Guardian of Marr': '#56d364',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (povalor), each with a link to the exact lines.',
  // From povalor/*.lua. The glass door opens from either switch with A Crystalline Globe (player.lua); Aerin`Dar wakes his adds at 85, 65, 45 and 25% HP
  // (#Aerin-Dar.lua); his death puts the Planar Projection at 360, 2528, 39, and its flag lets the Halls of Honor portal in the tunnel do its work (player.lua).
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls and the floors); the globe quest, Aerin`Dar and the projection, the Halls of Honor portal, then the optional named mobs and quest NPCs.',
    checklist: 'Built in the order the scripts need: the optional globe quest and the glass-door switch, Aerin`Dar (his adds wake as he is hurt) and the Planar Projection, the Halls of Honor portal at the end of the tunnel, then the optional Sleep Walker, the Wandering Spirit and Grenic Drere.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // Rank order is the zone's own gate: the globe opens the glass door before the lair; the projection's flag comes before the portal.
    // The orb quest NPCs are in the order each step needs (player.lua + the four NPC scripts); only the globe itself matters for the door.
    {
      id: 'globe', rank: 1, popKey: 'valor_globe',
      pins: [
        { mob: 'johson', optional: true, note: 'Hail, then say compound: quest step 2' },
        { mob: 'paralin', optional: true, note: "Say things, then prove; hand him the three hearts" },
        { mob: 'aaramis', optional: true, note: "Say aerin (step 3), then mission (step 5)" },
        { mob: 'ryglot', optional: true, note: 'Hand him the three globe pieces for A Crystalline Globe' },
        { mob: 'switch_a', note: 'Click either switch with the globe: the glass door opens' },
      ],
    },
    {
      id: 'aerindar', rank: 2, popKey: 'flag_aerindar', mimicRaid: 'aerindar',
      pins: [
        { mob: 'aerindar', note: 'Wakes his adds at 85, 65, 45 and 25% HP; sent home outside y 2100 to 2880' },
        { mob: 'guards_adds1', optional: true, note: 'Wake at 85%' }, { mob: 'guards_adds2', optional: true, note: 'Wake at 65%' },
        { mob: 'guards_adds3', optional: true, note: 'Wake at 45%' }, { mob: 'guards_adds4', optional: true, note: 'Wake at 25%, with Rahlgon' },
        { mob: 'rahlgon', optional: true, note: 'Woken at 25%' },
        { mob: 'proj', note: 'Hail it with your Mavuin flag at 3: up to 72 raiders, gone after 20 minutes' },
      ],
    },
    { id: 'hoh', rank: 3, popKey: 'valor_zone_hoh', pins: [{ mob: 'hoh_portal', note: 'Click it with the projection\'s flag: Aerin`Dar step 2 and the Halls of Honor zone flag' }] },
    { id: 'sleepwalker', rank: 4, pins: [{ mob: 'sleepwalker', optional: true, note: 'No script; three versions share the spawn point' }] },
    { id: 'spirit', rank: 5, pins: [{ mob: 'spirit', optional: true, note: 'Quest spirit: the Crescent Symbol of Rhaj and the Righteous Amulet of Marr' }] },
    { id: 'grenic', rank: 6, pins: [{ mob: 'grenic', optional: true, note: 'Only while the server has the alternate-access quests on' }] },
  ],
};

export const povalor = makeZone(settings, json as unknown as ZoneJson);
