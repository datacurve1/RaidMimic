// Plane of Justice (pojustice): Mavuin's plea, the six trials of the Tribunal and the Seventh Hammer. The data file (pojustice.json: walls
// by floor, the Tribunals and their six trial rooms with script notes, the placed trash, the portals and cell doors, the trial boxes)
// is built, not written:
//   node scripts/route-planner/build-zone.js pojustice
// from scripts/route-planner/data/pojustice/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './pojustice.json';

const settings: ZoneSettings = {
  zone: 'pojustice',
  zoneId: 201,
  name: 'Plane of Justice',
  title: 'Plane of Justice route planner',
  blurb: 'Plane of Justice. Plan Mavuin, the six trials (Lashing, Flame, Hanging, Torture, Stoning, Execution) and the Seventh Hammer, bend the route around walls.',
  popKeys: ['justice_mavuin_info', 'flag_trial_justice', 'justice_tribunal', 'justice_mavuin_hail', 'justice_seventh_hammer'],
  trashColors: {
    'a grallok seeker': '#79c0ff', 'a grallok priest': '#bc8cff', 'a grallok defender': '#d29922', 'a grallok drone': '#56d364',
    'a grallok protector': '#a5d6ff', 'a grallok mystic': '#e3b341', 'a ravaging burrower': '#f0883e', 'an eyeless gnawer': '#ffa657',
    'an enervating beetle': '#ff7b72', 'a dread locust': '#d2a8ff', 'an enforcer': '#3fb950', 'a punisher': '#8b949e',
    'High Guardian of Justice': '#58a6ff', 'a pestilence rat': '#7ee787', 'a festering rat': '#a371f7', 'Gaoler of Justice': '#ffdf5d',
    'a mindless tunneler': '#db6d28', 'a shadow crawler': '#6e7681', 'Sentry of Justice': '#2ea043',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (pojustice), each with a link to the exact lines.',
  // From pojustice/The_Tribunal.lua, #Mavuin.lua, player.lua and encounters/*Trial.lua. Mavuin's information (flag 1) comes before the
  // Tribunal's answer to 'mavuin' (which needs flag 1 and a Mark, and sets 2), and that comes before his second hail (flag 3). The six trials
  // are independent of each other and of the information; each is started by its own Tribunal, which moves your group (or your raid group)
  // into a room of its own. The Hammer's 'knowledge' needs all six Marks (or the seventh flag).
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls and floors). Each trial is its Tribunal, the room you are moved to, the waves, the boss and the Agent who sends you back; the move into the room is a teleport the planner draws as a straight leg.',
    checklist: 'Built in the order the scripts need: Mavuin\'s information, the six trials in a walk around the Tribunals\' ring (any order works; one Mark is enough for the plea, all six for the Hammer), the Tribunal\'s answer about Mavuin, Mavuin again, then the optional Seventh Hammer. The move into each trial room is a teleport drawn as a straight leg.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    { id: 'mavuin_info', rank: 1, popKey: 'justice_mavuin_info', pins: [{ mob: 'mavuin', note: "Say 'information' for flag 1; this is the same cell you come back to for the hail" }] },
    // The six trials in a walk around the ring (Lashing, Flame, Hanging, Torture, Stoning, Execution); the scripts set no order.
    {
      id: 'trial_lashing', rank: 2, popKey: 'flag_trial_justice',
      pins: [
        { mob: 'tribunal_1', note: "Say 'prove', 'prepared', then 'ready to begin the Trial of Lashing'; only your group (or raid group) within 50 units goes" },
        { mob: 't1_arrive' },
        { mob: 't1_waves', note: 'Four waves, 192 s apart; no prisoner may die' },
        { mob: 't1_spirit', note: 'Only the 7,000 HP flickering spirit removes the scourges of honor' },
        { mob: 't1_boss', note: 'Lashman Azakal: his death wins the trial; he drops six Marks of Lashing' },
        { mob: 'agent_1', optional: true, note: "Hail the Agent and say 'return' once the trial is over" },
      ],
    },
    {
      id: 'trial_flame', rank: 3, popKey: 'flag_trial_justice',
      pins: [
        { mob: 'tribunal_6', note: "'ready to begin the Trial of Flame'" },
        { mob: 't6_arrive' },
        { mob: 't6_waves', note: 'Four waves, 130 s apart; 16 kills bring the boss' },
        { mob: 't6_boss', note: 'Punisher of Flame: six Marks of Flame' },
        { mob: 'agent_6', optional: true, note: "Say 'return' to the Agent" },
      ],
    },
    {
      id: 'trial_hanging', rank: 4, popKey: 'flag_trial_justice',
      pins: [
        { mob: 'tribunal_5', note: "'ready to begin the Trial of Hanging'" },
        { mob: 't5_arrive' },
        { mob: 't5_spirits', note: 'Each spirit must die within 51 s of appearing or its prisoner dies and the trial fails' },
        { mob: 't5_waves', note: 'Four waves of two, 118 s apart; 16 kills bring the boss' },
        { mob: 't5_boss', note: 'Gallows Master Teion: six Marks of Suffocation' },
        { mob: 'agent_5', optional: true, note: "Say 'return' to the Agent" },
      ],
    },
    {
      id: 'trial_torture', rank: 5, popKey: 'flag_trial_justice',
      pins: [
        { mob: 'tribunal_4', note: "'ready to begin the Trial of Torture'" },
        { mob: 't4_arrive' },
        { mob: 't4_waves', note: 'Four waves, 172 s apart; 19 kills in all bring the boss' },
        { mob: 't4_wraith', note: 'A wraith of agony follows each of the first three waves; the trial needs them dead' },
        { mob: 't4_boss', note: 'Punisher Veshtaq: six Marks of Torture' },
        { mob: 'agent_4', optional: true, note: "Say 'return' to the Agent" },
      ],
    },
    {
      id: 'trial_stoning', rank: 6, popKey: 'flag_trial_justice',
      pins: [
        { mob: 'tribunal_3', note: "'ready to begin the Trial of Stoning'" },
        { mob: 't3_arrive' },
        { mob: 't3_avengers', note: 'Two pitiless avengers shoot the accused until every wave mob is dead' },
        { mob: 't3_waves', note: 'Four waves, 170 s apart' },
        { mob: 't3_boss', note: 'Yurae Zhaleem, once all 16 wave mobs are dead: six Marks of Stone' },
        { mob: 'agent_3', optional: true, note: "Say 'return' to the Agent" },
      ],
    },
    {
      id: 'trial_execution', rank: 7, popKey: 'flag_trial_justice',
      pins: [
        { mob: 'tribunal_2', note: "'ready to begin the Trial of Execution'" },
        { mob: 't2_arrive' },
        { mob: 't2_waves', note: 'Four waves, 137 s apart; kill all four of a wave before the executioner reaches the prisoner' },
        { mob: 't2_executioner', note: 'Acts 40 s after each wave appears (34 s after each kill)' },
        { mob: 't2_boss', note: 'Prime Executioner Vathoch: six Marks of Execution' },
        { mob: 'agent_2', optional: true, note: "Say 'return' to the Agent" },
      ],
    },
    { id: 'tribunal', rank: 8, popKey: 'justice_tribunal', pins: [{ mob: 'tribunal_mavuin', note: "Needs flag 1 from Mavuin and a Mark in your bags; sets flag 2" }] },
    { id: 'mavuin_hail', rank: 9, popKey: 'justice_mavuin_hail', pins: [{ mob: 'mavuin_hail', note: 'Hail him at flag 2 for flag 3, the Justice flag' }] },
    {
      id: 'hammer', rank: 10, popKey: 'justice_seventh_hammer',
      pins: [
        { mob: 'tribunal_knowledge', note: "With all six Marks in your bags say 'knowledge' for The Mark of Justice" },
        { mob: 'hammer', note: "Hold the Mark and click a ring portal; 'ready to face' puts you on his hate list. Optional: no flag" },
      ],
    },
  ],
};

export const pojustice = makeZone(settings, json as unknown as ZoneJson);
