// Plane of Innovation (poinnovation): the optional factory-door key (Nitram Anizok and Xanamech Nezmirthafen), Giwin Mirakon's test, the
// Manaetic Behemoth, the way into the Plane of Time (Chronographer Muon, the time machine), and the zone's optional named mobs. The data
// file (poinnovation.json: walls by floor, the named mobs and their script notes, the placed trash, the pathers, the doors, the leash and
// wave areas) is built, not written:
//   node scripts/route-planner/build-zone.js poinnovation
// from scripts/route-planner/data/poinnovation/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './poinnovation.json';

const settings: ZoneSettings = {
  zone: 'poinnovation',
  zoneId: 206,
  name: 'Plane of Innovation',
  title: 'Plane of Innovation route planner',
  blurb: 'Plane of Innovation. Plan the factory-door key, Giwin Mirakon and the Manaetic Behemoth, the way into the Plane of Time and the optional named mobs, bend the route around walls.',
  popKeys: ['innovation_door_key', 'innovation_test', 'flag_behemoth', 'time_muon'],
  trashColors: {
    'Scrap Collector': '#8b949e', 'Scrounging Clockwork': '#8b949e', 'Defective Clockwork': '#f0883e', 'Rusted Model': '#d29922',
    'Obsolete Model': '#d29922', 'Obsolete Unit': '#d29922', 'Corroded Model': '#ffa657', 'Archaic Model': '#bc8cff',
    'Erratic Model': '#ff7b72', 'Busted Power Carrier': '#ff7b72', 'Weathered Clockwork': '#79c0ff', 'Degrading Guardian': '#79c0ff',
    'Corrupted System': '#56d364', 'Malfunctioning System': '#56d364', 'Tin Soldier': '#a5d6ff', 'Clockwork Golem': '#3fb950',
    'Etheric Pool': '#bc8cff', 'Metallic Slime': '#3fb950', 'Rust Covered Model': '#d29922', 'Corroded Prototype': '#ffa657',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (poinnovation), each with a link to the exact lines.',
  // From poinnovation/*.lua. Nitram's three-item hand-in starts his walk and wakes Xanamech, whose death lets his raid hail him for the
  // factory-door flag (Nitram_Anizok.lua, player.lua door 7); Giwin Mirakon's "test the machine" comes before the Behemoth, which wakes on
  // the tenth clockwork device kill (encounters/Behemoth.lua); Muon carries the holder of the Quintessence up to the time machine (door 145).
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls and the floors); the door key, Giwin and the Behemoth, the Plane of Time, then the optional named mobs.',
    checklist: 'Built in the order the scripts need: the optional door key (Nitram, then the beast he wakes), Giwin Mirakon before the Behemoth, the Behemoth and Giwin after it, Chronographer Muon and Loreseeker Maelin, then the optional endurance rooms, Prototypes IX, X and XI and the Junk Beast.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // Rank order is the checklist's own: the door key is the only thing that needs a hand-in first; Giwin's step 1 is before the Behemoth.
    {
      id: 'doorkey', rank: 1, popKey: 'innovation_door_key',
      pins: [
        { mob: 'nitram', optional: true, note: 'Hand him a Copper Node, a Bundle of Super Conductive Wires and an Intact Power Cell in one trade' },
        { mob: 'xanamech', optional: true, note: 'Kill it, then hail Nitram while your raid or group holds the kill credit' },
      ],
    },
    { id: 'giwin_test', rank: 2, popKey: 'innovation_test', pins: [{ mob: 'giwin_pre', note: "Hail, 'great warrior', 'task', 'test the machine'" }] },
    {
      id: 'behemoth', rank: 3, popKey: 'flag_behemoth', mimicRaid: 'behemoth',
      pins: [
        { mob: 'behemoth', note: 'Wakes on the 10th clockwork device kill; 3 hours once awake; sent home outside his room' },
        { mob: 'giwin_flag', note: 'Appears where the Behemoth fell, for the killer\'s group or raid: hail him' },
      ],
    },
    {
      id: 'time', rank: 4, popKey: 'time_muon',
      pins: [
        { mob: 'muon', note: "Needs the Quintessence of Elements and Zebuxoruk flag 2: hail, then 'yes'" },
        { mob: 'maelin', note: 'In the time chamber; the door 145 click is what checks your flags' },
      ],
    },
    { id: 'endurance', rank: 5, pins: [{ mob: 'kaeon', optional: true, note: "Hail, 'comply to endurance testing', 'ready': no flag or reward is scripted" }, { mob: 'kelrig_1', optional: true, note: 'Comes after wave 8; say ready for the next run' }] },
    {
      id: 'prototypes', rank: 6,
      pins: [
        { mob: 'proto_x', optional: true, note: 'Teleports its target into Prototype IX\'s room' },
        { mob: 'proto_ix', optional: true, note: 'Teleports its target into Prototype XI\'s room' },
        { mob: 'proto_xi', optional: true, note: 'Teleports its target into Prototype X\'s room' },
      ],
    },
    { id: 'junkbeast', rank: 7, pins: [{ mob: 'junk_beast', optional: true, note: 'Roams; spawn point shown, raid sightings are further east' }] },
  ],
};

export const poinnovation = makeZone(settings, json as unknown as ZoneJson);
