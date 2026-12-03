# Map

The Map shows your zone from above, with walls, spawn points, respawn timers and where your raid stands. Turn it on from the tray: **Overlays**, **Map**.

![The Map with spawn rings and the engaged and respawn list](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/map.webp)

A longer walkthrough is on [wolfpack.quest/mimic/map](https://wolfpack.quest/mimic/map).

## What it shows

- **Walls** from your own map files, with Brewall layer colours above and below your floor.
- **Spawn points** with the mob's name, spawn number and ability symbols.
- **Rings:** aggro radius, drawn green, yellow or red by faction and your race, class and deity. A dashed ring is the social-aggro distance.
- **Routes:** a walker's path. Your target's route glows and the rest fade. The path your target has walked is drawn with arrows and turns red when it leaves home.
- **Timers list:** Engaged, Respawns, Up and seen, with a ☠ killed mark. Open it with the **Timers** button.
- **Raid-shared positions:** where your raid's targets stand, so you can see a mob nobody near you targeted. Only your raid or group sees it.
- **Raid focus:** a magenta ring marks the main assist's target, or the mob the most raiders are on.

## Pictures

![Map with your target pinned and its path](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/map-target.webp)
![Map in a raid](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/map-raid.webp)

## Blind mode and radar

When you are blinded, or testing it with **Test blind**, the Map can show a radar beside it or over it. Pulse sends a sonar ring out from you. Sweep turns a beam around you. Walls can come from the zone's 3D mesh or from map lines. Set it under ⚙, **Blind**.

![Blind radar with the zone's 3D walls, a TOO FAR cue and the minimap](https://raw.githubusercontent.com/davehess/RaidMimic/main/docs/wiki/images/radar-too-far.webp)

Cues at the top tell you what to do: TOO FAR, TURN LEFT or RIGHT, hitting or missing.

![Blind radar in the Plane of Knowledge with a TURN LEFT cue](https://raw.githubusercontent.com/davehess/RaidMimic/main/docs/wiki/images/radar-turn.webp)

## Settings that matter (⚙)

- **Labels:** all, targets or off. Off still draws the mob circles.
- **Walls:** Auto uses your `maps/` files, Ours is the fallback.
- **Levels and Outside the band:** fade or hide things far above or below you.
- **Line strength:** Normal, Strong or Max.
- **Window or Full screen.** Full screen covers EverQuest and clicks pass through.
- **Spawn points:** a quick button next to ◯.
- **Mob names in con colour:** off by default.
- **Saved to your account / This character only** (beta): Map settings follow your account on every PC. Switch on **This character only** to keep a character's settings apart.

## Common problems

- **A mob sits on the wrong spawn point.** Several roamers can share one route, so which one it is can be a guess. The Map draws faint dashes to every point on that route.
- **A spawn timer looks wrong.** Fix it on the boss board, not the Map.
- **Rings missing.** Check the ◯ button and ⚙, **Spawn points**.
