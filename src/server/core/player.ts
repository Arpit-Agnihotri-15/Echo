import { reddit, redis } from '@devvit/web/server';
import { rankFor } from '../../shared/config';
import type { PlayerStats } from '../../shared/types';
import { K, num, todayUTC } from './store';

export async function playerStats(
  userId: string | undefined,
  fallbackName = 'anonymous'
): Promise<PlayerStats> {
  const u = userId ? await redis.hGetAll(K.user(userId)) : {};
  const points = num(u.echoPoints);
  const r = rankFor(points);
  return {
    name: u.name ?? fallbackName,
    rank: r.rank,
    nextRank: r.nextRank,
    echoPoints: points,
    toNext: r.toNext,
    streak: num(u.streak),
    anonymous: u.anonymous === '1',
  };
}

export async function currentName(): Promise<string> {
  return (await reddit.getCurrentUsername()) ?? 'anonymous';
}

const dayGap = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Streak with Rest Tokens (PRD 5.3). Call once on the first submitted attempt of a UTC day. */
export async function touchStreak(userId: string): Promise<number> {
  const key = K.user(userId);
  const u = await redis.hGetAll(key);
  const today = todayUTC();
  if (u.lastDay === today) return num(u.streak);
  let streak = num(u.streak);
  let tokens = num(u.restTokens);
  if (!u.lastDay) streak = 1;
  else {
    const gap = dayGap(u.lastDay, today);
    if (gap === 1) streak += 1;
    else if (gap === 2 && tokens > 0) {
      streak += 1;
      tokens -= 1;
    } else streak = 1;
  }
  if (streak > 0 && streak % 7 === 0) tokens += 1;
  await redis.hSet(key, {
    streak: String(streak),
    bestStreak: String(Math.max(streak, num(u.bestStreak))),
    lastDay: today,
    restTokens: String(tokens),
  });
  return streak;
}
