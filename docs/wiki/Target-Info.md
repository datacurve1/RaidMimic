# Target Info

Target Info is the Mob Info overlay. It shows what you are fighting, pooled from the whole raid's sightings and from the server's data. Turn it on: tray menu, **Overlays**, **Target Info**.

![Target Info with stats, resists and debuffs](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/target-stats.webp)

## Tabs

- **Stats:** level, HP, AC, resists, and chips for special abilities such as Summon, Enrage, Rampage and immunities. Pacify rows come first. Debuffs the raid has landed show with timers.
- **Loot:** the drop table with rate tiers, lore and unique marks.
- **Spells:** what the mob casts.
- **F/Q/V:** Faction, Quest and Vendor. Quest shows what to say to the NPC, read from the server's quest script.

![Debuffs on a target](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/target-debuffs.webp)
![Quest tab](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/target-quest.webp)

## Attack speed and suggestions (beta)

The Stats tab shows how often the mob hits and a rough top damage per second. Suggested chips follow from that and from the mob's spells: a Warrior and a CH chain for heavy hitters, a Defensive at pull for the heaviest, a Knight with fast heals for hate drops, slows or mem blur, and a watch on healer mana for mana drain. Past kills lead the suggestion once the guild has three or more. This is an estimate, not a rule.

## Notes

- **Pacify:** Harmony and Wake of Tranquility only shrink the aggro radius. The mob can still aggro if you stand close. Many mobs are immune, and the chip says so.
- **Slow and mez** show next to the HP bar.
- A mob's mana is a floor. Resisted casts are silent.

## Common problems

- **Blank or "needs Zeal".** Target Info needs Zeal for your target. See [Troubleshooting](Troubleshooting).
- **No loot or spells.** Needs a guild sign-in so Mimic can look the mob up.
- **Casting names missing.** Only raiders running Mimic show up.
