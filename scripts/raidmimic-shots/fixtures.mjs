// Fixture data for the raidmimic landing captures (web/public/raidmimic/shots/*.webp).
//
// The captures are the REAL Mimic overlay pages (apps/mimic/*.html) rendered in Chromium against a stand-in agent
// that answers their /api/* routes with the data below. Nothing here comes from a live raid: every PLAYER name
// is invented (PLAYERS, below). Mob, item, zone and spell names are game data and are real on purpose.
//
// ⚠ This repo is public. A name added here must be invented, never a member's character. test/raidmimic-landing.test.js
// asserts every player name below is in PLAYERS and that PLAYERS holds no duplicates.
//
// Regenerate: node scripts/raidmimic-shots/shoot.mjs <out-dir>   (needs Playwright + Chromium; see shoot.mjs)

// Fixed "now": a Wednesday raid night, 20:14:30 Eastern. The pages' Date.now() is pinned to it so a clock reads
// the same in every capture.
export const T = Date.UTC(2026, 9, 22, 0, 14, 30);

// Invented. None of these is anybody.
export const PLAYERS = [
  'Aldenmar', 'Brackwyn', 'Corvale', 'Rethlan', 'Nyssara', 'Zarrin', 'Tavrin', 'Odelle', 'Halric', 'Fenwick',
  'Quorrin', 'Mirela', 'Joska', 'Ilvesta', 'Varn', 'Kaelith', 'Dunmar', 'Elowen', 'Garrick', 'Lorwyn', 'Osric',
  'Perrin', 'Sylvar', 'Torvald', 'Vessa', 'Seraphel', 'Bramwell', 'Cassivane', 'Ulric',
  'Brenwyn', 'Caldris', 'Dovrik', 'Eskara', 'Gwendar', 'Hestrin', 'Iskavel', 'Jorvane', 'Maldric', 'Norwyth', 'Orvane', 'Pellath',
  'Quenara', 'Ravelle', 'Sorwyn', 'Tamsel', 'Urelle', 'Vorthan', 'Wyndra', 'Xandril', 'Yevaine', 'Zephrin',
];
// Invented pet name (a warder / a charmed beast); owners are in PLAYERS.
export const PETS = ['Grimble', 'Snarlpaw'];

// ─── Command Center (apps/mimic/command.html, /api/command-center) ─────────────────────────────────────
// A Plane of Air flag night: the player is the main tank, 49 of the raid's 50 have hailed the Planar Projection.
export function commandCenter() {
  const cureRows = [
    ['Brackwyn', ['curse']], ['Aldenmar', ['curse', 'disease']], ['Joska', ['curse', 'disease']], ['Zarrin', ['curse', 'disease']],
    ['Tavrin', ['curse', 'disease']], ['Halric', ['disease']], ['Ilvesta', ['curse', 'disease']], ['Fenwick', ['curse']],
    ['Varn', ['disease']], ['Kaelith', ['curse']], ['Dunmar', ['curse', 'disease']], ['Garrick', ['disease']],
  ];
  const CURE = { curse: { cure: 'curse', counters: 9 }, disease: { cure: 'disease', counters: 36 } };
  const hailed = PLAYERS.filter((n) => n !== 'Zarrin').slice(0, 49).map((name) => ({ name, how: 'seen' }));
  const mana = (name, cls, pct) => ({ name, class: cls, pct });
  return {
    character: 'Aldenmar',
    mt: { name: 'Aldenmar', is_self: true, hp_pct: 63, hp_cur: 3274, hp_max: 5210 },
    target: { name: 'A Planar Projection', hp_pct: 100 },
    rampage: { target: 'Brackwyn', hp_pct: 88 },
    hail: [{
      id: 'w1', npc_name: 'A Planar Projection', ms_left: (17 * 60 + 32) * 1000, ends_at_ms: T + (17 * 60 + 32) * 1000,
      flag_cap: 72, flags_granted: 49, flags_left: 23, seen_by: 36,
      rule: { size: 50, flagged: 49, pct_flagged: 98, not_flagged: 1, pct_not: 2 },
      still: [{ name: 'Zarrin' }],
      hailed,
      already_flagged: [],
    }],
    zone_flags: { zone: 'Plane of Air', size: 44, flagged: 43, unknown: 1, missing: [], door: { pct: 97, verdict: 'pass', need: 0 } },
    da_broadcasts: [{ name: 'Aldenmar', kind: 'Defensive', state: 'cooldown', cooldown_secs: 4 * 60 + 23 }],
    di: { up_count: 3, clerics: [{ name: 'Corvale', up: true }, { name: 'Mirela', up: true }, { name: 'Quorrin', up: true }] },
    healer_mana: [
      mana('Lorwyn', 'Shaman', 18), mana('Odelle', 'Druid', 27), mana('Perrin', 'Cleric', 35), mana('Nyssara', 'Shaman', 44),
      mana('Elowen', 'Druid', 52), mana('Quorrin', 'Cleric', 61), mana('Torvald', 'Shaman', 70), mana('Mirela', 'Cleric', 78),
      mana('Garrick', 'Shaman', 85), mana('Corvale', 'Cleric', 92),
    ],
    auctions: [
      { item: 'Xephyrus, Wand of the Flowing Wind', ms_left: 51000 },
      { item: 'Globe of Pure Air', ms_left: 51000 },
    ],
    cures: cureRows.map(([name, kinds]) => ({ id: name.toLowerCase(), name, curses: kinds.map((k) => CURE[k]) })),
    needs_rez: [{ name: 'Joska', state: 'waiting', dead_ms: 95000 }, { name: 'Ilvesta', state: 'waiting', dead_ms: 41000 }],
    death_recaps: [
      { name: 'Joska', ts: T - 95000, lastChOffMs: 2300, dmg6: 9100 },
      { name: 'Ilvesta', ts: T - 41000, lastChOffMs: null, dmg6: 6400 },
      { name: 'Fenwick', ts: T - 12000, lastChOffMs: null, dmg6: 5200 },
    ],
  };
}

