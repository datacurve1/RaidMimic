# Getting started

## What you need

- A Windows PC.
- EverQuest on Project Quarm with logging on. In the game, type `/log on`.
- Zeal is optional. A few overlays need it. Each page says which.

## Install

1. Download the Windows installer from the [latest release](https://github.com/davehess/RaidMimic/releases/latest) and run it.
2. Install Mimic **outside** your EverQuest folder. If Zeal is not found later, fix this first.
3. Mimic updates itself after that. GINA and EQLogParser can stay installed.

Step by step with pictures: [raidmimic.com/setup](https://raidmimic.com/setup).

## First run: local-only or guild

On the welcome screen, pick **Run local-only** to start.

| | Local-only | Signed in to a guild |
|---|---|---|
| Overlays, triggers, timers | Yes | Yes |
| My parses, My replay, inventory | Yes, on your PC | Yes |
| Nothing leaves your PC | Yes | No, see [Privacy](Privacy) |
| Shared boards, merged parses, raid-wide overlays | No | Yes |

Signing in goes through Discord: the guild site asks, then Discord asks you to let Raid Mimic see your account.

![The sign-in page with Continue with Discord](https://raw.githubusercontent.com/davehess/RaidMimic/main/docs/wiki/images/sign-in.webp)
![Discord asking you to authorize Raid Mimic](https://raw.githubusercontent.com/davehess/RaidMimic/main/docs/wiki/images/discord-consent.webp)

You can sign in later from Settings or the tray. **Disconnect** in the tray goes back to local-only and stops every upload.

## Finding your log

Mimic finds your character's log by itself. If it sees no character, type `/log on` in the game, then zone so the log gets a new line.

## Zeal

Zeal gives Mimic live data: HP, mana, buffs, target and position. Mimic can install and update it for you in **Settings**. Overlays that need Zeal show a note when it is missing.

If Mimic cannot see Zeal, go to [Troubleshooting](Troubleshooting).

## Joining someone else's raid

No guild account needed. Open the dashboard, then **On this PC**, then **Join a raid with a code**. Type the leader's code. It works for 6 hours, and nothing raid-wide uploads from your PC while it is active.

## Next

- [Moving and arranging overlays](Moving-and-arranging-overlays)
- [Settings and the tray](Settings-and-the-tray)
- [Updating and channels](Updating-and-channels)
