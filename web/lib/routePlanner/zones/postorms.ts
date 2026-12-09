// Plane of Storms (postorms): the way on to Bastion of Thunder. The data file (postorms.json: walls by floor, the named mobs and
// their script notes, the scripted events, the placed trash, the pathers, the shrine and the door back to Tranquility) is built,
// not written:
//   node scripts/route-planner/build-zone.js postorms
// from scripts/route-planner/data/postorms/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './postorms.json';

const settings: ZoneSettings = {
  zone: 'postorms',
  zoneId: 210,
  name: 'Plane of Storms',
  title: 'Plane of Storms route planner',
  blurb: 'Plane of Storms. Plan the three storm giant camps (Neffiken, Jeplak, Gurebk), Askr the Lost, the shrine to Bastion of Thunder, the Relv and Falto event, Drornok and Ston`Ruak, bend the route around walls.',
  popKeys: ['flag_askr', 'storms_zone_bot', 'storms_relv_falto'],
  trashColors: {
    // storm giants by camp: Kelek`Vor blue, Krendic orange, Srerendi green; the Koka`Vor guards and the lost travellers their own
    'an irmin fannsk': '#79c0ff', 'an irmin her megir': '#58a6ff', 'an her megir': '#58a6ff',
    'a jotna fannsk': '#f0883e', 'a jotna her megir': '#ffa657', 'a fannsk': '#ffa657',
    'a hleyta menn': '#56d364', 'a hleytis maor': '#3fb950',
    'a Koka`Vor senvar': '#bc8cff', 'a Koka`Vor krovian': '#a371f7',
    'a Diaku Raider': '#ff7b72',
    'an aimless adventurer': '#d29922', 'an abandoned wanderer': '#d29922', 'a tempest torn traveler': '#e3b341',
    'a storm battered traveler': '#e3b341', 'a forgotten traveler': '#d29922',
    'a typhoon amphan': '#8b949e', 'a tempest toad': '#8b949e', 'a hurricane loktole': '#8b949e', 'a vacillating loktole': '#8b949e',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (postorms), each with a link to the exact lines.',
  // From postorms/*.lua. Askr hands the flag in three steps (head, sealed bag, Meld); the Meld needs medallions from the three camps
  // (Neffiken.lua, Gurebk.lua, Jeplak.lua), each camp boss only attackable once its giants are dead, the false Jeplak before the real one.
  // The shrine (player.lua door 4) wants karana 2. Relv's event, Drornok and Ston`Ruak set no flag.
  buildNotes: {
    greedy: 'Built with nearest-next from the zone-in (straight-line distance, so check the walls); each camp stays one chain (its giants, then its boss; the false Jeplak before the real one), then Askr, the shrine and the optional events.',
    checklist: 'Built in the order the scripts need: the Kelek`Vor and Srerendi camps (giants, then boss) for two different medallions, Askr, the shrine in Mount Grenidor, then Relv and Falto. The Krendic camp, Drornok, Ston`Ruak and Wembly are optional and come after.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    // Rank order is the checklist's: the Meld needs medallions from two different camps (Askr's step), so two camps are required and the third
    // is the spare; Askr after the camps (his three hand-ins can be done in one visit); the shrine after Askr's second flag.
    {
      id: 'camp_kelek', rank: 1, popKey: 'flag_askr',
      pins: [
        { mob: 'guards_kelek', note: 'All the irmin giants must be dead before Neffiken can be attacked' },
        { mob: 'neffiken', note: 'Kelek`Vor medallions; ents every 35 s' },
        { mob: 'dolshak', optional: true, note: 'Comes 15 to 60 minutes after Neffiken dies' },
        { mob: 'laruken', optional: true, note: 'Roaming giant with Kelek`Vor medallions' },
        { mob: 'zertuken', optional: true, note: 'Roaming giant with Kelek`Vor medallions' },
      ],
    },
    {
      id: 'camp_srerendi', rank: 2, popKey: 'flag_askr',
      pins: [
        { mob: 'guards_jep_fake', note: 'All 23 spawn points empty before the false Jeplak can be attacked' },
        { mob: 'jeplak_fake', note: 'His death brings the real Jeplak' },
        { mob: 'castaway', optional: true, note: 'Only explains the false Jeplak' },
        { mob: 'guards_jep_real', note: 'All 11 spawn points empty before the real Jeplak can be attacked' },
        { mob: 'jeplak_real', note: 'Srerendi medallions; adds every 60 s' },
        { mob: 'paruek', optional: true, note: 'Roaming giant with Srerendi medallions' },
        { mob: 'faruek', optional: true, note: 'Roaming giant with Srerendi medallions' },
      ],
    },
    {
      id: 'camp_krendic', rank: 3, popKey: 'flag_askr',
      pins: [
        { mob: 'guards_krendic', optional: true, note: 'The spare camp: the Meld takes medallions from two different camps' },
        { mob: 'gurebk', optional: true, note: 'Krendic medallions; adds every 20 s' },
        { mob: 'pendubk', optional: true, note: 'Roaming giant with Krendic medallions' },
        { mob: 'solnebk', optional: true, note: 'Roaming giant with Krendic medallions' },
      ],
    },
    { id: 'askr', rank: 4, popKey: 'flag_askr', pins: [{ mob: 'askr', note: 'Head, then the sealed bag (karana 1), then "bastion of thunder" and the Meld (karana 2)' }] },
    { id: 'shrine', rank: 5, popKey: 'storms_zone_bot', pins: [{ mob: 'shrine', note: 'Needs karana 2 and Mavuin 3; the click sets karana 3 and the zone flag' }] },
    {
      id: 'relv', rank: 6, popKey: 'storms_relv_falto',
      pins: [
        { mob: 'relv', note: 'Hail, "continue" three times, "courageous"; then each group says "ready"' },
        { mob: 'trial_in', note: 'Up to 24 inside; the event lasts 3 hours' },
        { mob: 'mephits', note: 'Kill all 30; each leaves 3 mepheekas' },
        { mob: 'falto', note: 'Appears when the last blazing or burning mephit is dead' },
        { mob: 'vivacious', label: 'Hail the vivacious ent, say "ready to return"', note: 'Takes the group back to Relv' },
      ],
    },
    // The plane's other events: none sets a flag, so each is optional and comes after.
    { id: 'drornok', rank: 7, pins: [{ mob: 'drornok_cave', optional: true, note: 'Kill all 32 cave spawn points, all four kinds dead at once' }, { mob: 'drornok', optional: true }] },
    {
      id: 'stonruak', rank: 8,
      pins: [
        { mob: 'koka_guards', optional: true, note: '38 guards, none left, then phase 2' },
        { mob: 'ston_p2a', optional: true, note: 'Phase 2: eight Elders and Chieftains at two spots' },
        { mob: 'ston_p2b', optional: true },
        { mob: 'stonruak', optional: true },
      ],
    },
    { id: 'wembly', rank: 9, pins: [{ mob: 'wembly', optional: true, note: 'Alternate access to the Plane of Tactics (needs the server flag)' }] },
  ],
};

export const postorms = makeZone(settings, json as unknown as ZoneJson);