// ─── Rolls (the Rolls card of the same overlay) ───────────────────────────────────────────────────────────
export function rollsState() {
  const first = [
    ['Kaelith', 692], ['Dunmar', 571], ['Elowen', 523], ['Garrick', 478], ['Lorwyn', 462], ['Osric', 443], ['Perrin', 217],
    ['Sylvar', 197], ['Torvald', 136], ['Vessa', 129], ['Seraphel', 125], ['Bramwell', 116], ['Cassivane', 95], ['Aldenmar', 24], ['Brackwyn', 16],
  ];
  const set = (to, item, players, winner, value, started, rolls) => ({
    from: 0, to, item, started_at_ms: T - started * 1000, open: true, players,
    winners: [{ name: winner, value }], rolls: rolls || [],
  });
  return {
    character: 'Vessa',
    rolls: [
      set(711, 'Ethereal Parchment', 15, 'Kaelith', 692, 240, first.map(([name, value]) => ({ name, value }))),
      set(811, 'Spectral Parchment', 23, 'Elowen', 735, 200),
      set(511, 'Fetid Flesh Wristband', 8, 'Kaelith', 488, 160),
      set(622, 'Ring of the Pox-bearer', 2, 'Seraphel', 311, 120),
      set(522, 'Fetid Flesh Wristband', 1, 'Seraphel', 432, 80),
      set(611, 'Ring of the Pox-bearer', 9, 'Dunmar', 530, 40),
    ],
  };
}

// ─── Target Info (apps/mimic/mobinfo.html, /api/state mobInfo) ─────────────────────────────────────────────
const buff = (name, rem, total, extra) => ({ name, good: 0, remaining_secs: rem, total_secs: total, ...extra });
export function targetStats() {
  return {
    activeCharacter: 'Vessa',
    mobInfo: {
      target_name: 'Blazzax the Omnifiend',
      target_id: 4127,
      target_hp_pct: 49,
      mob: {
        id: 217003, name: 'Blazzax the Omnifiend', class: 'Warrior', level: 78, hp: 850000, mindmg: 542, maxdmg: 3540, ac: 230,
        zone: 'Plane of Fire', runspeed: 1.25, aggroradius: 150, assistradius: 35, slow_mitigation: 90,
        resists: { mr: 170, fr: 1000, cr: 165, pr: 90, dr: 90 }, see_invis: true,
        specials: ['Summon', 'Enrage', 'Immune Non-Magical', 'Unmezzable', 'Uncharmable', 'Unstunnable', 'Unsnareable', 'Unfearable',
          'Immune Fleeing', 'Magical', 'Does Not Equip'],
        // Social ×91: twelve named kinds plus the rest (the chip counts both).
        faction_assisted_by: ['a fire elemental', 'a flame mephit', 'a magma beast', 'an efreeti', 'a scorched guardian', 'a burning shade',
          'a cinder wraith', 'an ember hound', 'a lava drake', 'a blazing sentinel', 'an ash revenant', 'a molten giant'].map((name) => ({ name })),
        faction_assisted_by_more: 79,
      },
      target_move: { label: 'moving', state: 'moving' },
      // Your position and the mob's: 44 apart, well inside its aggro radius.
      target_pos: { self: { x: 120, y: -310, z: 5 }, target: { x: 120, y: -266, z: 5 } },
      target_slow: { name: 'Slowed', ambiguous: true, display_name: 'SLOWED?', remaining_secs: 5 * 60 + 1, family: ['Turgur\'s Insects', 'Sha\'s Advantage'] },
      target_casting: [
        { caster: 'Aldenmar', spell: 'Zevfeer\'s Bite', remaining_secs: 0, cast_secs: 3 },
        { caster: 'Brackwyn', spell: 'Frost Spear', remaining_secs: 0.4, cast_secs: 2.5 },
      ],
      target_buffs: [
        buff('Saryn\'s Kiss', undefined, 540, { owner: 'Odelle', fell_off: true }),
        buff('Turgur\'s Insects', 301, 390, { owner: 'Nyssara' }),
        buff('Cripple', 376, 450, { owner: 'Tavrin' }),
        buff('Shroud of Pain', 587, 600, { owner: 'Corvale' }),
        buff('Tashan', 738, 840, { owner: 'Brackwyn' }),
        buff('Malosini', 1187, 1230, { owner: 'Rethlan' }),
        buff('Ignite Blood', 98, 126, { owner: 'Zarrin' }),
      ],
      target_hits: { seen: 192, slash: 0, pierce: 0, blunt: 192, verbs: { crush: 130, bash: 62 } },
    },
  };
}

