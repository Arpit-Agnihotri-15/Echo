import type { Room } from './types';
import r1 from './rooms/room-001.json';
import r2 from './rooms/room-002.json';
import r3 from './rooms/room-003.json';
import r4 from './rooms/room-004.json';
import r5 from './rooms/room-005.json';

export const ROOMS: Room[] = [r1, r2, r3, r4, r5] as Room[];

export const roomById = (id: number): Room =>
  ROOMS.find((r) => r.id === id) ?? ROOMS[0]!;
/** Weekly rhythm is approximated by rotating through the ladder. */
export const roomForDay = (day: number): Room =>
  ROOMS[(day - 1 + ROOMS.length * 1000) % ROOMS.length]!;
