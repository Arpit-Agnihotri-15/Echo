import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { K } from '../core/store';

export const forms = new Hono();

forms.post('/hide-ghost', async (c) => {
  const { ghostId } = await c.req.json<{ ghostId?: string }>();
  const postId = context.postId;
  if (!postId || !ghostId)
    return c.json<UiResponse>({ showToast: 'Missing post or ghost id' }, 400);
  await redis.hSet(K.ghost(postId, ghostId.trim()), { hidden: '1' });
  await redis.zRem(K.ghosts(postId), [ghostId.trim()]);
  await redis.zRem(K.ghostsNew(postId), [ghostId.trim()]);
  return c.json<UiResponse>({ showToast: `Hid ${ghostId.trim()}` }, 200);
});