export function targetQuest() {
  return {
    activeCharacter: 'Vessa',
    mobInfo: {
      target_name: 'Thelin Poxbourne',
      target_hp_pct: 45,
      target_npc_ht: { ready: true },
      mob: {
        id: 209234, name: 'Thelin Poxbourne', level: 60, hp: 15000, mindmg: 67, maxdmg: 329, mana: 2000,
        class_ambiguous: true, class_variants: [{ class: 'Shadow Knight', gender: 'male' }, { class: 'Warrior', gender: 'male' }],
        specials: [],
      },
    },
  };
}

// What /api/npc-interact answers for the quest tab: what to say, what to hand in, who to see next.
export function npcInteract() {
  return {
    npc: {
      say: [
        { say: 'hail', keywords: ['hail'], replies: [{ text: 'Greetings. Do you come seeking the way through the nightmare?', kind: 'say' }] },
        { say: 'ready', keywords: ['ready'], replies: [{ text: 'Then bring me what is broken, and I will mend it.', kind: 'say' }] },
        {
          say: 'hail', keywords: ['hail'], gated: true, flag: true,
          replies: [
            { text: 'I do not recognize your face. Are you a vision sent by Terris?! Begone from my thoughts and begone from my dreams!', kind: 'say' },
            { text: 'Thelin Poxbourne tells you, \'Please destroy her for all that have had to endure her hideous visions.\' Thelin closes his eyes and is swept away from his nightmare. The land of pure thought begins to vanish from around you...', kind: 'say' },
          ],
        },
      ],
      turnins: [{
        inputs: [{ name: 'Dagger Blade Shard', qty: 1 }], outputs: [{ name: 'Thelin\'s Dagger' }], warn: { spawn_other: true },
        says: [{ text: 'The shard hums, and something answers from the dark.' }],
      }],
      next: [{ name: 'Thelin Poxbourne', zone_long: 'Plane of Nightmares', y: 1104, x: -1519 }],
    },
  };
}

// ─── DPS meters (threatmeter.html bars, overlay.html table; /api/state currentEncounterThreat) ─────────────
const row = (swing, proc, spell, total, extra) => ({ swing, proc, spell, heal: 0, total, dmg: total, took: 0, ...extra });
export function threat() {
  return {
    activeCharacter: 'Rethlan',
    currentEncounterThreat: {
      bossName: 'a bloodthirsty raven', targetName: 'a bloodthirsty raven', startedAt: new Date(T - 20000).toISOString(),
      uploader: 'Rethlan',
      perPlayer: {
        Aldenmar: row(1100, 100, 0, 1200),
        Brackwyn: row(900, 120, 80, 1100),
        Corvale: row(500, 120, 430, 1050, { pet_threat_total: 2000 }),
        Zarrin: row(780, 120, 100, 1000, { pet_threat_total: 1000 }),
        Rethlan: row(450, 80, 70, 600),
        Fenwick: row(12, 0, 0, 12),
        Odelle: row(0, 0, 0, 0),
        Tavrin: row(0, 0, 0, 0),
      },
    },
  };
}
export function dps() {
  const lone = (dmg, extra) => ({ dmg, took: 0, swing: dmg, proc: 0, spell: 0, heal: 0, total: dmg, ...extra });
  const s = (a, b) => [T - a, T - b];
  return {
    activeCharacter: 'Rethlan',
    currentEncounterThreat: {
      bossName: 'a bloodthirsty raven', targetName: 'a bloodthirsty raven', startedAt: new Date(T - 19000).toISOString(), uploader: 'Rethlan',
      perPlayer: {
        Corvale: lone(1300), Grimble: lone(1410, { pet_owner: 'Corvale', pet_summoned: true }),
        Zarrin: lone(1290), Snarlpaw: lone(1000, { pet_owner: 'Zarrin', pet_summoned: true }),
        Aldenmar: lone(1430), Brackwyn: lone(1050), Rethlan: lone(555), Fenwick: lone(12),
      },
      spans: {
        Corvale: s(19000, 8000), Zarrin: s(18000, 8000), Aldenmar: s(1000, 0), Brackwyn: s(13000, 8000),
        Rethlan: s(5000, 3000), Fenwick: s(19000, 8000),
      },
    },
  };
}

// ─── The death timeline strip (apps/mimic/triggers.html) ──────────────────────────────────────────────────
// Boss names are game data. `now` is when the page is loaded, because the strip counts from the real clock.
export function timeline(now) {
  const s = (x) => now - x * 1000;
  return {
    activeTimers: [
      { id: 'd1', target: 'Tagrin', effect: 'Slow', duration_sec: 90, remaining_ms: 61000, group: 'debuff' },
      { id: 'd2', target: 'Tagrin', effect: 'Malo', duration_sec: 90, remaining_ms: 38000, group: 'debuff' },
      { id: 'd3', target: 'Decorin Berik', effect: 'Next Rampage', duration_sec: 30, remaining_ms: 12000, group: 'trigger' },
    ],
    recentTriggerFires: [], blindEvents: [],
    recentDeaths: [
      { name: 'Glykus', zone: 'Plane of Tactics', atMs: s(17 * 60 + 30), boss: true },
      { name: 'Tagrin', zone: 'Plane of Tactics', atMs: s(9 * 60 + 8), boss: true },
      { name: 'Decorin Berik', zone: 'Plane of Tactics', atMs: s(2 * 60 + 48), boss: true },
    ],
  };
}

