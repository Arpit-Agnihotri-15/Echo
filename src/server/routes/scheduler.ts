import { Hono } from 'hono';
import { createPost } from '../core/post';

export const scheduler = new Hono();

scheduler.post('/daily-room', async (c) => {
  try {
    const result = await createPost();
    return c.json(
      {
        status: result.created ? 'ok' : 'exists',
        postId: result.postId,
      },
      200
    );
  } catch (error) {
    console.error(`Daily room failed: ${error}`);
    return c.json({ status: 'error' }, 500);
  }
});
