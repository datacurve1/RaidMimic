# Triggers and timers

A trigger watches your log (and sometimes Zeal) for a line, then flashes text, speaks it, or starts a countdown.

![Countdown timer bars with a timeline of the next rampage and debuffs](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/timeline.webp)

## What you get

- **Guild triggers:** raid callouts your officers keep for everyone. They reach your Mimic within a few minutes.
- **Personal triggers:** your own. Mimic can offer to import them from GINA and EQLogParser.
- **Alerts:** a flash in the middle of the screen, spoken text, and sticky rows that stay up.
- **Countdown timers:** bars with a time, a name and an effect, with a pulse in the last 5 seconds. The ✕ on a row clears it.
- **Voting buttons** on some callouts: Earlier, Good, Too early. Your votes help officers tune timing. You can switch voting off.
- **Loot auctions** count down in the same stack, in amber.

![Three loot auctions, a recast and the server tick counting down, above an enrage warning with its voting buttons](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/timer-alert.webp)

## The Timers canvas

The Canvas is one full-screen layer where you place timer panels and other overlays anywhere. It is always click-through, and it is **off until you turn it on**.

- Turn it on: tray menu, **Overlays**, **Canvas**.
- Every panel has a ✥ you can always use to move it.
- Save arrangements as sets, and share a set as a file or a code. See [Settings and the tray](Settings-and-the-tray).

## Manage triggers

Open the dashboard's **Triggers** tab. You can rehearse a trigger with the Rehearse button, open it to edit, and set a warning before it ends. See [Agent dashboard](Agent-dashboard). Officers manage the guild set on the website: [Website for officers](Website-for-officers).

## Settings that matter

- **Spoken callouts:** tray menu, **Spoken trigger callouts (TTS)**.
- **Quiet mode:** no audio or sounds, overlays still show.
- **Your own sounds:** tray menu, **Open my sounds folder**.

## Common problems

- **No voice at all.** Check Spoken trigger callouts is ticked and Quiet mode is off.
- **A pattern never fires.** Patterns match the raw log line, timestamp included. Do not start one with a bare `^`.
- **Panels in the wrong place.** See [Moving and arranging overlays](Moving-and-arranging-overlays).
