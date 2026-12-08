import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { ROOMS } from '../../shared/rooms';
import { loadGhost } from '../core/ghosts';
import { createTestPost } from '../core/post';
import { K, bumpEchoes, ensurePost, seedPost } from '../core/store';

export const forms = new Hono();

const first = (v: unknown): string =>
  (Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '')).trim();

forms.post('/hide-ghost', async (c) => {
  const body = await c.req.json<{ ghostId?: string | string[] }>();
  const ghostId = first(body.ghostId);
  const postId = context.postId;
  if (!postId || !ghostId)
    return c.json<UiResponse>({ showToast: 'Missing post or ghost' }, 400);
  const ghost = await loadGhost(postId, ghostId);
  if (!ghost)
    return c.json<UiResponse>({ showToast: `No ghost "${ghostId}" here` }, 400);
  const { room } = await ensurePost(postId);
  const inPool = (await redis.zScore(K.ghosts(postId), ghostId)) !== undefined;
  if (inPool && ghost.kind === 'player') await bumpEchoes(postId, room, -1);
  await redis.hSet(K.ghost(postId, ghostId), { hidden: '1' });
  await redis.zRem(K.ghosts(postId), [ghostId]);
  await redis.zRem(K.ghostsNew(postId), [ghostId]);
  return c.json<UiResponse>({ showToast: `Hid ${ghost.owner}'s ghost` }, 200);
});

forms.post('/reset-pool', async (c) => {
  const body = await c.req.json<{ confirm?: boolean }>();
  const postId = context.postId;
  if (!postId)
    return c.json<UiResponse>({ showToast: 'Open this from an Echo post' }, 400);
  if (body.confirm !== true)
    return c.json<UiResponse>({ showToast: 'Nothing changed' }, 200);
  const { room, day } = await ensurePost(postId);
  await redis.del(K.ghosts(postId), K.ghostsNew(postId), K.echoes(postId));
  await seedPost(postId, day, room);
  return c.json<UiResponse>(
    { showToast: 'Ghost pool reset to archive echoes' },
    200
  );
});

forms.post('/test-room', async (c) => {
  const body = await c.req.json<{ roomId?: string | string[] }>();
  const roomId = Number(first(body.roomId));
  if (!ROOMS.some((r) => r.id === roomId))
    return c.json<UiResponse>({ showToast: 'Pick a room' }, 400);
  try {
    const postId = await createTestPost(roomId);
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${postId}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating test room: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create test room' }, 400);
  }
});
