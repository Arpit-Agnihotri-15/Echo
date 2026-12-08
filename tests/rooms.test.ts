import { describe, expect, it } from 'vitest';
import {
  BOSS_ROOM,
  REGULAR_ROOMS,
  ROOMS,
  bossHeadline,
  roomById,
  roomForDate,
} from '../src/shared/rooms';
import { simulate, solveWithGhosts, toTrajectory } from '../src/shared/sim';
import type { Move, Room } from '../src/shared/types';

const moves = (s: string) => s.split('') as Move[];
const perfect = (room: Room) =>
  room.archive.filter((a) => a.label.startsWith('Perfect'));
const trapGhosts = (room: Room) =>
  room.archive.filter((a) => a.label.startsWith('Trap'));
const trimDots = (s: string) => s.replace(/\.+$/, '');

describe('room set', () => {
  it('contains the nine planned rooms with unique ids 1..9', () => {
    expect(ROOMS.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(roomById(9).name).toBe('Crowded Crypt');
  });

  it('has exactly one boss room (room 9)', () => {
    expect(ROOMS.filter((r) => r.boss).map((r) => r.id)).toEqual([9]);
    expect(BOSS_ROOM.id).toBe(9);
    expect(REGULAR_ROOMS).toHaveLength(8);
  });

  it('fits every room within the step limit with room to spare', () => {
    for (const room of ROOMS) {
      expect(room.par).toBeGreaterThan(0);
      expect(room.par).toBeLessThanOrEqual(room.maxSteps - 10);
    }
  });

  it('keeps boards small enough for a phone', () => {
    for (const room of ROOMS) {
      expect(room.grid[0]!.length).toBeLessThanOrEqual(13);
      expect(room.grid.length).toBeLessThanOrEqual(7);
    }
  });
});

describe('archive echoes are honest', () => {
  for (const room of ROOMS) {
    it(`room ${room.id}: every archive echo can really be walked`, () => {
      const helpers = perfect(room).map((a) => toTrajectory(room, a.moves));
      for (const a of room.archive) {
        // Helpers are the other Perfect echoes (a ghost never helps itself).
        const others = perfect(room)
          .filter((p) => p !== a)
          .map((p) => toTrajectory(room, p.moves));
        const r = simulate(room, moves(a.moves), others);
        expect(r.outcome).not.toBe('dead');
        expect(r.effective.slice(0, trimDots(a.moves).length)).toBe(
          trimDots(a.moves)
        );
      }
      expect(helpers.length).toBeGreaterThan(0);
    });
  }
});

describe('traps and betrayal in the new rooms', () => {
  for (const id of [6, 7, 9]) {
    const room = roomById(id);
    it(`room ${id}: every trap echo kills the par run`, () => {
      const good = perfect(room).map((a) => toTrajectory(room, a.moves));
      const solution = solveWithGhosts(room, good)!;
      expect(trapGhosts(room).length).toBeGreaterThan(0);
      for (const t of trapGhosts(room)) {
        const r = simulate(room, moves(solution), [
          ...good,
          toTrajectory(room, t.moves),
        ]);
        expect(r.outcome).toBe('dead');
        expect(r.events.some((e) => e.type === 'betray')).toBe(true);
      }
    });
  }

  it('room 7 has two independent trap plates', () => {
    const room = roomById(7);
    expect(Object.keys(room.trapLinks)).toHaveLength(2);
    expect(trapGhosts(room)).toHaveLength(2);
  });
});

describe('room 6 "Narrow Escape" timing', () => {
  const room = roomById(6);
  const good = perfect(room).map((a) => toTrajectory(room, a.moves));
  it('rushing straight to the door gets you killed', () => {
    // 2 down, 5 along the corridor then the spike on step 7, as fast as possible.
    const rush = 'DD' + 'RRRRR' + 'RRRR';
    expect(simulate(room, moves(rush), good).outcome).toBe('dead');
  });
  it('waiting one step at the right moment escapes at par', () => {
    const r = simulate(room, moves(solveWithGhosts(room, good)!), good);
    expect(r.outcome).toBe('escaped');
    expect(r.steps).toBe(room.par);
  });
});

describe('room 8 "The Long Wait"', () => {
  const room = roomById(8);
  it('needs a long recording: the echo walks over 20 steps', () => {
    const walk = trimDots(perfect(room)[0]!.moves);
    expect(walk.length).toBeGreaterThanOrEqual(20);
    expect(room.par).toBeGreaterThan(walk.length);
  });
});

describe('room 9 "Crowded Crypt" (Friday boss)', () => {
  const room = roomById(9);
  const trajs = perfect(room).map((a) => toTrajectory(room, a.moves));

  it('has three Perfect echoes and a par run that uses all three', () => {
    expect(trajs).toHaveLength(3);
    const r = simulate(room, moves(solveWithGhosts(room, trajs)!), trajs);
    expect(r.outcome).toBe('escaped');
    expect(new Set(r.events.map((e) => e.ghostIndex))).toEqual(
      new Set([0, 1, 2])
    );
  });

  it('cannot be escaped with only two of the three echoes', () => {
    for (let skip = 0; skip < 3; skip++) {
      const two = trajs.filter((_, i) => i !== skip);
      expect(solveWithGhosts(room, two)).toBeNull();
    }
  });

  it('needs no more echoes than the lineup allows', () => {
    expect(trajs.length).toBeLessThanOrEqual(3);
  });
});

describe('weekly schedule', () => {
  const day = (iso: string) => new Date(`${iso}T00:05:00Z`);

  it('puts the boss room on every Friday and never on other days', () => {
    // 2026-12-04 is a Friday.
    expect(roomForDate(day('2026-12-04')).id).toBe(9);
    expect(roomForDate(day('2026-12-11')).id).toBe(9);
    expect(roomForDate(day('2026-12-05')).id).not.toBe(9);
    expect(roomForDate(day('2026-12-03')).id).not.toBe(9);
  });

  it('has exactly one boss day in any seven days', () => {
    for (let start = 0; start < 60; start++) {
      let bosses = 0;
      for (let i = 0; i < 7; i++) {
        const d = new Date(Date.UTC(2026, 0, 1 + start + i, 0, 5));
        if (roomForDate(d).boss) bosses++;
      }
      expect(bosses).toBe(1);
    }
  });

  it('visits every regular room, in order, skipping Fridays', () => {
    const seen: number[] = [];
    for (let i = 0; i < 16; i++) {
      const d = new Date(Date.UTC(2026, 11, 7 + i, 0, 5));
      const r = roomForDate(d);
      if (!r.boss) seen.push(r.id);
    }
    expect(new Set(seen)).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8]));
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]).toBe((seen[i - 1]! % 8) + 1);
    }
  });

  it('picks the same room for the same date at any time of day', () => {
    expect(roomForDate(new Date('2026-12-08T00:00:00Z')).id).toBe(
      roomForDate(new Date('2026-12-08T23:59:59Z')).id
    );
  });
});

describe('boss headline', () => {
  it('only appears for the boss room and counts escapes', () => {
    expect(bossHeadline(roomById(1), 5)).toBeNull();
    expect(bossHeadline(BOSS_ROOM, 0)).toContain('0 echoes');
    expect(bossHeadline(BOSS_ROOM, 1)).toContain('1 echo has');
    expect(bossHeadline(BOSS_ROOM, 12)).toContain('12 echoes');
  });
});
