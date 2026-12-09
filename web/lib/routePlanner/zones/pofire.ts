// Plane of Fire (pofire): the Fennin Ro event. The data file (pofire.json: walls by floor, the named mobs and their script notes,
// the scripted army and council, the placed trash, the pathers, the tree door back to Tranquility) is built, not written:
//   node scripts/route-planner/build-zone.js pofire
// from scripts/route-planner/data/pofire/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist step, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './pofire.json';

const settings: ZoneSettings = {
  zone: 'pofire',
  zoneId: 217,
  name: 'Plane of Fire',
  title: 'Plane of Fire route planner',
  blurb: 'Plane of Fire. Plan the Guardian of Doomfire, the four stages of Fennin Ro\'s army, Fennin Ro himself and the Essence of Fire to hail, bend the route around walls.',
  popKeys: ['flag_fennin'],
  trashColors: {
    'a doomfire guardian': '#ff7b72', 'a doomfire protector': '#f0883e', 'a doomfire soldier': '#d29922', 'a jopal hunter': '#56d364',
    'a jopal gatherer': '#3fb950', 'a defender of fire': '#bc8cff', 'a soldier of fire': '#a371f7', 'an obsidian lava spider': '#8b949e',
    'a great flame lord': '#79c0ff', 'a magma rocklord': '#58a6ff',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (pofire), each with a link to the exact lines.',
  // From pofire/encounters/Fennin.lua. The Guardian of Doomfire's death starts the attempt (stage 1, 41 mobs); each stage starts when every mob of
  // the one before is dead: stage 2 (20, with the four commanders), stage 3 (the four of the Council of Fire), stage 4 (Fennin Ro and ten Elite
  // Guardians). One 17,500 s clock runs through all of it, fights included; Essence of Fire spawns where Fennin dies.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls); the Fennin event stays one chain: the Guardian of Doomfire, stage 1, stage 2 and its commanders, the Council of Fire, then Fennin Ro and Essence of Fire.',
    checklist: 'Built in the order the script forces: the Guardian of Doomfire, the four stages of the army, Fennin Ro, then Essence of Fire to hail. The other named mobs of the plane are optional and come after.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    {
      id: 'fennin', rank: 1, popKey: 'flag_fennin', mimicRaid: 'fennin',
      pins: [
        { mob: 'guardian', note: 'Its death starts the attempt: stage 1 spawns at once and the 17,500 s clock starts' },
        { mob: 's1_reavers', note: 'Stage 1: 41 mobs in all (reavers, healers, magi, fiends); the pin is the middle of the 17 reavers' },
        { mob: 's1_healers', optional: true, note: 'Stage 1: 7 healers' },
        { mob: 's1_magi', optional: true, note: 'Stage 1: 8 magi' },
        { mob: 's1_darkfiends', optional: true, note: 'Stage 1: 3 darkfiends' },
        { mob: 's1_chaosfiends', optional: true, note: 'Stage 1: 3 chaosfiends' },
        { mob: 's1_ragefiends', optional: true, note: 'Stage 1: 3 ragefiends' },
        { mob: 's2_reavers', note: 'Stage 2 starts when the last stage 1 mob dies: 16 soldiers (the pin is the reavers) and four commanders' },
        { mob: 's2_healers', optional: true, note: 'Stage 2: 5 healers' },
        { mob: 's2_magi', optional: true, note: 'Stage 2: 4 magi' },
        { mob: 's2_azobian', note: 'Commander: all four must die for stage 3' },
        { mob: 's2_javonn', note: 'Commander' },
        { mob: 's2_hebab', note: 'Commander' },
        { mob: 's2_reax', note: 'Commander' },
        { mob: 's3_kirtra', note: 'Council of Fire: spawns together with the other three; all four must die for stage 4' },
        { mob: 's3_traxom', note: 'Council of Fire' },
        { mob: 's3_crato', note: 'Council of Fire' },
        { mob: 's3_prollaz', note: 'Council of Fire' },
        { mob: 'elites', optional: true, note: 'Ten Elite Guardians of Ro arrive with Fennin; his own kill ends the attempt' },
        { mob: 'fennin', note: 'Level 80, 1,000,000 HP. The shared clock keeps running; a kill locks the Guardian for 138 hours' },
        { mob: 'proj', label: 'Hail Essence of Fire', kind: 'objective', note: 'Hail where Fennin falls for the Globe of Dancing Flame, up to 72 raiders, 20 minutes' },
      ],
    },
    // The plane's other named mobs: catalog rows only (no script names them), none gates the checklist, so each is optional, after the event.
    { id: 'named_north', rank: 2, pins: [{ mob: 'blazzax', optional: true, note: 'Named (catalog only)' }, { mob: 'babnoxis', optional: true, note: 'Named (catalog only)' }, { mob: 'quavonis', optional: true, note: 'Named (catalog only)' }] },
    { id: 'named_mid', rank: 3, pins: [{ mob: 'pyronis', optional: true, note: 'Named (catalog only)' }, { mob: 'magmaton', optional: true, note: 'Named (catalog only)' }, { mob: 'jaxoliz', optional: true, note: 'Named (catalog only)' }, { mob: 'criare', optional: true, note: 'Named (catalog only)' }] },
    { id: 'named_generals', rank: 4, pins: [{ mob: 'druav', optional: true, note: 'Named (catalog only)' }, { mob: 'yozanni', optional: true, note: 'Named (catalog only), high ground' }, { mob: 'reparm', optional: true, note: 'Named (catalog only), high ground' }] },
  ],
};

export const pofire = makeZone(settings, json as unknown as ZoneJson);
