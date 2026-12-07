// utils/popSelfProof.js — the PoP flag proof the site collects besides Mimic's pop_flags, in the bot's terms.
//
// The guild lead, 2026-10-14 (raid night): the hail board listed raiders who already held the flag it was
// asking them to hail for. It read pop_flags only. The site also counts a member's own checklist tick on
// /pop/guide (table pop_guide_ticks), their word for a step done, from people who may not run Mimic.
//
// /who sightings were a second proof here (a character seen in Torment "held" the chain leading to it) and are
// not any more (the guild lead, 2026-12-04: "/who shouldn't count"): a raid gets into a plane while half of it
// is flagged (RAID_WILLING_PCT 50, patch notes 2026-11-23), so presence proves nothing. The WHO_ZONE / WHO_PROVES
// copies that served it were removed with it.
//
// ⚠ The guide item → flag table below is a COPY of web/lib/popGuide.ts's flag column with the `flag:` rule of
// web/lib/popSelfFlags.ts (TypeScript, which the bot cannot load). test/hail-board.test.js imports the originals
// and fails when the copy drifts, so a guide step edited on the site cannot quietly leave the board behind.
'use strict';

const popFlagStages = require('./popFlagStages');

// Guide checklist item key → the flag a tick of it reports (only the items that name one). A tick of a flag
// no guide step names is stored as `flag:<flag_key>`.
const FLAG_TICK_PREFIX = 'flag:';
const GUIDE_TICK_FLAG = {
  flag_grummus: 'grummus_dead', justice_mavuin_hail: 'trial_justice', flag_behemoth: 'behemoth_dead',
  flag_hedge: 'hedge_event', flag_tthule: 'tthule_dead', flag_carprin: 'carprin_cycle', flag_bert: 'bert_dead',
  storms_zone_bot: 'askr_quest', flag_aerindar: 'aerindar_dead', flag_keeper: 'keeper_dead',
  flag_saryrn: 'saryrn_dead', flag_agnarr: 'agnarr_dead', flag_marr: 'marr_dead', maelin_cipher: 'cipher_1',
  flag_vallon: 'vallon_dead', flag_tallon: 'tallon_dead', zeks_maelin: 'zeks_6', flag_rallos: 'rallos_dead',
  zebuxoruk_maelin: 'zebuxoruk_2', flag_solro_minis: 'solro_minis', flag_solro: 'solro_dead',
  flag_fennin: 'fennin_dead', flag_avatars_air: 'avatars_air', flag_xegony: 'xegony_dead',
  flag_coirnav: 'coirnav_dead', flag_arbitor: 'arbitor_dead', flag_rathe: 'rathe_dead', time_muon: 'time_1',
  flag_quarm: 'quarm_dead',
};

// A tick row's item_key → the flag keys it proves (the flag, and what a later step of its series implies,
// the same expansion the ingest applies to a recorded flag), or [].
function flagsForTickKey(itemKey) {
  const k = String(itemKey || '');
  const flag = Object.prototype.hasOwnProperty.call(GUIDE_TICK_FLAG, k) ? GUIDE_TICK_FLAG[k]
    : k.startsWith(FLAG_TICK_PREFIX) ? k.slice(FLAG_TICK_PREFIX.length) : null;
  if (!flag || flag === 'unmapped') return [];
  return [flag, ...(popFlagStages.STAGE_IMPLIES[flag] || [])];
}

module.exports = { GUIDE_TICK_FLAG, FLAG_TICK_PREFIX, flagsForTickKey };
