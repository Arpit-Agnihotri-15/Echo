# ECHO — every run leaves a ghost

A daily, turn-based, asynchronous puzzle for Reddit, built on **Devvit Web** (React + Hono server + Redis + scheduler).
You solve a room with the help of *ghosts*: replays of other Redditors and of your own earlier attempts.
Ghosts can hold doors open or stand on the wrong plate. Your best run becomes a ghost for the next player.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | install dependencies (Node 22+/24 per `.nvmrc`) |
| `npm run test:unit` | 33 tests: simulation, traps, attribution, scoring, room validation, determinism |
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
- `src/shared/rooms/room-00N.json` — rooms 1-5 (ASCII + links + archive echoes + par). Spike link format: `"trapLinks": {"^": "1"}` (spike symbol -> trap plate).
- Scheduler `daily-room` (00:05 UTC), install trigger, and moderator menu: create room, hide ghost, reset ghost pool.
- Archive echoes are labelled "Archive echo" everywhere; no fake players or fake crowd numbers.

## Privacy

Stores only Reddit user id, display name and game data (ghost move strings, scores, streaks). No emails, no free text, no third-party analytics.
Players can toggle "Anonymous echo" (shown as "A Redditor").

## Known gaps (see PRD cut list)

Rooms 6-9, weekly leaderboard, rank flair, archive screen and posting the share text as a comment are not built; the share button copies the text to the clipboard.

Licensed BSD-3-Clause (see LICENSE).
