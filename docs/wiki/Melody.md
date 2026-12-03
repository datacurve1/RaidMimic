# Melody

The casting tracker. On a bard it shows your song twist. On other classes it shows your spell casting. It needs Zeal. Turn it on: tray menu, **Overlays**, **Casting tracker**.

![Melody on a bard: four AE songs with hits, damage per hit and kite totals, and the utility song timers](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/melody.webp)

## What it shows

- Songs in twist order, with what is casting, done or queued, and how many times each was cast.
- A buff chip for each song that is up.
- A strip for Amplification, Selo's and similar utility songs.
- **AE song damage:** hits per cast, damage per hit and a kite total.
- **Dirge board**: a checklist for the Dirge nuke: pre-buffs, then one button per Dirge your mana allows. A reminder, not a gate. More at [wolfpack.quest/mimic/dirge](https://wolfpack.quest/mimic/dirge).

## Kiting

The [Map](Map) times your laps when you run a circle: lap time, radius, drift and wobble, with the whole train in its Engaged list. The [HUD ring](HUD-ring) shows Dirge and Fading Memories counts and damage per mob.

![The Map's kite coach: a lap readout and nine Valorian guards on the circle](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/map-kite.webp)

## Settings

In the tray, under the Casting tracker item:

- **Only show on bard characters**
- **Show AE song damage**

## Common problems

- **Blank.** Needs Zeal connected.
- **Timing off.** Without a catalog value, songs count as 3 seconds and spells as 4.
- **Idle character vanishes.** Characters drop off after 45 seconds idle.
