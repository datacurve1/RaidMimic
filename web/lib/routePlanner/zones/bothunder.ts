// Bastion of Thunder (bothunder): the four wing bosses, the four tower bosses, Evynd Firestorm, Emmerik Skyfury, Agnarr the Storm
// Lord and Karana. The data file (bothunder.json: walls by floor, the named mobs and their script notes, the placed trash, the
// pathers, the doors and teleports) is built, not written:
//   node scripts/route-planner/build-zone.js bothunder
// from scripts/route-planner/data/bothunder/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours. The zone is vertical (a courtyard, four side towers and Torden), so
// the floors are z bands and the towers share them: read a pin's x and y to know which tower it is in.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './bothunder.json';

const settings: ZoneSettings = {
  zone: 'bothunder',
  zoneId: 209,
  name: 'Bastion of Thunder',
  title: 'Bastion of Thunder route planner',
  blurb: 'Bastion of Thunder. Plan the four wing bosses, the four tower bosses, Evynd Firestorm, Emmerik Skyfury, Agnarr the Storm Lord and Karana, bend the route around walls, send some of the raid up a different door.',
  popKeys: ['bot_symbol', 'bot_tower', 'flag_agnarr'],
  trashColors: {
    // earth (jord): gold; air (vind): blue; water (vann): green; fire (brann, braan): orange; the elementals and traps their own greys
    'jord militis': '#d29922', 'jord profet': '#d29922', 'jord tyv': '#d29922', 'jord kriger': '#d29922', 'jord far': '#d29922', 'jord skygge': '#d29922',
    'a jord kjal': '#d29922', 'a lesser jord kjal': '#d29922', 'a debris elemental': '#d29922',
    'vind militis': '#79c0ff', 'vind vill': '#79c0ff', 'vind geistlig': '#79c0ff', 'vind prest': '#79c0ff', 'vind druid': '#79c0ff',
    'a vind briesl': '#79c0ff', 'a lesser vind briesl': '#79c0ff', 'a swirling tornado': '#79c0ff',
    'vann stav': '#56d364', 'vann hellig': '#56d364', 'vann kriger': '#56d364', 'vann prest': '#56d364', 'vann militis': '#56d364',
    'vann geistlig': '#56d364', 'a vann niesa': '#56d364', 'a lesser vann niesa': '#56d364', 'a raging storm': '#56d364',
    'brann kriger': '#f0883e', 'brann laerer': '#f0883e', 'brann prest': '#f0883e', 'brann geistlig': '#f0883e', 'brann militis': '#f0883e',
    'brann stav': '#f0883e', 'a braan frienai': '#f0883e', 'a lesser braan frienai': '#f0883e', 'a lightning elemental': '#f0883e',
    'stormrider': '#bc8cff', 'storm watcher': '#ff7b72', 'storm guardian': '#e3b341', 'firestorm elemental': '#ffa657',
    'AirTrapSpawner': '#8b949e', 'EarthTrapSpawner': '#8b949e', 'FireTrapSpawner': '#8b949e', 'WaterTrapSpawner': '#8b949e',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (bothunder), each with a link to the exact lines.',
  // From bothunder/*.lua. The Symbol of Torden opens the tower portal (player.lua) and is built from the Unadorned Symbols the four tower
  // bosses carry (encounters/ProgressionLoot.lua); the tower doors in the courtyard want the Enchanted Ring of Torden (player.lua).
  // Askr the Lost spawns on Evynd's and on Emmerik's death and moves the raid up; the vortex leads to Agnarr; Karana spawns on Agnarr's death.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the floors); the wing bosses, then the four towers, then the tower portal, Evynd, Emmerik and Agnarr in the order the scripts force.',
    checklist: 'Built in the order the scripts need: the four wing bosses (the Rings of Torden), the four tower bosses (the Unadorned Symbols), the tower portal, Evynd then Askr, Emmerik then Askr and the vortex, then Agnarr and Karana.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // Rank order is the script's own gate: rings (wings) before the courtyard tower doors, the towers' Unadorned Symbols before the
    // tower portal, Evynd before Emmerik (Askr carries the raid up), Agnarr last. The wings and the towers can each go in any order.
    {
      id: 'wings', rank: 1, popKey: 'bot_symbol',
      pins: [
        { mob: 'hreidar', note: 'Wing boss: three Rings of Torden' }, { mob: 'laef', note: 'Wing boss: three Rings of Torden' },
        { mob: 'oreen', note: 'Wing boss: three Rings of Torden' }, { mob: 'gaukr', note: 'Wing boss: three Rings of Torden' },
      ],
    },
    { id: 'tower_auliffe', rank: 2, popKey: 'bot_symbol', pins: [{ mob: 'auliffe', note: 'Courtyard door 61 (Ring of Torden) leads up; he carries an Unadorned Symbol' }] },
    { id: 'tower_brynju', rank: 3, popKey: 'bot_symbol', pins: [{ mob: 'brynju', note: 'Courtyard door 67 (Ring of Torden) leads up; he carries an Unadorned Symbol' }] },
    { id: 'tower_eindride', rank: 4, popKey: 'bot_symbol', pins: [{ mob: 'eindride', note: 'Courtyard door 63 (Ring of Torden) leads up; he carries an Unadorned Symbol' }] },
    {
      id: 'tower_kuanbyr', rank: 5, popKey: 'bot_symbol',
      pins: [
        { mob: 'kuanbyr', note: 'Courtyard door 65 (Ring of Torden) leads up; he carries an Unadorned Symbol' },
        { mob: 'hrani', optional: true, note: 'Shares hate with Kuanbyr' }, { mob: 'iri', optional: true, note: 'Shares hate with Kuanbyr' },
        { mob: 'leistr', optional: true, note: 'Shares hate with Kuanbyr' },
      ],
    },
    {
      id: 'evynd', rank: 6, popKey: 'bot_tower',
      pins: [
        { mob: 'tower_portal', note: 'The holder clicks with the Symbol of Torden on the cursor; the raid then has 300 s to click in, each on their own' },
        { mob: 'evynd' },
        { mob: 'askr_evynd', label: 'Hail Askr the Lost, say "transport"', note: 'Moves the speaker up to Emmerik\'s floor' },
      ],
    },
    {
      id: 'emmerik', rank: 7, popKey: 'bot_tower',
      pins: [
        { mob: 'emmerik' },
        { mob: 'askr_emmerik', label: 'Hail Askr the Lost, say "what storm"', note: 'Opens A Chaotic Vortex' },
        { mob: 'vortex', kind: 'objective', note: 'Click it to reach Agnarr\'s floor' },
      ],
    },
    {
      id: 'agnarr', rank: 8, popKey: 'flag_agnarr',
      pins: [
        { mob: 'agnarr', note: 'Four giants join him at 3 s, 75%, 50% and 25% health' },
        { mob: 'karana', label: 'Hail Karana', note: 'Only the raid, group or player with the kill credit; say "follow the path of the Fallen"; 20 minutes, up to 72' },
      ],
    },
  ],
};

export const bothunder = makeZone(settings, json as unknown as ZoneJson);
