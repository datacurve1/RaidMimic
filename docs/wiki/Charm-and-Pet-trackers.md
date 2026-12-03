# Charm and Pet trackers

Two overlays for pet classes. Turn them on: tray menu, **Overlays**, **Charm tracker** and **Pet tracker**. Both need Zeal.

## Charm tracker

Follows each charmed pet.

- Pet name, owner, HP and a duration bar.
- A tick count and a "breaks in" time. A `~` means it is an estimate.
- The server tick and the mob's own tick, so you can judge when it breaks.
- Pet buff bars, with "fell off, rebuff" when one drops.
- Spoken callouts: charm break, recharm at your warning point, and charm breaking soon. The window flashes when a break is near.

The dashboard's Triggers tab has a Charm diagnostic card that checks each step of the pipeline. Start there if a charm does not show.

## Pet tracker

Follows your summoned pets.

- Pet HP, target and how long ago it was seen.
- Pet buffs: green for a buff, red for a debuff, purple for fell off.
- Combat chips: max hit, average, hits, damage and each skill.

## Common problems

- **Nothing shows.** Both read Zeal's pet gauge. Check Zeal is connected.
- **Charm length unknown.** It falls back to 60 seconds and does not speak on estimates.
- **Pet HP only for your own pet.**
- A pet buff you cannot see in the log will not show.
