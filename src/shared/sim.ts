import { CONFIG } from './config';
import type { Move, Pos, Room, SimEvent, SimResult, Trajectory } from './types';

export const DIRS: Record<Exclude<Move, '.'>, Pos> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

export const isMove = (c: string): c is Move =>
  'UDLR.'.includes(c) && c.length === 1;

const tileAt = (room: Room, p: Pos): string => room.grid[p.y]?.[p.x] ?? '#';
const isDoor = (ch: string) => ch >= 'A' && ch <= 'D';

export const findTile = (room: Room, ch: string): Pos => {
  for (let y = 0; y < room.grid.length; y++) {
    const x = room.grid[y]!.indexOf(ch);
    if (x >= 0) return { x, y };
  }
  throw new Error(`Room ${room.id} has no '${ch}' tile`);
};

export const roomSize = (room: Room) => ({
  w: room.grid[0]!.length,
  h: room.grid.length,
});

/** Positions after each step, index 0 = start. Walls are ignored: ghosts are echoes. */
export function toTrajectory(room: Room, effective: string): Trajectory {
  let p = findTile(room, 'S');
  const out: Trajectory = [p];
  for (const c of effective) {
    if (c !== '.' && c in DIRS) {
      const d = DIRS[c as Exclude<Move, '.'>];
      p = { x: p.x + d.x, y: p.y + d.y };
    }
    out.push(p);
  }
  return out;
}

const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y;

type Occupant = { pos: Pos; ghost: number }; // ghost = -1 for the player

function occupantsAt(player: Pos, ghosts: Trajectory[], t: number): Occupant[] {
  const out: Occupant[] = [{ pos: player, ghost: -1 }];
  ghosts.forEach((g, i) => {
    const p = g[t];
    if (p) out.push({ pos: p, ghost: i });
  });
  return out;
}

const plateOccupants = (room: Room, occ: Occupant[], plate: string) =>
  occ.filter((o) => tileAt(room, o.pos) === plate);

/** Is there a plate for door `door` occupied in `occ`? */
function doorOpen(room: Room, door: string, occ: Occupant[]): boolean {
  const plate = room.links[door];
  return plate ? plateOccupants(room, occ, plate).length > 0 : false;
}

function spikeArmed(room: Room, spike: string, occ: Occupant[]): boolean {
  const plate = room.trapLinks[spike];
  return plate ? plateOccupants(room, occ, plate).length > 0 : false;
}

/**
 * Pure, deterministic simulation. Shared by client and server (PRD 4.3 / 8.3).
 * Plate occupancy for step t is taken from the end of step t-1.
 */
export function simulate(
  room: Room,
  intended: Move[],
  ghosts: Trajectory[]
): SimResult {
  const exit = findTile(room, 'E');
  const limit = Math.min(room.maxSteps, CONFIG.maxSteps);
  let pos = findTile(room, 'S');
  let occPrev = occupantsAt(pos, ghosts, 0);
  const path: Pos[] = [pos];
  const events: SimEvent[] = [];
  const seen = new Set<string>();
  let effective = '';

  const push = (e: SimEvent) => {
    const key = `${e.type}:${e.ghostIndex}`;
    if (!seen.has(key)) {
      seen.add(key);
      events.push(e);
    }
  };

  const total = Math.min(intended.length, limit);
  for (let t = 1; t <= total; t++) {
    // 2. player moves (bump => wait)
    const mv = intended[t - 1]!;
    let next = pos;
    let moved = false;
    if (mv !== '.') {
      const d = DIRS[mv];
      const cand = { x: pos.x + d.x, y: pos.y + d.y };
      const ch = tileAt(room, cand);
      const blocked =
        ch === '#' || (isDoor(ch) && !doorOpen(room, ch, occPrev));
      if (!blocked) {
        next = cand;
        moved = true;
      }
    }
    effective += moved ? mv : '.';

    // assist: entering a door while exactly one ghost is the only occupant of its plate
    const enteredCh = tileAt(room, next);
    if (moved && isDoor(enteredCh) && !same(next, pos)) {
      const plate = room.links[enteredCh];
      if (plate) {
        const on = plateOccupants(room, occPrev, plate);
        if (on.length === 1 && on[0]!.ghost >= 0) {
          push({ t, type: 'assist', ghostIndex: on[0]!.ghost });
        }
      }
    }

    pos = next;
    path.push(pos);

    // 3-4. ghosts advance, recompute occupancy
    const occNow = occupantsAt(pos, ghosts, t);

    // 5. outcome
    if (same(pos, exit)) {
      return { outcome: 'escaped', steps: t, effective, path, events };
    }
    if (
      room.trapLinks[enteredCh] !== undefined &&
      spikeArmed(room, enteredCh, occPrev)
    ) {
      const plate = room.trapLinks[enteredCh]!;
      const on = plateOccupants(room, occPrev, plate);
      if (on.length === 1 && on[0]!.ghost >= 0) {
        push({ t, type: 'betray', ghostIndex: on[0]!.ghost });
      }
      return { outcome: 'dead', steps: t, effective, path, events };
    }
    occPrev = occNow;
  }
  return { outcome: 'timeout', steps: total, effective, path, events };
}

/** Parse a move string, rejecting anything that is not U/D/L/R/. */
export function parseMoves(s: string, max = CONFIG.maxSteps): Move[] | null {
  if (typeof s !== 'string' || s.length > max) return null;
  const out: Move[] = [];
  for (const c of s) {
    if (!isMove(c)) return null;
    out.push(c);
  }
  return out;
}

/** Shortest escape (BFS over (x, y, t)) given fixed ghosts. Returns moves or null. */
export function solveWithGhosts(
  room: Room,
  ghosts: Trajectory[]
): string | null {
  const start = findTile(room, 'S');
  const limit = Math.min(room.maxSteps, CONFIG.maxSteps);
  type Node = { pos: Pos; moves: string };
  let frontier: Node[] = [{ pos: start, moves: '' }];
  const visited = new Set<string>([`${start.x},${start.y},0`]);
  const letters: Move[] = ['U', 'D', 'L', 'R', '.'];
  for (let t = 1; t <= limit; t++) {
    const nextFrontier: Node[] = [];
    for (const n of frontier) {
      for (const m of letters) {
        // Re-simulate the single step so rules stay in one place.
        const r = simulate(room, [...(n.moves.split('') as Move[]), m], ghosts);
        const eff = r.path[r.path.length - 1]!;
        if (r.outcome === 'escaped') return n.moves + m;
        if (r.outcome === 'dead') continue;
        const key = `${eff.x},${eff.y},${t}`;
        if (visited.has(key)) continue;
        visited.add(key);
        nextFrontier.push({ pos: eff, moves: n.moves + m });
      }
    }
    frontier = nextFrontier;
    if (!frontier.length) return null;
  }
  return null;
}