// ═══ The second set of captures (the raid on Bertoxxulous, Plane of Disease) ═══════════════════════════════════════════
// Same rules as above: every player name is in PLAYERS; the mob, zone, spell and song names are game data. Bertoxxulous'
// level, hit points, armour class, resists and damage range are his catalog row (eqemu_npc_types 223005); which special
// abilities he carries, how long each debuff has left, and every number below about "tonight" are invented for the capture.

// ─── Target Info with the observed debuffs (apps/mimic/mobinfo.html), the Map's target ───────────────────────────────
export function targetDebuffs() {
  return {
    activeCharacter: 'Aldenmar',
    mobInfo: {
      target_name: 'Bertoxxulous',
      target_hp_pct: 62,
      mob: {
        id: 223005, name: 'Bertoxxulous', class: 'Warrior', level: 75, hp: 1700000, mindmg: 935, maxdmg: 1600, ac: 200,
        zone: 'Plane of Disease', aggroradius: 100, assistradius: 40,
        resists: { mr: 450, fr: 375, cr: 375, pr: 360, dr: 360 },
        specials: ['Summon', 'Enrage', 'Rampage', 'Unslowable', 'Unmezzable', 'Uncharmable', 'Immune Pacify'],
      },
      target_pos: { self: { x: -40, y: 210, z: -8 }, target: { x: -40, y: 276, z: -8 } },
      target_casting: [
        { caster: 'Corvale', spell: 'Frost Spear', remaining_secs: 0.9, cast_secs: 2.5 },
        { caster: 'Rethlan', spell: 'Zevfeer\'s Bite', remaining_secs: 2.2, cast_secs: 3 },
      ],
      target_buffs: [
        buff('Saryn\'s Kiss', undefined, 540, { owner: 'Halric', fell_off: true }),
        buff('Shroud of Pain', 311, 600, { owner: 'Aldenmar' }),
        buff('Harmony of Sound', 6, 12, { owner: 'Nyssara' }),
        buff('Cripple', 31, 90, { owner: 'Tavrin' }),
        buff('Ignite Blood', 107, 126, { owner: 'Odelle' }),
        buff('Tashania', 421, 840, { owner: 'Rethlan' }),
        buff('Malosini', 1109, 1230, { owner: 'Tavrin' }),
      ],
      target_hits: { seen: 212, slash: 0, pierce: 0, blunt: 212, verbs: { crush: 140, bash: 72 } },
    },
  };
}

// ─── The HUD, Box view and ring (apps/mimic/me.html, /api/me) ────────────────────────────────────────────────────────
// A monk (no mana row, endurance instead) mid-fight against Blazzax the Omnifiend: the target line and its procs/stuns/
// damage-shield chips, the damage block and the group. The ring reads the same payload plus cooldowns, tick, swing,
// clickies, resists and the hit feed (meRing). Group members are in PLAYERS; Blazzax, the clickies and the items are game data.
export function me() {
  return {
    character: 'Halric', class: 'Monk', level: 65, no_mana: true,
    hp: { cur: 7023, max: 7077 }, mana: { cur: 0, max: 0 }, end: { pct: 96 },
    xp: { pct: 27, per_hr: 25.5 }, aa: { pct: 55, per_hr: 14.3, banked: 1 },
    weight: { cur: 25, max: 305 },
    target: { name: 'Blazzax the Omnifiend', id: 438, hp_pct: 57, my_procs: 8, my_stuns: 0 },
    combat: { ds: { per_hit: 38, measured: false, kind: '' } },
    dps: { fight: { dps: 92, secs: 147 }, night: { avg_dps: 34, dmg: 158500, fights: 29 } },
    group: [
      { name: 'Aldenmar', hp_pct: 100 }, { name: 'Brackwyn', hp_pct: 96 }, { name: 'Corvale', hp_pct: 100 },
      { name: 'Rethlan', hp_pct: 88 }, { name: 'Nyssara', hp_pct: 100 },
    ],
  };
}

// The same monk, drawn as the HUD ring. Feed rows are hits (age_ms ago); the tally is the fight's running total.
export function meRing() {
  const hit = (dir, amount, age, extra) => ({ dir, kind: 'melee', amount, age_ms: age, other: 'Blazzax the Omnifiend', ...extra });
  return {
    ...me(),
    hp: { cur: 7005, max: 7077 },
    target: {
      name: 'Blazzax the Omnifiend', id: 438, hp_pct: 59, my_procs: 8, my_stuns: 0, level: 78, class: 'Warrior',
      resists: { mr: 170, fr: 1000, cr: 165, pr: 90, dr: 90 }, enrage: false,
    },
    resists: { mr: 203, fr: 432, cr: 260, pr: 218, dr: 238 },
    tick: { ms_left: 5000 },
    swing: { period_ms: 1600, ms_left: 800 },
    cooldowns: [
      { key: 'kick', label: 'Kick', ms_left: 1300, total_ms: 8000, seen: true },
      { key: 'mend', label: 'Mend', ms_left: 0, total_ms: 360000, seen: true },
      { key: 'fd', label: 'Feign Death', ms_left: 0, total_ms: 10000, seen: true },
      { key: 'pure', label: 'Purify Body', ms_left: 0, total_ms: 600000, seen: true },
      { key: 'disc', label: 'Discipline', ms_left: 0, total_ms: 900000, seen: true },
    ],
    clickies_all: [
      { name: "Larrikan's Mask", left: 8 }, { name: 'Strings', left: 7 }, { name: 'Bathezid', left: 4 },
      { name: 'Wooly Net', left: 7 }, { name: 'Totem of Rolfron Zek', left: 4 }, { name: 'Cloudy Potion', left: 1 },
    ],
    combat: {
      ds: { per_hit: 38, measured: false, kind: '' },
      out: { dps: 92 }, in: { dps: 31 },
      feed: [
        hit('out', 412, 5200), hit('out', 388, 5200), hit('out', 451, 3400), hit('out', 120, 3400, { proc: true }),
        hit('out', 397, 1700), hit('out', 366, 1700), hit('out', 440, 400), hit('out', 402, 400),
        hit('in', 620, 4100), hit('in', 548, 1200),
      ],
      tallies: [{ key: 'blazzax', name: 'Blazzax the Omnifiend', first: -60000, dead_at: null, out: 12940, in: 3860, ds: 0 }],
    },
  };
}

