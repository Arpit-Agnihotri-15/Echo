# Echo rooms

Legend: `S` start, `E` exit, `#` wall, `A-D` doors, `a-d` plates (a door is open while its
plate is occupied by the player or any echo, taking effect one tick later), `1-4` coral trap
plates, `^ *` spikes (armed while their trap plate is occupied; entering or standing on an armed
spike kills). Echoes ignore walls and replay their recorded moves; after their last move they vanish.

`npm run rooms:check` proves each room is impossible solo, solvable with its `Perfect` archive
echoes, and that every `Trap` echo kills the par run. `par` is written into the JSON by `--write`.

| # | Name | Par | Idea |
|---|------|-----|------|
| 1 | First Light | 7 | One door, one plate. |
| 2 | Two Locks | 8 | Two doors, two plates. |
| 3 | Don't Linger | 6 | First trap plate. |
| 4 | Crossed Wires | 8 | Each plate opens the other door. |
| 5 | The Relay | 11 | Hand the door from one echo to the next. |
| 6 | Narrow Escape | 11 | The echo crosses a trap plate on its way, so one step of timing decides life or death. |
| 7 | Trap Garden | 9 | Two independent trap plates and spikes; pick echoes that never loiter on them. |
| 8 | The Long Wait | 27 | The plate is a 24-step walk away; the echo must make the whole trip. |
| 9 | Crowded Crypt | 12 | Friday boss. Three doors in a chain, each plate behind the previous door: three echoes needed, no two suffice. |

## Archive echo labels

- `Perfect ...` echoes are the helpers used to compute par. At least one per room.
- `Slow ...` echoes help, but late.
- `Trap ...` echoes stand on a coral plate and betray the par run.

Every archive echo is a path a real player could have walked (with the other `Perfect` echoes
helping). `tests/rooms.test.ts` checks this, so no archive echo walks through a wall.

## Adding a room

1. Add `room-0NN.json` (width up to 13, height up to 7) with `par: 0`.
2. Register it in `src/shared/rooms.ts`.
3. `npm run rooms:check -- --write`, then `npm run test:unit`.
