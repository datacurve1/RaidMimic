// Halls of Honor (hohonora): the three Trials of Honor that open the portals to the Temple of Marr. The data file (hohonora.json:
// walls by floor, the trial givers and their script notes, the placed trash, the portal doors, the Custodian leash boxes) is built, not written:
//   node scripts/route-planner/build-zone.js hohonora
// from scripts/route-planner/data/hohonora/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './hohonora.json';

const settings: ZoneSettings = {
  zone: 'hohonora',
  zoneId: 211,
  name: 'Halls of Honor',
  title: 'Halls of Honor route planner',
  blurb: 'Halls of Honor. Plan the three Trials of Honor (Rydda`Dar, the villagers, the crazed Norrathians) and the credit hails that open the Temple of Marr, bend the route around walls.',
  popKeys: ['hoh_trial_dragon', 'hoh_trial_villagers', 'hoh_trial_villager'],
  trashColors: {
    'Guardian of Marr': '#79c0ff', 'Animated Guardian': '#bc8cff', 'Protector of Marr': '#d29922', 'Valorian Guardian': '#56d364',
    'Valorian Sentry': '#3fb950', 'Valiant Spirit': '#a5d6ff', 'Valorian Guard': '#e3b341', 'Undead Inhabitant': '#8b949e',
    'Rabid Wrulon': '#f0883e', 'Recuso Degenerate': '#ff7b72', 'Wrulon Guard': '#ffa657',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (hohonora), each with a link to the exact lines.',
  // From hohonora/encounters/*.lua. The three trials share one shape (say "ready", a Custodian of Marr in the giver's place, the trial on its death,
  // a second copy of the giver whose hail is the credit) and no script orders them: each credit is its own digit of hohtrials.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls and floors); each trial is its giver, the Custodian, the fight, then the credit hail where the giver stands again.',
    checklist: 'Built in the order of the checklist: the three trials in any order (the scripts set no order; each is one digit of the credit), each ended by the hail that wins you its credit. The portals to the Temple of Marr need all three.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // Any order; this walks from the zone-in to the nearest giver (Alekson Garn), then across the zone to Trydan Faye and on to Rhaliq Trell.
    {
      id: 'trial3', rank: 1, popKey: 'hoh_trial_villager',
      pins: [
        { mob: 'alekson_start', note: "Say 'ready'; the Custodian of Marr takes his place" },
        { mob: 'custodian_3' },
        { mob: 'crazed_room1', note: 'Room 1 first; each room clears into its boss. Every mob has a 50 s clock that pauses in combat' },
        { mob: 'crazed_boss1' },
        { mob: 'crazed_room2' }, { mob: 'crazed_boss2' }, { mob: 'crazed_room3' },
        { mob: 'crazed_boss3', note: 'The third boss death wins the trial' },
        { mob: 'alekson_credit', note: 'Hail him in the winning raid or group, within 10 minutes' },
      ],
    },
    {
      id: 'trial1', rank: 2, popKey: 'hoh_trial_dragon',
      pins: [
        { mob: 'trydan_start', note: "Say 'ready'; the Custodian of Marr takes his place" },
        { mob: 'custodian_1' },
        { mob: 'rydda', note: 'Gone after 56 s unless engaged' },
        { mob: 'trydan_credit', note: 'Hail him in the winning raid or group, within 10 minutes' },
      ],
    },
    {
      id: 'trial2', rank: 3, popKey: 'hoh_trial_villagers',
      pins: [
        { mob: 'rhaliq_start', note: "Say 'ready'; the Custodian of Marr takes his place" },
        { mob: 'custodian_2' },
        { mob: 'villager_attackers', note: 'Twelve attackers, each with a 72 s clock that pauses in combat; kill all twelve' },
        { mob: 'rhaliq_credit', note: 'Hail him in the winning raid or group, within 10 minutes' },
      ],
    },
  ],
};

export const hohonora = makeZone(settings, json as unknown as ZoneJson);
