// Plane of Air (poair): the four island rings (Wind, Smoke, Mist, Dust), the Castellan island, the optional named and Xegony's rainbow
// room. The data file (poair.json: walls by floor, the named and scripted mobs with their script notes, the placed trash, the rainbow
// door) is built, not written:
//   node scripts/route-planner/build-zone.js poair
// from scripts/route-planner/data/poair/ (the eqemu_* query results and curation.json). This file is the hand-written part: the build
// groups, the checklist steps, the trash colours.
// No door, zone point or script in the data joins one island to another, so the data file draws no island-to-island link.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './poair.json';

const settings: ZoneSettings = {
  zone: 'poair',
  zoneId: 215,
  name: 'Plane of Air',
  title: 'Plane of Air route planner',
  blurb: 'Plane of Air. Plan the four island rings and their Avatars, the Castellan island and Xegony in the rainbow room, bend the route around walls.',
  popKeys: ['flag_avatars_air', 'flag_xegony'],
  trashColors: {
    'Stormrider Lightningclaw': '#79c0ff', 'Mischievous Stormrider': '#56d364', 'Fearsome Stormrider': '#ff7b72',
    'Confused Air Elemental': '#bc8cff', 'Swirling Elemental Force': '#d29922', 'Elemental Doomseeker': '#f0883e',
    'Wind Phoenix': '#ffa657', 'Phoenix Searedwing': '#ff7b72', 'Phoenix Breezewing': '#e3b341', 'Calebgrothiel': '#f778ba', 'Servitor of Xegony': '#3fb950',
    'Crystalline Windwalker': '#a5d6ff', 'Pristine Recluse': '#8b949e', 'Vorladien Webspinner': '#d2a8ff', 'Lossenmachar': '#ffa198',
    'Temple Guardian': '#6e7681', 'Nilborien Noble': '#bc8cff', 'Nilborien Scholar': '#79c0ff', 'Nilborien Servant': '#a5d6ff', 'Djinn Temple Scholar': '#56d364',
    'Air Phoenix Noble': '#e3b341', 'Prismatic Recluse': '#d2a8ff',
    'Djinni Air Defender': '#79c0ff', 'Servant of Air': '#56d364', 'Knight of Air': '#d29922', 'Air Infused Defender': '#f0883e', 'Air Phoenix Scout': '#ff7b72', 'Deadly Cloudwalker': '#bc8cff',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (poair), each with a link to the exact lines.',
  // From poair/*.lua. Each ring: clear every island spawn point, then the scripted chain, then its boss and the Avatar (encounters/Wind.lua,
  // Smoke.lua, Mist.lua, Dust.lua). The four rings can go in any order. Xegony's script (encounters/Xegony.lua) checks no Avatar kill, so the
  // guide's "avatars first" order is the guide's, not the script's. The rainbow door needs the Wind Etched Key (player.lua:88-115).
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the floors: the islands sit at different heights and nothing in the data joins them); each ring is island clear, event, boss, Avatar, then Xegony last.',
    checklist: 'Built in checklist order: the four air Avatars (Wind, Smoke, Mist, Dust, each island clear, event, boss, Avatar), then the rainbow door, Xegony and Essence of Air. The Castellan island and the optional named come after.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // The rings are interchangeable. Dust goes last because Xegony's door stands on the Dust island, next to Sigismond.
    {
      id: 'wind', rank: 1, popKey: 'flag_avatars_air',
      pins: [
        { mob: 'wind_island', note: 'Clear all 27 island spawn points: the last death starts the event' },
        { mob: 'wind_priest', note: 'Kill the Priest: four traps land in the box; each pulled trap becomes a Sporadic Stormrider' },
        { mob: 'wind_boss', note: 'Five Clawpikes, one real (550,000 HP); the Loathesome Stormclaw comes instead if the marker is down' },
        { mob: 'wind_avatar' },
      ],
    },
    {
      id: 'smoke', rank: 2, popKey: 'flag_avatars_air',
      pins: [
        { mob: 'smoke_island', note: 'Clear all 21 island spawn points: kills 5, 10, 15 and 21 each bring a Champion' },
        { mob: 'smoke_champs', note: 'All four Champions; the last one down brings the Masterpiece' },
        { mob: 'smoke_boss' },
        { mob: 'smoke_avatar' },
      ],
    },
    {
      id: 'mist', rank: 3, popKey: 'flag_avatars_air',
      pins: [
        { mob: 'mist_island', note: 'Clear all 19 island spawn points: the last death brings four Firesurgers' },
        { mob: 'mist_surgers', note: 'Four Firesurgers, then four Windsurgers on the same spots' },
        { mob: 'mist_boss' },
        { mob: 'mist_avatar' },
      ],
    },
    {
      id: 'dust', rank: 4, popKey: 'flag_avatars_air',
      pins: [
        { mob: 'dust_island', note: 'Clear all 35 island spawn points: the last death starts the event and a 1-hour clock' },
        { mob: 'dust_archwalker', note: 'Three Archwalkers, each followed by its three Vorladien Spawns' },
        { mob: 'sigismond', note: 'Attackable only after the third Archwalker\'s Spawns; his death spawns the Avatar of Dust' },
        { mob: 'dust_avatar' },
      ],
    },
    {
      id: 'xegony', rank: 5, popKey: 'flag_xegony', mimicRaid: 'xegony', last: true,
      pins: [
        { mob: 'rainbow_door', note: 'One person clicks with the Wind Etched Key; the raid or group then has 5 minutes to follow' },
        { mob: 'rainbow_arrival' },
        { mob: 'xegony', note: 'Waves at 99, 85, 70, 55, 40 and 25% health' },
        { mob: 'proj', note: 'Hail Essence of Air where Xegony falls: the Amorphous Cloud of Air, up to 72 raiders' },
      ],
    },
    // Not on the checklist: loot only, no flag. After everything the checklist needs.
    {
      id: 'castellan', rank: 10,
      pins: [
        { mob: 'castellans', optional: true, note: 'Fifteen Castellans: kills 5, 10 and 15 each bring a Constable' },
        { mob: 'const_alranderisan', optional: true },
        { mob: 'const_belecohen', optional: true },
        { mob: 'const_ferabalen', optional: true },
        { mob: 'chamberlain', optional: true, note: 'Comes after all three Constables (his Apprentice if the marker is down)' },
      ],
    },
    {
      id: 'named', rank: 11,
      pins: [
        { mob: 'silandria', optional: true }, { mob: 'rinturion', optional: true }, { mob: 'alchtonion', optional: true },
        { mob: 'gakamenial', optional: true }, { mob: 'baltaldor', optional: true },
      ],
    },
  ],
};

export const poair = makeZone(settings, json as unknown as ZoneJson);
