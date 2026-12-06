import { reddit, redis } from '@devvit/web/server';
import { roomForDay } from '../../shared/rooms';
import { K, seedPost } from './store';

export const createPost = async () => {
  const day = await redis.incrBy(K.dayCounter, 1);
  const room = roomForDay(day);
  const post = await reddit.submitCustomPost({
    title: `Echo #${day}: ${room.name}`,
  });
  await seedPost(post.id, day, room);
  return post;
};
