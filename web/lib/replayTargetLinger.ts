// /spectator/replay: recorded targets that outlive being targeted (the guild lead, 2026-12-01: "replays capturing other
// mobs we should continue to persist them for a short time even after someone stopped targeting them especially if
// they're not moving ... display their spawn ID next to them if we hover if they're not moving").
//
// Pure: the frames up to the playhead in, the mobs to draw out. A mob seen as a target stays on the board after the last
// raider drops it: about 30 s if it was walking, about 3 min if it stood still over its last samples (a mob that is not
// moving is still where it was). It fades with age. It goes at once when the mob died (a kill of that name at or after the
// last sighting) or when it is a live target again.
//
// IDENTITY. The recorder stores the spawn id with each target (utils/raidTrack.js `mobs:[[name, spawn_id|null]]`, since
// bot 3.1.274); a mob keeps its key across frames when it has one. A frame with no spawn id (an older recording, or a Zeal
// without it) keys by zone + name + position rounded to a grid, so two same-named mobs at different spots stay two; a
// lingering one with a live same-name target close by is that mob having walked, and is dropped.

import { normMobName } from './replayBosses';
import type { ReplayFrame, ReplayTarget } from './raidReplay';

export const LINGER_MOVING_MS = 30_000;     // a mob that was walking when last targeted
export const LINGER_STILL_MS = 180_000;     // a mob that was standing still
export const STILL_WINDOW_MS = 120_000;     // the last samples that decide "standing still" reach back this far
export const STILL_SPEED = 0.4;             // server units per second, over that window, at most (about 24 a minute)
export const KILL_SLACK_MS = 20_000;        // a kill recorded this far before the last sighting still ends it (the fight's own clock)
const GRID = 40;                            // no-spawn-id identity: position rounded to this
const SAME_MOB_NEAR = 60;                   // no-spawn-id: a live same-name target this close is the lingering one, moved

export type TargetKill = { name: string; atMs: number };
/** A currently recorded target, with whether it has been standing still. */
export type LiveTarget = ReplayTarget & { still: boolean };
/** A target nobody has targeted for a while: `fade` is 1 just after the last sighting and 0 at expiry. */
export type LingerTarget = ReplayTarget & { still: boolean; age: number; fade: number };

type Sample = { t: number; x: number; y: number };

const pos = (v: number) => Math.round(v / GRID);
/** A target's identity across frames (see IDENTITY above). */
export function lingerKey(t: ReplayTarget): string {
  return t.sid != null ? `${t.zone ?? ''}#${t.sid}` : `${t.zone ?? ''}|${normMobName(t.name)}|${pos(t.x)},${pos(t.y)}`;
}

/** Standing still: two or more samples in the window before the newest, and the newest is no further than STILL_SPEED from the oldest. */
export function isStill(samples: readonly Sample[]): boolean {
  if (samples.length < 2) return false;
  const last = samples[0];
  let oldest = last;
  for (const s of samples) if (last.t - s.t <= STILL_WINDOW_MS && s.t < oldest.t) oldest = s;
  const dt = (last.t - oldest.t) / 1000;
  if (dt < 1) return false;
  return Math.hypot(last.x - oldest.x, last.y - oldest.y) / dt <= STILL_SPEED;
}

/**
 * Split the board's targets at playhead `t`. `idx` is the frame in force (`frameIndexAt`), `live` what `glideTargets` gave
 * for it, `kills` the night's boss deaths. Returns the live targets with their standing-still flag, and the lingering ones.
 */
export function trackTargets(
  frames: readonly ReplayFrame[], idx: number, t: number, live: readonly ReplayTarget[], kills: readonly TargetKill[],
): { live: LiveTarget[]; lingering: LingerTarget[] } {
  const hist = new Map<string, { latest: ReplayTarget; samples: Sample[] }>();
  for (let j = Math.min(idx, frames.length - 1); j >= 0 && frames[j].t >= t - LINGER_STILL_MS; j--) {
    if (frames[j].t > t) continue;
    for (const tg of frames[j].targets ?? []) {
      const k = lingerKey(tg);
      const h = hist.get(k);
      if (h) h.samples.push({ t: frames[j].t, x: tg.x, y: tg.y });
      else hist.set(k, { latest: tg, samples: [{ t: frames[j].t, x: tg.x, y: tg.y }] });
    }
  }
  const liveKeys = new Set(live.map(lingerKey));
  const liveOut = live.map(tg => ({ ...tg, still: isStill(hist.get(lingerKey(tg))?.samples ?? []) }));

  const lingering: LingerTarget[] = [];
  for (const [k, h] of hist) {
    if (liveKeys.has(k)) continue;
    const last = h.latest;
    const age = t - h.samples[0].t;
    const still = isStill(h.samples);
    const span = still ? LINGER_STILL_MS : LINGER_MOVING_MS;
    if (age < 0 || age >= span) continue;
    const norm = normMobName(last.name);
    if (kills.some(x => x.atMs <= t && x.atMs >= h.samples[0].t - KILL_SLACK_MS && normMobName(x.name) === norm)) continue;
    if (last.sid == null && live.some(l => l.sid == null && l.zone === last.zone && normMobName(l.name) === norm && Math.hypot(l.x - last.x, l.y - last.y) < SAME_MOB_NEAR)) continue;
    lingering.push({ ...last, still, age, fade: 1 - age / span });
  }
  return { live: liveOut, lingering };
}

/** The hover label of a target: its name (and how many have it), plus "#<spawn id>" when it is standing still and the recording has one. */
export function targetLabel(t: { name: string; n: number; sid: number | null; still: boolean }, hovered: boolean): string {
  return `${t.name}${t.n > 1 ? ` ×${t.n}` : ''}${hovered && t.still && t.sid != null ? ` #${t.sid}` : ''}`;
}
