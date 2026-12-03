# Standalone parser

Parser.bat is the original log reader. It has no overlays and no window beyond its dashboard. It does the same uploads as Mimic. Most players should use [Mimic](Getting-started) instead.

## Use it

1. Get **WolfPackParser.zip** from a [release](https://github.com/davehess/RaidMimic/releases) and unpack it.
2. Double-click `RUN-FIRST-for-Node.js.bat` once per PC. It installs Node.js if you do not have it.
3. Double-click `Parser.bat`.
4. Follow the first-run wizard. It can start Parser when you log in to Windows, add a desktop shortcut and a Start menu entry.

Its dashboard is at `http://localhost:7777`. See [Agent dashboard](Agent-dashboard).

## What it does

It watches every recently-active EverQuest log at once, so you do not pick a character. It uploads boss fights and the other streams a guild sign-in allows. Private chat is filtered on your PC first.

## Differences from Mimic

- It keeps your sign-in token in a plain-text file in your EQ folder. Mimic keeps its token in Windows' own encrypted storage.
- It sets itself up to start with Windows.
- No overlays, no tray, no auto-update.

Mimic can retire an old Parser for you with **retire the old Parser**. Both can run at once. Mimic uses port 7779 so it does not clash with Parser on 7777.