// The ring for a level 65 bard kiting two Halls of Honor guards (game data): the bard column (dirges / FM counts), a per-mob
// total each and the dirge's small per-tick hits. The player's name is invented; nobody else is named.
export function meRingBard() {
  const m = (name) => 'a Valorian ' + name;
  const dirge = (amount, age, mob) => ({ dir: 'out', kind: 'spell', amount, age_ms: age, other: m(mob), name: 'Dirge' });
  return {
    character: 'Sorwyn', class: 'Bard', level: 65,
    hp: { cur: 5210, max: 5210 }, mana: { cur: 3400, max: 3900 }, end: { pct: 100 },
    bard: { dirges: 3, fm: 2 },
    target: {
      name: 'A Valorian Guard', id: 3112, hp_pct: 100, level: 62, class: 'Warrior',
      resists: { mr: 65, fr: 65, cr: 65, pr: 50, dr: 50 }, enrage: false,
    },
    resists: { mr: 123, fr: 142, cr: 133, pr: 108, dr: 108 },
    tick: { ms_left: 3000 },
    casting: { spell: "Selo's Accelerando", remaining_ms: 2200, pct: 40 },
    cooldowns: [{ key: 'disc', label: 'Discipline', ms_left: null, seen: false }],
    clickies_all: [
      { name: 'Bladestopper', left: 9 }, { name: "Larrikan's Mask", left: 10 }, { name: 'Wooly Net', left: 7 },
      { name: 'Golem Wand', left: 10 }, { name: 'Unlife', left: 8 },
    ],
    combat: {
      ds: null, out: { dps: 50 }, in: { dps: 0 },
      feed: [
        dirge(44, 5400, 'Guardian'), dirge(87, 4800, 'Guard'), dirge(52, 4200, 'Guardian'), dirge(104, 3600, 'Guard'),
        dirge(61, 3000, 'Guardian'), dirge(93, 2400, 'Guard'), dirge(58, 1800, 'Guardian'), dirge(71, 1200, 'Guard'),
        dirge(66, 600, 'Guardian'), dirge(48, 100, 'Guard'),
      ],
      tallies: [
        { key: 'guardian', name: m('Guardian'), first: -40000, dead_at: null, out: 4013, in: 0, ds: 0 },
        { key: 'guard', name: m('Guard'), first: -40000, dead_at: null, out: 1445, in: 0, ds: 0 },
      ],
    },
  };
}

// ─── CH Chain (apps/mimic/chchain.html, /api/state chChain): five clerics on a three-second beat ─────────────────────
// Frozen at T. Slot 001 called its Complete Heal 3.4 s ago, so 002 is due (0.4 s overdue: the GAP banner) while 001, 004
// and 003 are still casting their ten-second heals from the earlier beats.
export function chChain() {
  const ago = (s) => T - Math.round(s * 1000);
  return {
    chChain: {
      target: 'Brackwyn', beat_ms: 3000, declared_beat_ms: 3000, ch_cast_ms: 10000, updated_at: T - 300, go_tts: false,
      slots: {
        1: { name: 'Corvale', mana: 87, lastAtMs: ago(3.4) },
        2: { name: 'Odelle', mana: 64, lastAtMs: ago(12.4) },
        3: { name: 'Mirela', mana: 41, lastAtMs: ago(9.4) },
        4: { name: 'Quorrin', mana: 23, lastAtMs: ago(6.4) },
        5: { name: 'Perrin', mana: 55, lastAtMs: ago(21) },
      },
      last_go: { num: 2, atMs: ago(0.3) },
      last_ch: { num: 1, atMs: ago(3.4) }, next_num: 2, next_expected_at: ago(0.4),
    },
    watchedLogs: [{ lastSeen: T - 400 }],
    currentEncounterThreat: { perPlayer: { Aldenmar: { dmg: 1 } }, startedAt: new Date(T - 60000).toISOString() },
    offHealCandidates: [{ name: 'Elowen', mob: 'Servant of Air', hp_pct: 86 }],
    diStatus: { clerics: [{ name: 'Corvale', up: true, mem: true }, { name: 'Mirela', up: true, mem: true }, { name: 'Quorrin', up: true, mem: true }] },
    diCallout: null, raidPipe: null,
  };
}

