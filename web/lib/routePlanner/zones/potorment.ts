// Torment, the Plane of Pain (potorment): Saryrn's tower (the Citadel) with Salczek, the Acolyte of Affliction, Ta`Grusch and
// Maareq on its way up, the Keeper of Sorrows below, and Saryrn and Sorrowsong at the top. The data file (potorment.json: walls by
// floor, the named mobs and their script notes, the placed trash, the pathers, the doors) is built, not written:
//   node scripts/route-planner/build-zone.js potorment
// from scripts/route-planner/data/potorment/ (the eqemu_* query results and curation.json). This file is the hand-written part:
// the build groups, the checklist steps, the trash colours. The floors are z bands; the Citadel's two lowest levels share the
// plane's band, so read a pin's x and y.
import type { ZoneJson } from '../types';
import { makeZone, type ZoneSettings } from './make';
import json from './potorment.json';

const settings: ZoneSettings = {
  zone: 'potorment',
  zoneId: 207,
  name: 'Torment, the Plane of Pain',
  title: 'Torment route planner',
  blurb: 'Torment, the Plane of Pain. Plan the Citadel climb (Salczek, the Acolyte, Ta`Grusch, Maareq), the Keeper of Sorrows and Tylis, then Saryrn and Sorrowsong at the top, bend the route around walls.',
  popKeys: ['torment_sphere', 'flag_keeper', 'flag_saryrn'],
  trashColors: {
    // Boruk (ogre kin): orange; Kaniz: blue; constructs: grey; ravens: purple; Saryrn's servants and guards: red; horrors: green
    'Boruk minion': '#f0883e', 'Boruk painharvester': '#f0883e', 'Boruk skin harvester': '#f0883e', 'Boruk tormentor': '#f0883e',
    'Boruk torturer': '#f0883e', 'Boruk hunter': '#f0883e', 'Boruk lacerator': '#f0883e', 'Boruk ravager': '#f0883e',
    'Kaniz ravager': '#79c0ff', 'Kaniz hunter': '#79c0ff', 'Kaniz flayer': '#79c0ff', 'a Kaniz minion': '#79c0ff', 'Kaniz tormentor': '#79c0ff',
    'Kaniz hopedefiler': '#79c0ff', 'Kaniz torturer': '#79c0ff', 'Kaniz hide collector': '#79c0ff', 'Kaniz flesh flayer': '#79c0ff',
    'construct of agony': '#8b949e', 'construct harvester': '#8b949e', 'construct of pain': '#8b949e', 'construct breeder': '#8b949e',
    'construct of anguish': '#8b949e', 'construct of suffering': '#8b949e', 'construct of malevolence': '#8b949e', 'pain golem': '#8b949e',
    'sorrow seeker': '#8b949e',
    'a small blood raven': '#bc8cff', 'blood raven hatchling': '#bc8cff', 'blood raven': '#bc8cff', 'glistening blood raven': '#bc8cff', 'rotting small raven': '#bc8cff',
    'acolyte of Pain': '#ff7b72', 'acolyte of pain': '#ff7b72', 'blood soaked guard': '#ff7b72', 'servant of Saryrn': '#ff7b72',
    'flayed horror': '#56d364', 'skinless creature': '#56d364', 'twisted crawler': '#56d364',
    'blurry image': '#e3b341', 'cloudy image': '#e3b341', 'acidic mist': '#e3b341',
  },
  sourceNote: 'Catalog spawn points: eqemu_spawn2 joined to the NPC catalog. Scripted and notes: from SecretsOTheP/quests (potorment), each with a link to the exact lines.',
  // From potorment/*.lua. Tylis Newleaf at the top of the Citadel cannot be targeted until Maareq the Prophet dies (Maareq_the_Prophet.lua:93-96);
  // 'we are ready' sends the speaker to the Keeper (Tylis_Newleaf.lua:69-72); the Keeper's death spawns the rescued Tylis, who flags the Tylis
  // step (#Tylis_Newleaf.lua:19-30); the Planar Projection gives the Saryrn flag only to someone whose Tylis flag is at 2 (A_Planar_Projection.lua:31).
  buildNotes: {
    greedy: 'The Citadel climb first, then the Keeper and Tylis, then Saryrn last, in the order the scripts force; the other named mobs (the Horror, the Vision, the Avatars) are optional stops placed nearest-next.',
    checklist: 'Built in the order the scripts need: Salczek, the Acolyte, Ta`Grusch and Maareq up the Citadel, Tylis (Insanity of Tylis), the Keeper and the rescued Tylis, then Saryrn and the Planar Projection.',
  },
  start: { mob: 'zonein', label: 'Zone-in', kind: 'door' },
  groups: [
    {
      id: 'citadel', rank: 1, popKey: 'torment_sphere', lead: true,
      pins: [
        { mob: 'salczek', note: 'Second level of the Citadel; the way in is the locked door pair at the foot of the tower (key item: A Screaming Sphere)' },
        { mob: 'acolyte', note: 'Seedlings every 50 s' },
        { mob: 'tagrusch' },
        { mob: 'maareq', note: 'Minions power him up at 10, 20 and 40; his death frees Tylis' },
        { mob: 'tylis_entrance', label: 'Tylis Newleaf: say "will assist you", then "we are ready"', note: 'Needs the Tylis flag and a Screaming Sphere in the raid (or the Keeper already dead); sends the speaker to the Keeper' },
      ],
    },
    {
      id: 'keeper', rank: 2, popKey: 'flag_keeper',
      pins: [
        { mob: 'keeper' },
        { mob: 'tylis_rescued', label: 'Hail Tylis Newleaf (all), then one says "ready to return"', note: 'Stays 30 minutes; hail only, then the return' },
      ],
    },
    {
      id: 'saryrn', rank: 3, popKey: 'flag_saryrn', last: true,
      pins: [
        { mob: 'saryrn', note: 'Kill Sorrowsong too (targetable at 25%); she resets if her height drops under 575' },
        { mob: 'projection', label: 'Hail the Planar Projection', note: 'Only the raid or group that killed her; 30 minutes, up to 72' },
      ],
    },
  ],
};

export const potorment = makeZone(settings, json as unknown as ZoneJson);
