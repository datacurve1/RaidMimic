# Parser: stream your EQ log

The standalone log-tail agent, for a machine that does not run Mimic. Mimic bundles the same agent. Back to the [front page](../../README.md).

### Parser.bat (minimal CLI alternative)

The original log-tail agent. No GUI, no overlays, same uploads. Double-click **`RUN-FIRST-for-Node.js.bat`** once per machine, then **`Parser.bat`**. Dashboard serves on `http://localhost:7777`.

### Stream your EQ log to a guild bot

Double-click **`Parser.bat`** in the repo folder. That's it. No PowerShell execution policy to fight with; the `.bat` file handles everything.

Parser watches every recently-active EQ log file simultaneously (no need to pick a character) and uploads encounter data to the bot while you raid.

**First run:** auto-detects your EQ directory across all drives (`C:\`, `D:\`, `E:\`, etc.) looking for `EverQuest`, `EQ`, `TAKP`, `TAKP2.2`, and standard install paths. Asks for the bot URL and your personal upload key. Run **`/token`** in Discord to mint one (Mimic users get this automatically when they sign in). There is no shared guild token; each key is yours alone and can be revoked without affecting anyone else. It then **copies itself into your EQ directory**, which is typically already excluded from Windows Defender, and offers three startup options:

![Parser.bat first run — setup wizard](../screenshot-logsync-setup.png)

| Option | What it does |
|--------|-------------|
| **Run automatically** | Registers a Windows Task Scheduler task. Parser starts silently in the background every time you log into Windows. No window, no clicks needed. |
| **Desktop shortcut** | Adds a "Parser" shortcut to your desktop. Double-click it before a raid. |
| **Start menu** | Adds "Parser" under Start → All Apps. |

After first run the repo copy is no longer needed. Everything (`Parser.bat`, `start-logsync.ps1`, `wolfpack-logsync\index.js`, `logsync.config.json`) lives inside your EQ directory. Shortcuts and the scheduled task point there directly.

**What gets watched:** any `eqlog_*_pq.proj.txt` modified in the last 30 days. Characters active in the last hour show in green with `*`. Idle log files sit at zero cost until that character logs in.

**Privacy:** all filtering is local. Officer chat, tells, group chat, and custom channels are dropped before any upload; they never leave your machine. Guild chat (`/gu`) and raid chat (`/rs`) are forwarded to read-only Discord channels (`#in-game-guild-chat`, `#in-game-raid-chat`). Only combat events from detected boss encounters are uploaded to the parse endpoint.

**Flags** (pass via `start-logsync.ps1` directly if needed):

| Flag | Description |
|------|-------------|
| `-DryRun` | Parse locally, print summaries. Nothing uploaded |
| `-StaleAfterDays 7` | Tighten the "recently active" window (default: 30) |
| `-EqDir "D:\TAKP"` | Override EQ path without re-prompting |
| `-Setup` | Re-run the startup wizard (change auto-start/shortcut preference) |
| `-Remove` | Remove the scheduled task and any shortcuts |
| `-Reset` | Forget all saved config and start over |