// ─── Live DPS (threatmeter.html bars) and the DPS table (overlay.html): a full raid, a minute into the fight ─────────
const row2 = (swing, proc, spell, heal, extra) => ({ swing, proc, spell, heal, total: swing + proc + spell + heal, dmg: swing + proc + spell, took: 0, ...extra });
export function threatRaid() {
  return {
    activeCharacter: 'Rethlan',
    currentEncounterThreat: {
      bossName: 'Bertoxxulous', targetName: 'Bertoxxulous', startedAt: new Date(T - 64000).toISOString(), uploader: 'Rethlan',
      perPlayer: {
        Aldenmar: row2(31800, 2900, 0, 0),
        Brackwyn: row2(24100, 3300, 800, 0, { took: 52000 }),
        Corvale: row2(9400, 600, 21800, 0, { pet_threat_total: 11000 }),
        Zarrin: row2(17900, 1200, 5600, 0, { pet_threat_total: 8000 }),
        Rethlan: row2(1900, 300, 22700, 0),
        Nyssara: row2(2200, 100, 15400, 0),
        Odelle: row2(600, 0, 12100, 6000),
        Halric: row2(11200, 1500, 0, 0),
        Tavrin: row2(0, 0, 8300, 3000),
        Fenwick: row2(5300, 800, 600, 0),
      },
    },
  };
}
export function dpsRaid() {
  const lone = (dmg, extra) => ({ dmg, took: 0, swing: dmg, proc: 0, spell: 0, heal: 0, total: dmg, ...extra });
  const s = (a, b) => [T - a * 1000, T - b * 1000];
  return {
    activeCharacter: 'Rethlan',
    currentEncounterThreat: {
      bossName: 'Bertoxxulous', targetName: 'Bertoxxulous', startedAt: new Date(T - 64000).toISOString(), uploader: 'Rethlan',
      perPlayer: {
        Aldenmar: lone(34700), Brackwyn: lone(28200, { took: 52000 }), Corvale: lone(31800), Grimble: lone(11000, { pet_owner: 'Corvale', pet_summoned: true }),
        Zarrin: lone(24700), Snarlpaw: lone(8000, { pet_owner: 'Zarrin', pet_summoned: true }), Rethlan: lone(24900), Nyssara: lone(17700),
        Odelle: lone(12700), Halric: lone(12700), Tavrin: lone(8300), Fenwick: lone(6700),
      },
      spans: {
        Aldenmar: s(63, 1), Brackwyn: s(63, 1), Corvale: s(62, 2), Zarrin: s(60, 3), Rethlan: s(61, 2), Nyssara: s(59, 3),
        Odelle: s(58, 4), Halric: s(56, 2), Tavrin: s(52, 6), Fenwick: s(63, 12),
      },
    },
  };
}

// ─── Extended Target (apps/mimic/extarget.html, /api/extended-target) ───────────────────────────────────────────────────────
// The raid on the Plane of Air bosses, a minute in: Xegony and her two Servants of Air. Mob and spell names are game data; the
// raiders are PLAYERS. Debuff times are seconds left (the chips print "<n>s"); the slow pills come from the debuff names.
const deb = (name, remaining_secs) => ({ name, remaining_secs });
export function extTarget() {
  const R = PLAYERS;
  return {
    scope: 'raid', online: 22, off_tank_count: 2,
    targets: [
      { kind: 'npc', name: 'Servant of Air', is_named: true, raider_count: 11, raiders: R.slice(0, 11), hp_pct: 71,
        id_proven: true, spawn_id: 2391, dup_index: 1, same_name_count: 2, tag_text: 'SLOWED', tag_shape: 'R',
        debuffs: [deb('Harmony of Sound', 11), deb('Heart Flutter', 61), deb('Tashan', 823), deb('Howl of Tashan', 823),
          deb('Shroud of Pain', 582), deb('Bliss', 7), deb('Turgur\'s Insects', 301)] },
      { kind: 'npc', name: 'Servant of Air', is_named: true, raider_count: 3, raiders: R.slice(11, 14), hp_pct: 100,
        id_proven: true, spawn_id: 2388, dup_index: 2, same_name_count: 2, debuffs: [] },
      { kind: 'npc', name: 'Xegony the Queen of Air', is_named: true, raider_count: 1, raiders: [R[2]], hp_pct: 96,
        tag_text: 'SLOWED', mob_victim: R[1], mob_victim_source: 'zeal_assist', mob_ttl_secs: 22 * 60 + 24,
        debuffs: [deb('Malosini', 1050), deb('Cripple', 267), deb('Turgur\'s Insects', 201), deb('Tashan', 650), deb('Shroud of Pain', 480)] },
    ],
  };
}
// The same overlay folded to its mini rows: one line per mob, the second one a same-name guess (so the footnote shows).
export function extTargetMini() {
  const R = PLAYERS;
  return {
    scope: 'raid', online: 22, off_tank_count: 0,
    targets: [
      { kind: 'npc', name: 'A Planar Projection', is_named: true, raider_count: 9, raiders: R.slice(0, 9), hp_pct: 100, debuffs: [] },
      { kind: 'npc', name: 'A Gemmed Guardian', is_named: true, raider_count: 5, raiders: R.slice(9, 14), hp_pct: 100, ambiguous: true,
        mob_victim: R[2],
        debuffs: [deb('Turgur\'s Insects', 301), deb('Tashan', 823), deb('Malosini', 1050), deb('Shroud of Pain', 480), deb('Heart Flutter', 61),
          deb('Howl of Tashan', 823), deb('Bliss', 7), deb('Harmony of Sound', 11)] },
    ],
  };
}

