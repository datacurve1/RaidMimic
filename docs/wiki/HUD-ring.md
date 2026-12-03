# HUD ring

The HUD is your own panel: HP, mana, target, casting and cooldowns in one overlay. It reads Zeal. Turn it on: tray menu, **Overlays**, **HUD (your HP, mana, timers, cooldowns, target)**.

![HUD in its box layout](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/hud-box.webp)

## Two looks

- **Box:** bars for HP, mana, endurance, XP and AA, plus level, weight, pet, a cast bar, your target, fight and tonight's DPS, group HP and your spell gems.
- **HUD ring:** a ring around your character with your target's HP, your HP and mana or endurance, damage in and out, cooldowns, tick, swing and cast bars, and tracking arrows. A BLINDED ring shows when you are blinded.

Pick the look with the buttons in the title area.

![The HUD ring for a monk on Blazzax the Omnifiend: target arc, HP, damage in and out, clicky counts and cooldowns](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/hud-ring.webp)

On a bard the right side counts Dirge and Fading Memories, totals damage per mob and lists each Dirge hit.

![The HUD ring for a bard kiting Valorian guards](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/hud-ring-bard.webp)

## Build your own

Open **⚙** to choose which parts the HUD shows. Parts are saved per character. Each part has its own text-size slider, and an All text slider changes every label at once.

## Common problems

- **Empty.** The HUD needs Zeal connected. See [Troubleshooting](Troubleshooting).
- **Cooldowns blank.** A cooldown shows only after you have used it this session.
- **Cast time looks off.** It is an estimate until Zeal reports a rate.
