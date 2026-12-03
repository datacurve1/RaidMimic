# Extended Target

Every mob the raid is on, in one list. Turn it on: tray menu, **Overlays**, **Extended Target (raid-wide targets)**. It needs a guild sign-in: the list comes from every raider's Mimic.

![Extended Target on the Plane of Air: two Servants of Air and Xegony, with raiders, health, slow tags and debuffs](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/ext-target.webp)

## What it shows

- One card per mob, sorted by how many raiders are on it. The number on the left is that count.
- Health, and who the mob is hitting.
- **SLOW** and **SLOWED** tags, and a chip for each debuff with its time left.
- Same-name mobs told apart by spawn id (`#2391 #1/2`) when Zeal sends it. A name with `*` is shared by more than one mob, so its debuffs may be mixed.
- **Raid / Group / Self** at the top picks whose targets count. **off-tanks** and **players** switch those rows on.

## Mini

The mini form is one line per mob: health, name, who it is hitting, and a count of its debuffs.

![Extended Target folded to one line per mob](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/ext-target-mini.webp)

## Common problems

- **Empty.** Sign in to a guild. Local-only Mimic has no one else's targets.
- **Two mobs merged.** Same-name mobs without a spawn id share one card. Updating Zeal fixes most of it.