// ─── Alerts and timers (apps/mimic/triggers.html): three loot auctions, the Nova Inferno recast, the server tick ─────────
// Item and mob names are game data. Auctions are kind 'loot' (amber, no ⋮); the tick is a cycling blue row.
export function timerRows() {
  const loot = (id, item) => ({ id: 'loot|' + id, target: null, effect: item, duration_sec: 90, remaining_ms: 25000, kind: 'loot', group: 'loot', bar_color: '#d29922' });
  return {
    activeTimers: [
      { id: 'nova', target: null, effect: 'Nova Inferno recast \u2014 Blazzax the Omnifiend', duration_sec: 30, remaining_ms: 7000, group: 'trigger', rule_key: 'nova' },
      { id: 'tick', target: null, effect: 'Server tick', duration_sec: 6, cycle_ms: 6000, remaining_ms: 4000, bar_color: '#58a6ff', group: 'tick', pinned: true, rule_key: 'tick' },
      loot('a', 'Spectral Parchment'), loot('b', 'Glyphed Rune Word'), loot('c', 'Spiked Skull Shoulderpads'),
    ],
    recentTriggerFires: [], blindEvents: [], recentDeaths: [],
  };
}
// The enrage callout the page flashes (handed to the page's own fire()), with its timing-vote row.
export const ENRAGE_FIRE = { text: '\u26a0 Blazzax the Omnifiend at 13% \u2014 enrage soon', tts: 'Blazzax enrage soon', trigger: 'Enrage warning', trigger_id: 'enrage', rule_key: 'enrage', enrage_mob: 'Blazzax the Omnifiend', ts: 1 };

// ─── Melody (apps/mimic/melody.html, /api/state) ─────────────────────────────────────────────────────────────
// A bard kiting a pack: four Area-of-effect songs in the twist, a cast 0.8 s from done, and the utility buffs below.
// Song, spell and item names are game data; the bard is invented (Sorwyn, the one bard in every
// capture: the bard ring, this card and the kite map).
export function melody() {
  const aoe = (hits, ea, total) => ({ aoe_hits: hits, aoe_dmg: { n: hits, min: ea, max: ea, total: hits * ea }, aoe_kite: { total, pulses: 5, secs: 38 } });
  return {
    activeCharacter: 'Sorwyn',
    castCounts: {},
    bardMelody: {
      sorwyn: {
        isBard: true, kind: 'song', melodyActive: true, cycleLength: 4,
        // 2.2 s into a 3 s cast: the bar is nearly full and the label reads "casting 0.8s".
        castStartedAt: T - 2200, lastChangeAt: T - 2200, castInterrupted: false, currentPos: 3,
        nowCasting: 'Disruptive Discord',
        order: [
          { name: 'Melody of Mischief', ...aoe(8, 104, 4160) },
          { name: 'Bereavement', ...aoe(6, 87, 3480) },
          { name: 'Chords of Dissonance', ...aoe(8, 52, 2080) },
          { name: 'Disruptive Discord', ...aoe(5, 44, 1936) },
        ],
        bardBuffs: {
          amplification: null,
          resonance: { remaining_secs: 270, observed: true },
          harmonize: null,
          accelerating_chorus: { remaining_secs: 144, observed: true },
          nivs: null, natures: null,
          casting: {},
        },
      },
    },
  };
}

