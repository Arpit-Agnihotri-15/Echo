/* Room solver / validator. Run: npm run rooms:check  (writes par into the room JSON when --write is passed) */
import { readFileSync, writeFileSync } from 'node:fs';
import { ROOMS } from '../src/shared/rooms';
import {
  simulate,
  solveWithGhosts,
  toTrajectory,
  findTile,
} from '../src/shared/sim';
import type { Move } from '../src/shared/types';

const write = process.argv.includes('--write');
let failed = false;
for (const room of ROOMS) {
  const solo = solveWithGhosts(room, []);
  const perfect = room.archive
    .filter((a) => a.label.startsWith('Perfect'))
    .map((a) => toTrajectory(room, a.moves));
  const withArchive = solveWithGhosts(room, perfect);
  const traitors = room.archive.filter((a) => a.label.startsWith('Trap'));
  const ok = solo === null && withArchive !== null;
  if (!ok) failed = true;
  console.log(
    `#${room.id} ${room.name.padEnd(14)} size=${room.grid[0]!.length}x${room.grid.length} solo=${solo === null ? 'impossible' : solo.length} ` +
      `par=${withArchive?.length ?? 'UNSOLVABLE'} traitors=${traitors.length} S=${JSON.stringify(findTile(room, 'S'))}`
  );
  for (const t of traitors) {
    const r = simulate(room, (withArchive ?? '').split('') as Move[], [
      ...perfect,
      toTrajectory(room, t.moves),
    ]);
    console.log(`   traitor run -> ${r.outcome}`);
  }
  if (write && withArchive) {
    const path = new URL(
      `../src/shared/rooms/room-${String(room.id).padStart(3, '0')}.json`,
      import.meta.url
    );
    const json = JSON.parse(readFileSync(path, 'utf8'));
    json.par = withArchive.length;
    writeFileSync(path, JSON.stringify(json, null, 2) + '\n');
  }
}
process.exit(failed ? 1 : 0);
