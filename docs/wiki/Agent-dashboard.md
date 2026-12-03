# Agent dashboard

The dashboard is the control room for the agent that reads your log. Open it from the tray (**Show dashboard**, or **Open dashboard in browser**).

- **Mimic:** `http://localhost:7779`. Mimic picks a free port starting there.
- **Standalone parser:** `http://localhost:7777`. See [Standalone parser](Standalone-parser).

It runs on your PC and is not reachable from the internet.

## Tabs

| Tab | Use it to |
|---|---|
| **Dashboard** | See session cards: damage, incoming damage, top damage, threat |
| **Fights** | Browse recent fights |
| **Raid** and **Loot** | See the raid roster with HP and buffs, and who looted what |
| **Overlays** | Switch each overlay on or off, and set its look |
| **Triggers** | Manage triggers, rehearse them, see recent fires and the Charm diagnostic |
| **Voice** | Spoken callout settings |
| **Buffs** | The buff and debuff queue and measured buff durations |
| **My parses**, **Stats**, **Replay** | Your own fights, stats and a replay of your night (with Zeal) |
| **Logsync** | Choose what uploads. Sensitive items are off by default |
| **Diagnostics** and **Info** | Check Zeal, logging and the queue |
| **Admin** | Officer quick menu, shown only to officers |

## Setup Checklist

The dashboard tells you which wall you hit: logging off, no EQ folder, Zeal not connected, or export on camp not set. Start there when something is missing.

## Upload queue

Every upload waits in a plain-text file on your PC. The dashboard shows how many items each stream is waiting to send, so you can see exactly what goes out.

Related: [Settings and the tray](Settings-and-the-tray), [Privacy](Privacy).
