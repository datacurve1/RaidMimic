# Tick

Shows the server tick and any charm tick, and checks Zeal and your clock. Turn it on: tray menu, **Overlays**, **Tick timer**. It needs Zeal.

## What it shows

- One server-tick row per character, with a bar or a dial.
- One mob-tick row per active charm. `?` means it is still learning and `~` is a rough guess.
- A status line such as "Zeal ok, clock 2.4 s slow". Green is under 1 second off, orange under 5, red beyond.
- Open the detail to see which Zeal data types are arriving, and the clock fix.

## Why the clock matters

Raid timers line up by clock. If yours is more than a few seconds off, use the clock fix button on the dashboard, or run `w32tm /resync` in an admin command prompt.

## Common problems

- **No Zeal.** See [Troubleshooting](Troubleshooting).
- **Called Zeal health in places.** Same overlay, older name.