// ─── Rathe Council ring chips (Target Info + Extended Target) ───────────────────────────────────────────────────────────────
// A Rathe Councilman in the three states: on a mezzable home point (MEZ), on an unmezzable one (NO MEZ), and off every point,
// never identified (position only, no mez claim). `ring` is what the agent sends (target_ring / row.ring).
const RATHE_TIP = 'Clock: 12 = north, clockwise, where it spawned. Every 60 s an engaged councilman that is not mezzed and above 11% health teleports a raider on its hate list away.';
export const RATHE_RINGS = {
  mez: { clock: 6, mez: true, src: 'home', tip: RATHE_TIP },
  nomez: { clock: 12, mez: false, src: 'home', tip: RATHE_TIP },
  pos: { clock: 3, mez: null, src: 'pos', tip: RATHE_TIP },
};
export function targetRathe(kind) {
  return {
    activeCharacter: 'Aldenmar',
    mobInfo: {
      // Zeal's entity numbers are small (Gintolaken read #10 on the night); spawn-point numbers are not what it shows.
      target_name: 'A Rathe Councilman', target_id: { mez: 41, nomez: 37, pos: 44 }[kind], target_hp_pct: { mez: 100, nomez: 64, pos: 88 }[kind],
      target_ring: RATHE_RINGS[kind],
      mob: { id: kind === 'nomez' ? 222039 : 222003, name: 'A Rathe Councilman', level: 68, zone: 'Plane of Earth B',
        specials: kind === 'nomez' ? ['Unmezzable'] : [] },
      target_move: { label: 'standing', state: 'standing' },
    },
  };
}
export function extRathe() {
  const R = PLAYERS;
  const row = (id, ring, n, hp, extra) => ({ kind: 'npc', name: 'A Rathe Councilman', raider_count: n, raiders: R.slice(0, n), hp_pct: hp,
    id_proven: true, spawn_id: id, dup_index: 0, same_name_count: 0, ring, debuffs: [], ...extra });
  return {
    scope: 'raid', online: 22, off_tank_count: 0,
    targets: [
      row(37, RATHE_RINGS.nomez, 8, 64, { mob_victim: R[1], mob_victim_source: 'zeal_assist' }),
      row(41, RATHE_RINGS.mez, 4, 100),
      row(44, RATHE_RINGS.pos, 2, 88),
    ],
  };
}
// The ten-minute mez clock (ring.mez_run): `left` seconds before the hate wipe, as the agent sends it. `since` is when the mez started,
// on the page's clock (the capture freezes Date.now at T).
const mezRun = (left) => ({ since: T - (600 - left) * 1000, wipe_s: 600, left_s: left, by: 'Corvale' });
export function extRatheMez() {
  const R = PLAYERS;
  const row = (id, ring, n, hp) => ({ kind: 'npc', name: 'A Rathe Councilman', raider_count: n, raiders: R.slice(0, n), hp_pct: hp,
    id_proven: true, spawn_id: id, dup_index: 0, same_name_count: 0, ring, debuffs: [] });
  return {
    scope: 'raid', online: 22, off_tank_count: 0,
    targets: [
      row(41, { ...RATHE_RINGS.mez, mez_run: mezRun(462) }, 4, 100),            // MEZ OK, fresh: MEZ 7:42
      row(44, { clock: 1, mez: true, src: 'home', tip: RATHE_TIP, mez_run: mezRun(72) }, 3, 100),   // MEZ OK, amber: MEZ 1:12
      row(37, RATHE_RINGS.nomez, 8, 64),                                        // NO MEZ: no countdown
    ],
  };
}
export function targetRatheMez() {
  const s = targetRathe('mez');
  s.mobInfo.target_ring = { ...RATHE_RINGS.mez, mez_run: mezRun(48) };   // red: MEZ 0:48
  return s;
}

// ─── Target history: the ring the agent serves on /api/target-history, newest first ─────────────────────────────────────────
// Zeal's small entity numbers; councilmen carry the ring spot they were last seen on. Real Plane of Earth B ids and clocks.
const MIN = 60000;
const th = (key, name, id, lvl, ago, over = {}) => ({ key, zone: 222, zoneName: 'Plane of Earth B', id, target_id: id, name, firstMs: T - ago - 5 * MIN, lastMs: T - ago,
  minHp: 100, hp: 100, killedMs: null, killedHow: null, lvl, ring: null, ...over });
export const TARGET_HISTORY = [
  th('g', 'A Rathe Guardian', 52, 66, 0),
  th('c6', 'A Rathe Councilman', 41, 68, 8 * MIN, { ring: RATHE_RINGS.mez }),
  th('c12', 'A Rathe Councilman', 37, 68, 9 * MIN, { minHp: 64, ring: RATHE_RINGS.nomez }),
  th('c3', 'A Rathe Councilman', 44, 68, 11 * MIN, { minHp: 0, hp: 0, killedMs: T - 11 * MIN, killedHow: 'corpse-id', ring: { clock: 3, mez: true, src: 'id', tip: RATHE_TIP } }),
  th('w1', 'a sandstone wurm', 58, 64, 19 * MIN, { minHp: 0, hp: 0, killedMs: T - 19 * MIN, killedHow: 'hp0' }),
  th('c9', 'A Rathe Councilman', 46, 68, 22 * MIN, { minHp: 82, ring: { clock: 9, mez: false, src: 'home', tip: RATHE_TIP } }),
  th('e1', 'an earth elemental sentinel of the deep stone halls', 61, 65, 31 * MIN, { minHp: 47 }),
  th('c11', 'A Rathe Councilman', 49, 68, 40 * MIN, { minHp: 0, hp: 0, killedMs: T - 38 * MIN, killedHow: 'zeal-death', ring: { clock: 11, mez: true, src: 'home', tip: RATHE_TIP } }),
];
// The past card the route sends for ?key=<key>: the live card's field names, plus `past`.
export function targetPast(key) {
  const e = TARGET_HISTORY.find((x) => x.key === key);
  return {
    target_name: e.name, target_hp_pct: e.killedMs ? 0 : e.minHp, target_id: e.target_id, target_ring: e.ring, target_hist_key: e.key,
    mob: { id: 222003, name: e.name, level: e.lvl, zone: e.zoneName, specials: [] }, target_buffs: [], target_casting: [],
    past: { key: e.key, firstMs: e.firstMs, lastMs: e.lastMs, minHp: e.minHp, killedMs: e.killedMs, killedHow: e.killedHow, restored: false },
  };
}
// The live card: a guardian the character is on now (it is the ring's newest entry).
export function targetGuardian() {
  return { activeCharacter: 'Aldenmar', mobInfo: { target_name: 'A Rathe Guardian', target_id: 52, target_hp_pct: 100, target_hist_key: 'g',
    mob: { id: 222010, name: 'A Rathe Guardian', level: 66, zone: 'Plane of Earth B', specials: [] }, target_move: { label: 'standing', state: 'standing' } } };
}
