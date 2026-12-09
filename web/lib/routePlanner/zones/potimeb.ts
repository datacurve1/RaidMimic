// Plane of Time B (potimeb): the five trials, the three Phase 2 lanes, the Phase 3 waves, the eight gods and Quarm. The data file
// (potimeb.json: walls by floor, the scripted spawns, the doors and portals, the leash and region boxes) is built, not written:
//   node scripts/route-planner/build-zone.js potimeb --flip yes
// from scripts/route-planner/data/potimeb/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups and the checklist step. The zone has no placed spawn points and so no trash colours: every mob is spawned by
// the scripts (223077.lua and encounters/Phase*.lua).
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './potimeb.json';

const settings: ZoneSettings = {
  zone: 'potimeb',
  zoneId: 223,
  name: 'Plane of Time B',
  title: 'Plane of Time B route planner',
  blurb: 'Plane of Time B. Plan the five trials, the three lanes of Phase 2, the Phase 3 waves, the eight gods and Quarm, in the order the phases run, bend the route around walls.',
  popKeys: ['flag_quarm'],
  trashColors: {},
  sourceNote: 'No spawn points are placed in this zone (the catalog holds only two controllers). Every pin is a script position from SecretsOTheP/quests (potimeb), each with a link to the exact lines.',
  // From potimeb/223077.lua and encounters/Phase*.lua. The five Phase 1 trials run side by side and all five are needed; then Phase 2
  // (three lanes), Phase 3 (eight waves, two rock bosses), Phase 4 (four gods), Phase 5 (four gods) and Phase 6 (Quarm), each opened
  // by the one before (223077.lua:1185-1265). A guild past the Phase 3 checkpoint skips Phases 1 to 3 for the rest of its cycle.
  buildNotes: {
    greedy: 'Nearest-next from the zone-in ignores the phase order, and the phases only run in order (223077.lua:1185-1198): use the checklist order for a real run. Quarm is always last.',
    checklist: 'Built in the order the scripts force: the five trials (any order, all five), the three Phase 2 lanes, the Phase 3 waves, the four gods of Phase 4 (west pair first), the four gods of Phase 5 (west pair first), then Quarm and the egg.',
  },
  start: { mob: 'zonein', label: 'Zone-in (graveyard)', kind: 'door' },
  groups: [
    // Phase 1: the five trials, all needed, any order. This one climbs the corridor from the fire room (south) to the earth room (north).
    { id: 'fire', rank: 1, popKey: 'flag_quarm', mimicRaid: 'kazrok', pins: [{ mob: 'p1_fire_adds', note: 'Nine mephits down wakes Kazrok' }, { mob: 'kazrok' }] },
    { id: 'water', rank: 2, popKey: 'flag_quarm', mimicRaid: 'anar', pins: [{ mob: 'p1_water_adds' }, { mob: 'anar', note: 'Adds at 90 and 45 percent' }] },
    { id: 'undead', rank: 3, popKey: 'flag_quarm', mimicRaid: 'rythor', pins: [{ mob: 'p1_undead_adds', note: 'Three waves; the eleventh kill wakes Rythor' }, { mob: 'rythor' }] },
    { id: 'air', rank: 4, popKey: 'flag_quarm', mimicRaid: 'neimon', pins: [{ mob: 'p1_air_adds', note: 'The fourth noble raises Neimon' }, { mob: 'neimon' }] },
    { id: 'earth', rank: 5, popKey: 'flag_quarm', mimicRaid: 'terlok', pins: [{ mob: 'p1_earth_adds', note: 'The sixth assassin raises Terlok' }, { mob: 'terlok' }] },
    // Phase 2: three lanes, any order; 54 counted kills with no lane boss alive end it (Phase2.lua:345-354).
    { id: 'lane_bot', rank: 6, popKey: 'flag_quarm', pins: [{ mob: 'p2_bot_adds', note: 'The bosses wake the lane as they walk' }, { mob: 'gutripping' }, { mob: 'war_shapen' }] },
    { id: 'lane_mid', rank: 7, popKey: 'flag_quarm', pins: [{ mob: 'p2_mid_adds', note: 'Three waves; the five of the last raise Ralthos' }, { mob: 'ralthos' }] },
    { id: 'lane_top', rank: 8, popKey: 'flag_quarm', pins: [{ mob: 'p2_top_adds', note: 'The bosses wake the lane as they walk' }, { mob: 'windshapen' }, { mob: 'overseer' }] },
    // Phase 3: eight waves of ten, then the two rock bosses; clearing it sets the checkpoint for the cycle.
    {
      id: 'phase3', rank: 9, popKey: 'flag_quarm',
      pins: [
        { mob: 'p3_entry' }, { mob: 'p3_waves', note: 'Eight waves: two bosses and eight adds each; ten kills end a wave' },
        { mob: 'super_guardian', note: 'Wave 9: both rock bosses; their deaths end Phase 3' }, { mob: 'avatar_elements' }, { mob: 'p3_portal' },
      ],
    },
    // Phase 4: four gods, any order (west pair first, nearest the landing).
    { id: 'saryrn', rank: 10, popKey: 'flag_quarm', mimicRaid: 'saryrn-t', pins: [{ mob: 'p4_entry' }, { mob: 'saryrn' }] },
    { id: 'terris', rank: 11, popKey: 'flag_quarm', mimicRaid: 'terris-t', pins: [{ mob: 'terris' }] },
    { id: 'tallon', rank: 12, popKey: 'flag_quarm', mimicRaid: 'tallon', pins: [{ mob: 'tallon', note: 'Taken west of x 250 he is sent home' }] },
    { id: 'vallon', rank: 13, popKey: 'flag_quarm', mimicRaid: 'vallon', pins: [{ mob: 'vallon' }, { mob: 'p4_portal', note: 'The sundial opens the way to Phase 5 once all four gods are down' }] },
    // Phase 5: four gods, each locked until his room guards are dead (Phase5.lua:466-492); west pair first, then through the east gate.
    { id: 'cazic', rank: 14, popKey: 'flag_quarm', mimicRaid: 'cazic', pins: [{ mob: 'p5_entry' }, { mob: 'p5_cazic_guards', note: 'All twelve first' }, { mob: 'cazic' }] },
    { id: 'bertox', rank: 15, popKey: 'flag_quarm', mimicRaid: 'bertox-t', pins: [{ mob: 'p5_bertox_guards', note: 'All twelve first' }, { mob: 'bertox' }] },
    { id: 'rallos', rank: 16, popKey: 'flag_quarm', mimicRaid: 'rallos-t', pins: [{ mob: 'p5_rallos_guards', note: 'All twelve first' }, { mob: 'rallos' }] },
    { id: 'innoruuk', rank: 17, popKey: 'flag_quarm', mimicRaid: 'innoruuk', pins: [{ mob: 'p5_inno_guards', note: 'All twelve first' }, { mob: 'innoruuk' }] },
    // Phase 6: the dial in the Phase 5 hall, Quarm, then the egg (Zebuxoruk and Druzzil Ro send everyone out).
    {
      id: 'quarm', rank: 18, popKey: 'flag_quarm', mimicRaid: 'quarm', last: true,
      pins: [{ mob: 'quarm_dial', note: 'Needs all four Phase 5 gods down' }, { mob: 'quarm' }, { mob: 'quarm_egg', note: 'Attackable once Quarm is dead; its death starts the exit' }],
    },
  ],
};

export const potimeb = makeZone(settings, json as unknown as ZoneJson);
