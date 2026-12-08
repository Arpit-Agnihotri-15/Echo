import { reddit, redis } from '@devvit/web/server';
import { roomById, roomForDate } from '../../shared/rooms';
import { K, seedPost, todayUTC } from './store';

export type CreatePostResult =
  | { created: true; postId: string }
  | { created: false; postId: string | null };

const KEEP_SECONDS = 3 * 24 * 60 * 60;

/**
 * Create today's Echo post. Idempotent per UTC date: the scheduler, the install
 * trigger and the moderator menu can all call this and only one post appears.
 * `postId` is null only if another call is mid-flight and has not finished yet.
 */
export const createPost = async (): Promise<CreatePostResult> => {
  const now = new Date();
  const date = todayUTC();

  const existing = await redis.get(K.daily(date));
  if (existing) return { created: false, postId: existing };

  // incrBy is atomic, so exactly one caller sees 1.
  const claim = await redis.incrBy(K.dailyLock(date), 1);
  await redis.expire(K.dailyLock(date), KEEP_SECONDS);
  if (claim !== 1) {
    return { created: false, postId: (await redis.get(K.daily(date))) ?? null };
  }

  try {
    const day = await redis.incrBy(K.dayCounter, 1);
    const room = roomForDate(now);
    const post = await reddit.submitCustomPost({
      title: room.boss
        ? `Echo #${day}: ${room.name} (Friday boss)`
        : `Echo #${day}: ${room.name}`,
    });
    await seedPost(post.id, day, room);
    await redis.set(K.daily(date), post.id);
    await redis.expire(K.daily(date), KEEP_SECONDS);
    return { created: true, postId: post.id };
  } catch (error) {
    // Release the claim so a retry can succeed.
    await redis.del(K.dailyLock(date));
    throw error;
  }
};

/** Moderator tool: post any room, any time. Does not touch the one-per-day guard. */
export const createTestPost = async (roomId: number): Promise<string> => {
  const room = roomById(roomId);
  const day = await redis.incrBy(K.dayCounter, 1);
  const post = await reddit.submitCustomPost({
    title: `Echo #${day}: ${room.name} (test room)`,
  });
  await seedPost(post.id, day, room);
  return post.id;
};
