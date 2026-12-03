# Discord bot

The Raid Mimic bot keeps raid timers, collects parses, tracks loot and DKP, and posts to your Discord. It also answers the Mimic agents.

## What it posts

- **Raid timers** in `#raid-mobs`: an Active Cooldowns card, a Spawning in 24h card, a Daily Summary and one thread per expansion with kill cards. They are edited in place, never re-posted.
- **Spawn alerts** when a timer is about to open.
- **Parse cards** in the Parses Log thread, merged across everyone's uploads.
- **Raid Night Review** in each night's thread, about 45 minutes after midnight.
- **Announcements** with a thread and a Discord event.
- **PvP** kills and quakes.
- **Guild and raid chat** relayed read-only into two channels, and **Mimic releases** into a releases channel.
- **Feedback** cards, which move to "On beta" and "Implemented" when a commit says `Fixes FB-n`.

## Commands

The bot has more than 80 slash commands. Run `/raidbosshelp` in Discord for the live list. The main groups:

| Group | Examples |
|---|---|
| Kill tracking | `/kill`, `/unkill`, `/updatetimer`, `/timers`, `/board` |
| Parses | `/parse`, `/parsestats`, `/parsenight`, `/raidnight`, `/raidreview`, `/mystats` |
| Announcements | `/announce`, `/addtarget`, `/adjusttime`, `/adjustdate` |
| PvP | `/pvpkill`, `/pvpspawn`, `/quake`, `/pvprole`, `/pvpalert` |
| Bosses | `/addboss`, `/removeboss` |
| Help | `/raidbosshelp`, `/onboarding` |

DKP, wishlists, loot bidding, rosters, raid ticks and officer repair tools live in `/raidbosshelp` only. The full table with options is in the [command reference](https://github.com/davehess/RaidMimic/blob/main/README.md#commands).

## Set it up

Setup, the channel layout, the Discord Developer Portal steps, permissions and every setting are in the [README](https://github.com/davehess/RaidMimic/blob/main/README.md#running-it-yourself). Not hosting it yourself? See [Running it for your guild](Running-it-for-your-guild).
