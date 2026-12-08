import type { Room } from './types';
import r1 from './rooms/room-001.json';
import r2 from './rooms/room-002.json';
import r3 from './rooms/room-003.json';
import r4 from './rooms/room-004.json';
import r5 from './rooms/room-005.json';
import r6 from './rooms/room-006.json';
import r7 from './rooms/room-007.json';
import r8 from './rooms/room-008.json';
import r9 from './rooms/room-009.json';

export const ROOMS: Room[] = [r1, r2, r3, r4, r5, r6, r7, r8, r9] as Room[];

export const roomById = (id: number): Room =>
  ROOMS.find((r) => r.id === id) ?? ROOMS[0]!;

/** Rooms that rotate Monday-Thursday and the weekend. */
export const REGULAR_ROOMS: Room[] = ROOMS.filter((r) => !r.boss);
/** The Friday boss room. */
export const BOSS_ROOM: Room = ROOMS.find((r) => r.boss) ?? ROOMS[0]!;

const MS_PER_DAY = 86_400_000;

/**
 * Weekly rhythm (UTC): every Friday is the boss room; every other day walks
 * through the regular rooms in order. Pure function of the date, so a retried
 * scheduler run can never pick a different room for the same day.
 */
export function roomForDate(date: Date): Room {
  if (date.getUTCDay() === 5) return BOSS_ROOM;
  const n = Math.floor(date.getTime() / MS_PER_DAY);
  // 1970-01-02 (day 1) was a Friday, so Fridays are the days with n % 7 === 1.
  const fridaysSoFar = n >= 1 ? Math.floor((n - 1) / 7) + 1 : 0;
  const idx = n - fridaysSoFar;
  const len = REGULAR_ROOMS.length;
  return REGULAR_ROOMS[((idx % len) + len) % len]!;
}

/** Community headline shown for boss rooms; null for ordinary days. */
export const bossHeadline = (room: Room, escapes: number): string | null =>
  room.boss
    ? `Friday boss: ${room.name}. It takes three echoes to get out, and ${escapes} ${escapes === 1 ? 'echo has' : 'echoes have'} escaped so far.`
    : null;
