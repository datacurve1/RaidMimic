# DESIGN — `raid-pipe/1`: a third-party client's fights in, merged fights out

*Drafted 2026-11-29 (bot 4.1.16). Status: built on a working branch, not yet on `main`. Two routes on the bot's HTTP
API for a third-party client (a "pipe client": any program that reads a player's own combat log and summarises it).
Generic wording on purpose: this contract names no client.*

## 1. What it is

| Route | Does |
|---|---|
| `POST /api/agent/pipe/v1/fights` | A client sends up to 25 summarised fights. Each is mapped to a boss and recorded as a contribution with `source = 'pipe_v1'`. |
| `GET /api/agent/pipe/v1/fights` | A client reads back the merged fights its account's characters were in. **Give to get:** the read opens only for an account that contributes to most of the fights its characters were in. |

Both are bearer-authenticated with the same `wpms_` session token the Mimic link flow mints (`utils/mimicLink.js`,
`requireAgentAuth`). The pure core is `utils/pipeV1.js` (`validateFightsBody`, `buildParsed`, `contributionVerdict`,
`pipeConfig`); `index.js` only wires it (the block between `// ── raid-pipe/1 ──` and `// ── end raid-pipe/1 ──`).
Tests: `test/pipe-v1.test.js`.

## 2. POST — the contract

```json
{ "schema": "raid-pipe.fights/1",
  "client": { "name": "<1-40 chars [A-Za-z0-9._-]>", "version": "<1-40 chars [A-Za-z0-9._+-]>" },
  "uploader_character": "<letters, 3-24>",
  "fights": [ {
    "client_fight_id": "<1-64 chars [A-Za-z0-9._:-]>",
    "zone_short": "<[A-Za-z0-9_]{1,32} | null>",
    "target": "<NPC name, 1-64, no control characters>",
    "started_at": "<ISO 8601>", "ended_at": "<ISO 8601>",
    "killed": true | false | null,
    "combatants": [ { "name": "<letters, space, ' or `, 1-40>", "is_pet": false, "owner": "<name | null>",
                      "class": "<letters/space, 1-20 | null>", "damage": 0, "hits": 0, "max_hit": 0 } ],
    "healers": [ { "name": "<same rule>", "healing": 0 } ] } ] }
```

### Limits

| Limit | Value | Over it |
|---|---|---|
| Body size | 256 KB (checked on `Content-Length` and while streaming) | 413 `payload_too_large` |
| Fights per body | 1 to 25 | 400 `bad_fights` / `too_many_fights` |
| Combatants per fight | 1 to 120 | that fight is `rejected` (`too_many_combatants`) |
| Healers per fight | 0 to 120 | that fight is `rejected` (`too_many_healers`) |
| Fight duration | 5 to 1800 s inclusive | that fight is `rejected` (`bad_duration`) |
| `started_at` | within the last 30 days (`too_old`); `started_at` and `ended_at` no more than 5 minutes ahead (`in_future`) | that fight is `rejected` |
| Numbers (`damage`, `hits`, `max_hit`, `healing`) | whole, finite, 0 to 2e9 | that fight is `rejected` (`bad_number`) |

Also refused per fight: a duplicate `client_fight_id` in the body, a duplicate combatant name, and a fight where no
combatant did damage (`no_damage`).

**Strictness.** The schema string must match exactly (400 `bad_schema`), and an unknown top-level key is refused (400
`unknown_key`, naming the key). Keys inside a fight, combatant or healer that are not listed are ignored and never
stored: the server rebuilds each record from the fields above. Whole-body faults are 400s; a fault inside one fight
rejects only that fight, and the others in the body still go through.

### Response

```json
{ "accepted": [ { "client_fight_id": "f-1", "status": "merged", "encounter_id": "<uuid>" },
                { "client_fight_id": "f-2", "status": "unknown_boss", "encounter_id": null, "reason": "no_match" },
                { "client_fight_id": "f-3", "status": "rejected", "encounter_id": null, "reason": "too_old" } ] }
