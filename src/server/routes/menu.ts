import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { createPost } from '../core/post';
import { K, ensurePost, seedPost } from '../core/store';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

menu.post('/hide-ghost', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'hideGhost',
        form: {
          title: 'Hide a ghost',
          description:
            'Hidden ghosts vanish from every pool. Ghost ids look like t2_abc-1.',
          fields: [
            {
              name: 'ghostId',
              label: 'Ghost id',
              type: 'string',
              required: true,
            },
          ],
        },
      },
    },
    200
  );
});

menu.post('/reset-pool', async (c) => {
  const postId = context.postId;
  if (!postId)
    return c.json<UiResponse>(
      { showToast: 'Open this from an Echo post' },
      400
    );
  const { room, day } = await ensurePost(postId);
  await redis.del(K.ghosts(postId), K.ghostsNew(postId));
  await seedPost(postId, day, room);
  return c.json<UiResponse>(
    { showToast: 'Ghost pool reset to archive echoes' },
    200
  );
});
