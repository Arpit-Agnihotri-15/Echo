import { redis } from '@devvit/web/server';
import { roomById, roomForDate } from '../../shared/rooms';
import { simulate } from '../../shared/sim';
import type { Move, Outcome, Room } from '../../shared/types';

export const K = {
  post: (p: string) => `post:${p}`,
  ghosts: (p: string) => `ghosts:${p}`,
  ghostsNew: (p: string) => `ghostsnew:${p}`,
  ghost: (p: string, id: string) => `ghost:${p}:${id}`,
  gstat: (p: string, id: string) => `gstat:${p}:${id}`,
  run: (p: string, u: string) => `run:${p}:${u}`,
  lbDay: (p: string) => `lb:day:${p}`,
  user: (u: string) => `user:${u}`,
  legacy: (u: string) => `legacy:${u}`,
  haunt: (p: string) => `haunt:${p}`,
  metrics: (p: string) => `metrics:${p}`,
  dayCounter: 'meta:day',
  /** Escapes by everyone in this subreddit (Haunt Meter). */
  hauntTotal: 'haunt:total',
  /** Real (non-archive) echoes published to a post's pool. */
  echoes: (p: string) => `echoes:${p}`,
  /** postId of the daily room for a UTC date (YYYY-MM-DD). */
  daily: (date: string) => `daily:${date}`,
  /** Atomic claim so two creators on the same date cannot both post. */
  dailyLock: (date: string) => `dailylock:${date}`,
};

export const qualityScore = (outcome: Outcome, steps: number) =>
  (outcome === 'escaped' ? 2000 : outcome === 'dead' ? 1000 : 0) - steps;

export const num = (v: string | undefined, d = 0) => {
  const n = v === undefined ? NaN : Number(v);
  return Number.isFinite(n) ? n : d;
};

export const todayUTC = () => new Date().toISOString().slice(0, 10);

/** Create the post mapping and seed labelled archive echoes (PRD 8.8, 10.1). */
export async function seedPost(postId: string, day: number, room: Room) {
  await redis.hSet(K.post(postId), {
    roomId: String(room.id),
    day: String(day),
    createdAt: String(Date.now()),
  });
  let i = 0;
  for (const a of room.archive) {
    i++;
    const id = `archive-${i}`;
    const moves = a.moves;
    const sim = simulate(room, moves.split('') as Move[], []);
    await redis.hSet(K.ghost(postId, id), {
      owner: 'Archive echo',
      ownerId: 'archive',
      moves,
      outcome: 'timeout',
      steps: String(sim.steps),
      kind: 'archive',
      label: a.label,
      createdAt: String(Date.now() - i),
      published: '1',
    });
    await redis.zAdd(K.ghosts(postId), { member: id, score: -1 });
  }
}

export async function ensurePost(
  postId: string
): Promise<{ room: Room; day: number }> {
  let rec = await redis.hGetAll(K.post(postId));
  if (!rec.roomId) {
    // Post was created outside Echo's own flow (e.g. old template menu): adopt it.
    const day = await redis.incrBy(K.dayCounter, 1);
    await seedPost(postId, day, roomForDate(new Date()));
    rec = await redis.hGetAll(K.post(postId));
  }
  return { room: roomById(num(rec.roomId, 1)), day: num(rec.day, 1) };
}

export async function metric(postId: string, field: string, by = 1) {
  await redis.hIncrBy(K.metrics(postId), field, by);
}

/** Number of real players' echoes in a post's pool (archive echoes do not count). */
export async function echoCount(postId: string, room: Room): Promise<number> {
  const raw = await redis.get(K.echoes(postId));
  if (raw !== undefined && raw !== null && raw !== '')
    return Math.max(0, num(raw));
  // Posts created before the counter existed: pool size minus the archive echoes.
  return Math.max(0, (await redis.zCard(K.ghosts(postId))) - room.archive.length);
}

/** Adjust the real-echo counter, initialising it from the pool size on first use. */
export async function bumpEchoes(postId: string, room: Room, by: number) {
  const key = K.echoes(postId);
  const raw = await redis.get(key);
  if (raw === undefined || raw === null || raw === '')
    await redis.set(key, String(await echoCount(postId, room)));
  await redis.incrBy(key, by);
}
