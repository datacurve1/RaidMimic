// The Crypt of Decay (codecay): the Carprin chapel chain (Carprin Deatharn to Tarkil Adan) and the Bertoxxulous event in the lower
// crypt. The data file (codecay.json: walls by floor, the named mobs and their script notes, the placed trash, the pathers, the bone
// throne door) is built, not written:
//   node scripts/route-planner/build-zone.js codecay
// from scripts/route-planner/data/codecay/ (the eqemu_* query results and curation.json). This file is the hand-written part: the
// build groups, the checklist steps, the trash colours. Two floors: the upper crypt (z 0 to -100) and the lower crypt (z about -240
// to -290), joined by the bone throne door.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './codecay.json';

const settings: ZoneSettings = {
  zone: 'codecay',
  zoneId: 200,
  name: 'The Crypt of Decay',
  title: 'The Crypt of Decay route planner',
  blurb: 'The Crypt of Decay. Plan the Carprin chapel chain (Carprin, Avhi, the Bishop, the generals, the High Priest, Tarkil Adan) and the Bertoxxulous event in the lower crypt, bend the route around walls.',
  popKeys: ['flag_carprin', 'flag_bert'],
  trashColors: {
    'Knight of Decay': '#d29922', 'Priest of Decay': '#56d364', 'Necromancer of Decay': '#bc8cff',
    'Elite Knight of Decay': '#e3b341', 'Elite Priest of Decay': '#3fb950', 'Elite Necromancer of Decay': '#a371f7',
    'Corrupted Knight': '#f0883e', 'Elite Corrupted Knight': '#ffa657', 'Death Knight': '#ff7b72', 'Elite Death Knight': '#f85149',
    'Pestilence Priest': '#56d364', 'Pestilence Archon': '#7ee787', 'Deathbone Magus': '#79c0ff', 'Deathbone Archmagus': '#a5d6ff',
    'Firebone Magus': '#ffa657', 'Firebone Archmagus': '#ffb77c',
    'Foul Pusling': '#8b949e', 'Corrupted Pusling': '#6e7681', 'Greater Foul Pusling': '#9ea7b3', 'Greater Corrupted Pusling': '#b1bac4', 'Greater Pusling': '#c9d1d9',
    'Bubonian War Rat': '#d29922', 'Bubonian Warlord': '#e3b341', 'Crazed Bubonian Berzerker': '#ff7b72',
    'Bubonian Mystic': '#79c0ff', 'Bubonian Great Mystic': '#58a6ff', 'Bubonian Death Caster': '#bc8cff',
    'a fly swarm': '#8b949e', 'a scrounging rat': '#6e7681', 'a corpse scavenger': '#6e7681',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (codecay), each with a link to the exact lines.',
  // From codecay/*.lua. Carprin's shield falls when his three guards die (#Fran_Prisoal.lua and the two like it); each death in the chain
  // spawns the next (#Carprin_Deatharn, #Avhi_Escron, #Bishop_Toluwon, the two generals and the High Priest), and the High Priest's death
  // spawns Tarkil Adan, who sets bertox_key (Tarkil_Adan.lua), which the bone throne door checks (player.lua). The Spectre of Corruption
  // starts the Bertoxxulous attempt; kings come on the count of event trash kills, the last four after all eight, then Bertoxxulous
  // (encounters/Bertox.lua).
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the floors); the chapel chain first (Carprin to Tarkil Adan), then down the bone throne door to the Spectre, the kings and Bertoxxulous.',
    checklist: 'Built in the order the scripts need: Carprin and his three guards, Avhi Escron, Bishop Toluwon, Vindor Mawnil and Raex Pwodill, the High Priest and Tarkil Adan (the bertox_key flag), then the Spectre of Corruption, the twelve kings and Bertoxxulous, then the projection to hail.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // The chain is forced: each death spawns the next. Tarkil Adan's flag gates the lower crypt, so the chain comes first.
    {
      id: 'carprin', rank: 1, popKey: 'flag_carprin', mimicRaid: 'carprin',
      pins: [
        { mob: 'carprin_shield', note: 'The first pull calls the three guards; the last guard down brings the real Carprin' },
        { mob: 'breddan', note: 'Kill all three guards (Breddan, Fran, Abroan)' }, { mob: 'fran' }, { mob: 'abroan' },
        { mob: 'carprin', note: 'His death spawns Avhi Escron' },
        { mob: 'avhi', note: 'Four Reanimated Reavers stand with him' },
        { mob: 'bishop', note: 'Spawns when Avhi dies' },
        { mob: 'vindor', note: 'Both generals must fall for the High Priest to become targetable' }, { mob: 'raex' },
        { mob: 'ultor', note: 'His death spawns Tarkil Adan for the group or raid with the credit' },
        { mob: 'tarkil', note: 'Hail for the bertox_key flag (10 minutes, 72 players)' },
      ],
    },
    {
      id: 'bertox', rank: 2, popKey: 'flag_bert', mimicRaid: 'bertox-cod',
      pins: [
        { mob: 'spectre', note: 'His death starts the attempt (5 min 50 s of preparation, 2 h 3 min in all). Needs the bertox_key flag to get down' },
        { mob: 'darwol', note: 'Kings 1 to 4 come on trash kills 44, 48, 52 and 56; 5 to 8 on 84, 88, 92 and 96' }, { mob: 'feig' }, { mob: 'xhut' }, { mob: 'kavilis' },
        { mob: 'raddi' }, { mob: 'wavadozzik' }, { mob: 'zandal' }, { mob: 'akkapan' },
        { mob: 'meedo', note: 'The last four come together once all eight first kings are dead' }, { mob: 'qezzin' }, { mob: 'pzo' }, { mob: 'bhaly' },
        { mob: 'bertox', note: 'Spawns when all twelve kings are dead' },
        { mob: 'proj', note: 'Hail A Planar Projection where Bertoxxulous falls (20 minutes, 72 players)' },
      ],
    },
    // Not in the checklist: the pusling event on the upper floor. Optional, last.
    { id: 'paffa', rank: 3, last: true, pins: [{ mob: 'banord', optional: true, note: 'Optional: crossing the box starts the pusling waves; Overlord Banord Paffa on the third wave' }] },
  ],
};

export const codecay = makeZone(settings, json as unknown as ZoneJson);