```

`status` is `merged`, `unknown_boss` or `rejected`. The HTTP status is 200 even when every fight is refused: the list
says which. `unknown_boss` reasons: `no_match` (the name maps to no boss), `uncurated` (the boss is known but not
tracked). `rejected` reasons are the validation codes above, plus `not_recorded` and `error` (a database failure; safe
to resend).

### Status codes

| Code | Meaning |
|---|---|
| 200 | processed; read `accepted` |
| 400 | `bad_json`, `bad_body`, `bad_schema`, `unknown_key`, `bad_client`, `bad_uploader`, `bad_fights`, `too_many_fights` |
| 401 | no, bad or revoked session token |
| 403 | `guest_scope` (guest link), `pipe_scope` (hub or player session), `character_not_yours` (the uploader is not one of the caller's characters) |
| 413 | body over 256 KB |
| 429 | over budget; `Retry-After` is set |
| 503 | `pipe_off` (kill switch), `lookup_failed` / `service unavailable` (retry; `retry: true`) |

### How a fight is recorded

- **Boss mapping** is the agent upload's own mapping, not a second one: `findBossFromName` (the curated `bosses.json`
  match) gives a curated id if there is one, then `_resolveBossForPersist` tries the candidate `bosses_local` keys and an
  exact, unambiguous catalog name match. The one difference: `registerNew` is **off**. A pipe client can never create a
  `bosses_local` row; a name the catalog does not know is `unknown_boss`.
- **Recording** is `recordParse` with `source = 'pipe_v1'`, `contributorCharacter = uploader_character`,
  `uploadedByDiscordId` = the session's account. `agent_version` is left null. The client name and version, the
  `client_fight_id` and the claimed `killed` value are stored inside the contribution's `raw_parse` JSON
  (`client`, `clientFightId`, `killed`, `source`). `find_or_create_encounter` finds the encounter by boss and start time
  (+/-30 min window), so a pipe fight lands on the same encounter as our agent's upload of the same kill.
- **Pets** fold into their owner's row (as the agent does); a pet with no owner is dropped.
- **What it does not do**: no Discord card, no board timer, no kill or lockout, no `ended_at` stamp. A client cannot
  confirm a kill. `recordParse`'s own checks still apply (the 1800 s cap, and the plausibility ceilings in
  `utils/parsePlausibility.js`: a row over the ceiling is held out of the merge and listed in `raw_parse.flags`).

### Idempotency and precedence

- **Resending a fight does not double-count.** `contributions` has a unique index on `(encounter_id, source,
  contributor_character)` and `recordContribution` upserts on it, so a resend (same boss, same start time, same
  `uploader_character`) rewrites the same row in place and `merge_encounter_players` rebuilds from it. `client_fight_id`
  is recorded but is not the key; the key is the encounter plus the uploader character. Two different fight ids that
  resolve to one encounter from one uploader character therefore also overwrite each other: the latest wins.
- **Precedence: there is none in the database today, and v1 does not add one.** `merge_encounter_players` keeps the
  **maximum damage per player across all contributions, whatever their `source`**. Our agent's data does not "win"; the
  larger number does. A pipe client reporting a higher number for a player replaces ours in the merged view. What
  limits that today is the plausibility ceiling, and the fact that the uploader character must be the caller's own.
  If the guild lead wants agent data to win, that is a change to the merge function (rank `local_agent_v1` above
  `pipe_v1` per player, `pipe_v1` only filling players the agent rows lack), applied as a migration; it is not in this
  change. See section 7.

## 3. GET — merged fights back, gated by contribution

`GET /api/agent/pipe/v1/fights?since=<ISO>&limit=<1-50>` (`limit` defaults to 20 and is clamped; a bad `since` is 400
`bad_since`).

1. **The caller's characters** are the `characters` rows linked to the session's Discord account (and its merged
   household accounts).
2. **The window** is the last `pipe_window_days` days (default 14).
3. `present` = encounters in the window whose merged players include one of those characters.
4. `contributed` = how many of those have a contribution uploaded by this account, **from any source** (our agent,
   `pipe_v1`, a paste).
5. `ratio = contributed / present`; when `present = 0` the ratio is 1.
6. **Grace**: if the account's first contribution of any kind is younger than `pipe_grace_days` (default 7), or it has
   none yet, the read is allowed whatever the ratio.
7. **Gate**: `ratio < pipe_min_contribution` (default 0.5) and not in grace answers
   `403 { "error": "contribute_more", "contribution": { ratio, present, contributed, required, window_days } }`.
8. Otherwise 200:

```json
{ "contribution": { "ratio": 0.75, "present": 8, "contributed": 6, "required": 0.5, "window_days": 14 },
  "fights": [ { "encounter_id": "<uuid>", "target": "Lady Vox", "zone_short": "tacvi",
                "started_at": "<ISO>", "duration": 180, "killed": true, "uploaders": 3,
                "players": [ { "name": "<name>", "damage": 123456, "class": "Rogue" } ] } ] }
