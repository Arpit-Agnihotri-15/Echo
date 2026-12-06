import { Hono } from 'hono';
import { createPost } from '../core/post';

export const scheduler = new Hono();

scheduler.post('/daily-room', async (c) => {
  try {
    const post = await createPost();
    return c.json({ status: 'ok', postId: post.id }, 200);
  } catch (error) {
    console.error(`Daily room failed: ${error}`);
    return c.json({ status: 'error' }, 500);
  }
});
