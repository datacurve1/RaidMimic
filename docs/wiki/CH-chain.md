# CH chain

Follows a complete-heal chain call by call. Turn it on: tray menu, **Overlays**, **CH chain**. It reads the numbered calls in raid chat, such as `004 - CH - Name - Mana: 52%`.

![CH chain with numbered clerics, mana and the next cleric](https://raw.githubusercontent.com/davehess/RaidMimic/main/web/public/raidmimic/shots/ch-chain.webp)

## What it shows

- Each slot: number, name, mana, and a status of casting, GO, due, next or time ago.
- A NEXT line, so you know whose turn it is.
- Banners for an order conflict, a coming gap, a gap, and Divine Intervention being down with two names to cover it.
- Spoken calls for your turn.

## Settings that matter

- Mute and speech switches sit in the overlay.
- A ✕ on a row removes a cleric. Use it only when someone has truly left the chain.

## Common problems

- **Red integrity banner.** The overlay may be missing calls. Go manual.
- **Rows grey out after a minute.** The chain clears after 5 minutes of silence.
- **Cast bar ends early.** Focus items shorten the cast.
