import { describe, expect, it } from 'vitest';
import { ROOMS, roomById } from '../src/shared/rooms';
import {
  parseMoves,
  simulate,
  solveWithGhosts,
  toTrajectory,
} from '../src/shared/sim';
import type { Move, Room } from '../src/shared/types';

const mv = (s: string) => s.split('') as Move[];
const room1 = roomById(1);

describe('simulation', () => {
  it('room 1 is impossible solo and escapes in 7 with a ghost', () => {
    expect(solveWithGhosts(room1, [])).toBeNull();
    const ghost = toTrajectory(room1, 'DR..........');
    const r = simulate(room1, mv('RRDRRRR'), [ghost]);
    expect(r.outcome).toBe('escaped');
    expect(r.steps).toBe(7);
    expect(r.events).toEqual([{ t: 4, type: 'assist', ghostIndex: 0 }]);
  });

  it('bumping a wall or closed door becomes a wait and costs a step', () => {
    const r = simulate(room1, mv('UL'), []);
    expect(r.effective).toBe('..');
    expect(r.steps).toBe(2);
    expect(r.outcome).toBe('timeout');
  });

  it('closed door blocks: walking into A without a ghost bumps', () => {
    const r = simulate(room1, mv('RRDR'), []);
    expect(r.effective).toBe('RRD.');
  });

  it('plate occupancy is delayed one tick (stepping on plate then door is not enough)', () => {
    const room = roomById(2);
    // stand on a then walk right: door A is 2 tiles from a so this must bump
    const r = simulate(room, mv('UR' + 'RRR'), []);
    expect(r.effective.endsWith('.')).toBe(true);
  });

  it('door opens only while the ghost is still on the plate', () => {
    const early = toTrajectory(room1, 'DR'); // vanishes after step 2
    const r = simulate(room1, mv('RRDRRRR'), [early]);
    expect(r.effective).not.toBe('RRDRRRR');
    expect(r.outcome).not.toBe('escaped');
  });

  it('hold & finish ends the run as a timeout with the moves so far', () => {
    const r = simulate(room1, mv('DR'), []);
    expect(r.outcome).toBe('timeout');
    expect(r.steps).toBe(2);
  });

  it('times out at the step limit', () => {
    const r = simulate(room1, Array(80).fill('.') as Move[], []);
    expect(r.steps).toBe(60);
    expect(r.outcome).toBe('timeout');
  });

  it('effective moves reproduce the player path as a ghost trajectory', () => {
    const ghost = toTrajectory(room1, 'DR..........');
    const r = simulate(room1, mv('RRDRRRR'), [ghost]);
    const t = toTrajectory(room1, r.effective);
    expect(t).toEqual(r.path);
  });

  it('parseMoves rejects junk and over-long input', () => {
    expect(parseMoves('UDLR.')).toHaveLength(5);
    expect(parseMoves('UDX')).toBeNull();
    expect(parseMoves('R'.repeat(61))).toBeNull();
  });
});

describe('traps and attribution', () => {
  const room3 = roomById(3);
  const hold = toTrajectory(room3, 'UR......');
  const traitor = toTrajectory(room3, 'DR........');
  const slow = toTrajectory(room3, '..UR.....');

  it('single hold ghost gives an assist and escapes at par', () => {
    const r = simulate(room3, mv('RRRRRR'), [hold]);
    expect(r.outcome).toBe('escaped');
    expect(r.steps).toBe(room3.par);
    expect(r.events.map((e) => e.type)).toEqual(['assist']);
  });

  it('a sole trap-plate ghost earns the betrayal and kills', () => {
    const r = simulate(room3, mv('RRRRRR'), [hold, traitor]);
    expect(r.outcome).toBe('dead');
    expect(r.events).toContainEqual({ t: 4, type: 'betray', ghostIndex: 1 });
  });

  it('two ghosts on the same trap plate: nobody is solely responsible', () => {
    const r = simulate(room3, mv('RRRRRR'), [hold, traitor, traitor]);
    expect(r.outcome).toBe('dead');
    expect(r.events.some((e) => e.type === 'betray')).toBe(false);
  });

  it('two ghosts on the same hold plate: neither is necessary', () => {
    const r = simulate(room3, mv('RRRRRR'), [hold, hold]);
    expect(r.outcome).toBe('escaped');
    expect(r.events.some((e) => e.type === 'assist')).toBe(false);
  });

  it('spikes are harmless when no one is on the trap plate', () => {
    const r = simulate(room3, mv('RRRRRR'), [hold, slow]);
    expect(r.outcome).toBe('escaped');
  });
});

describe('rooms', () => {
  for (const room of ROOMS) {
    it(`room ${room.id} "${room.name}" validates`, () => {
      const g = room.grid;
      expect(new Set(g.map((r) => r.length)).size).toBe(1);
      const flat = g.join('');
      expect(flat.split('S').length - 1).toBe(1);
      expect(flat.split('E').length - 1).toBe(1);
      for (const [door, plate] of Object.entries(room.links)) {
        expect(flat).toContain(door);
        expect(flat).toContain(plate);
      }
      for (const [spike, plate] of Object.entries(room.trapLinks)) {
        expect(flat).toContain(spike);
        expect(flat).toContain(plate);
      }
    });

    it(`room ${room.id} is solo-impossible, solvable with archive, par matches`, () => {
      const perfect = room.archive
        .filter((a) => a.label.startsWith('Perfect'))
        .map((a) => toTrajectory(room, a.moves));
      expect(solveWithGhosts(room, [])).toBeNull();
      expect(solveWithGhosts(room, perfect)?.length).toBe(room.par);
    });
  }
});

describe('determinism (property test)', () => {
  const rand = (seed: number) => () =>
    (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  it('replaying effective moves with the same ghosts reproduces the same result', () => {
    const rnd = rand(42);
    for (const room of ROOMS as Room[]) {
      const ghosts = room.archive
        .map((a) => toTrajectory(room, a.moves))
        .slice(0, 3);
      for (let i = 0; i < 200; i++) {
        const len = 1 + Math.floor(rnd() * 40);
        const intended = Array.from(
          { length: len },
          () => 'UDLR.'[Math.floor(rnd() * 5)] as Move
        );
        const a = simulate(room, intended, ghosts);
        const b = simulate(room, a.effective.split('') as Move[], ghosts);
        expect(b.outcome).toBe(a.outcome);
        expect(b.steps).toBe(a.steps);
        expect(b.effective).toBe(a.effective);
      }
    }
  });
});
