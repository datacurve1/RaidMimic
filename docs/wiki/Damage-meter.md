# Damage meter

The DPS/Tank meter ranks the raid on the current fight. It is built from the combat lines in your log, and from other raiders' Mimics when you are signed in to a guild.

![DPS meter during a raid fight](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/dps-raid.webp)

## What it shows

- **DPS tab:** rank, name, share of damage, damage, DPS and seconds. Pets show under their owner's name.
- **Tank tab:** damage taken, damage per second taken and each tank's biggest hit.
- **History:** your last fights.
- **Trend** (beta): your own DPS fight by fight, tonight or over 7 days.
- Your own row stays visible below the cutoff.
- The copy button puts a `/rs` line on your clipboard.

## How to use it

1. Turn it on: tray menu, **Overlays**, **DPS/Tank Meter**.
2. Use the row stepper in the title bar to show 3 to 50 rows.
3. Pick DPS, Tank, History or Trend in the title bar.

## Settings that matter

- **Opacity and size:** right-click the ✥ move button. See [Moving and arranging overlays](Moving-and-arranging-overlays).
- **Mini mode:** shows you and your neighbours only. `Ctrl+Shift+M` flips all overlays that have it.

## Common problems

- **Only a small slice of the fight shows.** You are local-only, so the meter sees only what your own client saw. Sign in to a guild to merge everyone's view.
- **Numbers differ from another parser.** DPS is measured over the fight's length, not each player's own active time.
- **Nothing shows.** Check logging is on. See [Troubleshooting](Troubleshooting).
