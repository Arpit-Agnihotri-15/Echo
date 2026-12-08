# ECHO — every run leaves a ghost

A daily, turn-based, asynchronous puzzle for Reddit, built on **Devvit Web** (React + Hono server + Redis + scheduler).
You solve a room with the help of *ghosts*: replays of other Redditors and of your own earlier attempts.
Ghosts can hold doors open or stand on the wrong plate. Your best run becomes a ghost for the next player.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | install dependencies (Node 22+/24 per `.nvmrc`) |
| `npm run test:unit` | 112 tests: simulation, traps, attribution, scoring, all nine rooms, weekly schedule, determinism, server routes against an in-memory Redis (attempt limits, duplicates, isolation, streaks, moderation, sharing) |
| `npm run rooms:check` | solver: proves each room is solo-impossible and prints par |
| `npm run test:types` | TypeScript build of client, server, shared |
| `npm run lint` | ESLint |
| `npm run build` | build client + server into `dist/` |
| `npm run dev` | `devvit playtest` on your test subreddit |
| `npm run deploy` | types + lint + tests + `devvit upload` |
| `npm run launch` | deploy + `devvit publish` |

## How it fits the PRD

- `src/shared/sim.ts` — one deterministic simulation used by client **and** server (PRD 4.3, 8.3).
- `src/server/routes/api.ts` — `/api/init`, `/run` (re-simulates every run), `/finish`, `/leaderboard`, `/settings`, `/event`, `/preview`.
- `src/server/core/ghosts.ts` — candidate pool (2 reliable, 2 fresh, fastest, fallen, wildcard, archive) per PRD 8.7.
- `src/shared/rooms/room-00N.json` — rooms 1-9 (ASCII + links + archive echoes + par). Spike link format: `"trapLinks": {"^": "1", "*": "2"}` (spike symbol -> trap plate). See `docs/ROOMS.md`.
- `src/shared/rooms.ts` — weekly rhythm: Friday is always the boss room (Room 9); other days walk rooms 1-8 in order. The room is a pure function of the UTC date.
- Scheduler `daily-room` (00:05 UTC), install trigger, and moderator menu: create room, create test room (any of the nine rooms, for playtesting), hide ghost (pick from a list), reset ghost pool (asks for confirmation). Daily posting is idempotent per UTC date: a repeated scheduler run, the install trigger or "Create Echo room now" will not create a second post for the same day (the menu item opens today's post instead).
- "Reset Echo ghost pool" restores a post's pool to its archive echoes. Players keep their own attempt records and ghosts, and a ghost removed by a reset is not re-published automatically.
- Archive echoes are labelled "Archive echo" everywhere; no fake players or fake crowd numbers.

## Privacy

Stores only Reddit user id, display name and game data (ghost move strings, scores, streaks). No emails, no free text, no third-party analytics.
Players can toggle "Anonymous echo" (shown as "A Redditor").

## Known gaps (see PRD cut list)

- **Haunt Meter:** every escape in the subreddit counts. Milestones (Quiet, Restless 25, Haunted 100, Poltergeist 250, Legion 500, Cursed 1000) set the community mood shown on the briefing screen.
- **Sharing:** "Copy result" copies a spoiler-safe line; "Post result as a comment" posts the same line as the player (needs the `SUBMIT_COMMENT` as-user permission in `devvit.json`; the text is rebuilt on the server from the stored result and a player can post it once per room).
- **Ghost pool:** the archive echoes a room needs (every `Perfect` one) are always offered, so a busy pool cannot hide them.

Still to build: weekly leaderboard, rank flair, archive screen. See `docs/PLAYTEST.md` for the real-account test plan.

Licensed BSD-3-Clause (see LICENSE).
