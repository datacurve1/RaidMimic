# Troubleshooting

## Mimic cannot find Zeal at all

Reinstall Mimic in a folder **outside** your EverQuest folder. Files or antivirus in the game folder can block Zeal. Mimic still finds your logs inside the EQ folder. Only Zeal minds.

## Zeal never connects (EPERM, Windows XP compatibility mode)

Symptom: Mimic's log keeps saying the Zeal pipe disconnected, with `EPERM`.

1. Right-click `eqgame.exe`, then **Properties**, then the **Compatibility** tab.
2. Untick **Run this program in compatibility mode for**.
3. Also untick **Run this program as an administrator**.
4. Restart the game.

Some crash-reduction checklists advise XP mode. That blocks Zeal's connection.

## Mimic sees no character

Type `/log on` in the game, then zone so the log gets a new line.

## An overlay is click-through, or a button does nothing

Locked overlays pass clicks to the game. Hover the button so Mimic can take the click, or unlock from the tray. If it stays stuck after you alt-tab, toggle Unlocked then Locked. See [Moving and arranging overlays](Moving-and-arranging-overlays).

## An overlay is missing

Check it is ticked in the tray under Overlays, then use **Rescue overlays to this screen**. Overlays hide when EverQuest is not running, if that setting is on.

## No spoken alerts

Tick Spoken trigger callouts and untick Quiet mode, both in the tray.

## Update check failed

See [Updating and channels](Updating-and-channels).

## EverQuest only starts after I change my Windows time zone

Close the game. In Settings, press **Check my EQ files**, then **Fix them**. Then set Windows back.

## Overlays show less than a friend's

Several need a guild sign-in or other raiders running Mimic. Each page says which. See [Getting started](Getting-started).

## Still stuck

Use **Send feedback** in the tray, or open an issue on [GitHub](https://github.com/davehess/RaidMimic/issues). More answers: [FAQ](FAQ).