```

`fights` are the merged encounters the caller's characters were in, newest first, `started_at > since`. `killed` is
`true` once any agent confirmed the death, otherwise `null`. **Healing is not served in v1** (the merged table holds
damage only).

**Privacy.** The answer carries counts and game data only: no Discord id, no account, and no statement of who uploaded
what. `uploaders` is the number of distinct contributors. Characters with `exclude_from_stats` are left out of
`players`. A stored name is returned as the guild already shows it.

If a read fails inside the bot the answer is a retryable 503, never an empty list: a failed lookup must not read as
"present = 0", which would pass the gate.

## 4. Both routes

- **Sessions: home-guild member sessions only.** A guest session is refused by the guest allowlist (403
  `guest_scope`); a hub or player session gets 403 `pipe_scope` from `requireAgentAuth` (`PIPE_ROUTES`, checked ahead of
  the generic hub answer) and again inside the handler. Reason: `encounters`, `contributions` and `encounter_players`
  are not guild-scoped for hub data yet. `TODO(GUILD_RLS)` in `utils/mimicLink.js` and in the pipe block in `index.js`
  marks where to open this once they are.
- **Dark until switched on** (2026-11-29): both routes answer 503 `pipe_off` until tuning key `flag_pipe_on = 1`, and a
  failed tuning read also leaves them off. Reason: `merge_encounter_players` keeps the highest figure per player from any
  source, so a client's numbers can outrank our agent's until source precedence lands (section 7). Turn it on for a test,
  off again after.
- **Server-side kill switch**: tuning key `flag_pipe_off = 1` (the 60 s tuning map, `/admin/overlays`) answers 503
  `{ "error": "pipe_off" }` with `Retry-After: 300`, **before** the budget and before auth. Unlike `flag_agent_kill`,
  which a well-behaved agent honours on its own, this is enforced by the server: a client that ignores it still gets
  nothing. Clearing the key restores service within 60 s.
- **Budgets** (per session, 60 s window, same tuning map): `pipe_fights_post` 30/min and `pipe_fights_get` 60/min.
  They are **enforced** (a real 429 with `Retry-After`) from the first request; no `budget_enforce_*` flag is needed.
  `budget_<kind>_per_min` overrides (0 = unlimited) and `flag_disable_budgets` kills the feature, as for every kind.
- **Tuning keys**: `flag_pipe_on` (required), `flag_pipe_off`, `pipe_window_days` (14, clamped 1-90), `pipe_grace_days` (7), `pipe_min_contribution`
  (0.5, clamped 0-1), the two budget keys.
- **Logging**: an expected refusal is one `console.log` line per account and reason per 10 minutes, never a
  `console.warn` or `console.error` (every stderr line is a bug; `docs/ERROR-LEDGER.md`). A failed database write is
  the one place a warning is allowed.

## 5. Security notes

- **Token handling a client must follow.** The token is the account: store it as a credential (OS keychain or a file
  readable only by the user), send it only in `Authorization: Bearer` over HTTPS, never in a URL or a log line, never
  ship it inside an app build, and on a 401 stop and ask the person to link again. A person revokes it from the
  Mimic/website session list. Tokens are hashed at rest and expire after 90 idle days.
- **Nothing the client sends is trusted for identity.** The account comes from the token. `uploader_character` must be
  a character the account owns (403 `character_not_yours`), because it is the key of the contribution row.
- **Nothing the client sends is stored raw.** The body is rebuilt field by field from a closed set; names and ids are
  matched against strict patterns; there are no blobs, no free text beyond a target name, and no HTML anywhere.
- **No blobs in v1**: no screenshots, no log excerpts, no file attachments, no per-hit event lists.
- **Boss rows are not client-writable** (`registerNew` off), and a pipe fight cannot move a timer, stamp a kill, post to
  Discord or touch a lockout.
- **The kill switch and the budgets are server-side**, so a buggy or hostile client is stopped without a client update.
- **Reads leak counts, not people** (section 3). The gate is the reason the read exists at all: a client that does not
  give does not get.

## 6. What is NOT in v1

- Hub and player sessions (needs guild-scoped data: `GUILD_RLS`).
- Blobs of any kind, and any per-event or per-hit detail (timelines, deaths, defenders, damage shields, healing detail
  beyond a total per healer).
- Other data types: chat, buffs, who, loot, rosters, lockouts, kills. A pipe client cannot send a kill.
- Healing in the read (the merged table has none).
- A batch larger than 25 fights, or a single fight over 30 minutes.
- Any change to the merge function (see precedence above).

## 7. Open points for the guild lead

1. **Precedence.** Today a larger pipe number beats our agent's. Recommended: before opening this to a client, change
   `merge_encounter_players` so `pipe_v1` rows never outrank a `local_agent_v1` row for the same player (a migration
   that redefines a function containing `DELETE`: hand it over as an SQL Editor paste, per CLAUDE.md).
2. **`character_not_yours` is strict.** It uses the same "may act as" test as the agent's other uploads (the character is
   linked to the household, or the household has uploaded as it). A brand-new, unlinked alt is refused until it is
   linked or has uploaded once.
3. **Defaults** (14-day window, 0.5 minimum, 7-day grace, 30/60 a minute) are first guesses.

## 8. Deployment note (self-host wizard, `DESIGN-selfhost-wizard.md` section 3)

The read costs egress: up to 1,000 `encounter_players` rows plus a few small reads per call, 60 calls a minute at most
per session. A self-hosted guild on its own database pays nothing extra; a hosted guild pays the Supabase egress rate.
The window, the grace and the minimum are tuning keys, not code, so a guild sets its own.
