import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { ROOMS } from '../../shared/rooms';
import { loadGhost } from '../core/ghosts';
import { createPost } from '../core/post';
import { K } from '../core/store';

// Moderator-only: every item below is declared with forUserType "moderator" in
// devvit.json, and /internal/* endpoints are only reachable through the platform.
export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const result = await createPost();
    if (!result.postId) {
      return c.json<UiResponse>(
        { showToast: "Today's room is being created. Try again in a moment." },
        200
      );
    }
    // Same day, same room: send the moderator to the existing post instead
    // of creating a duplicate.
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${result.postId}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

menu.post('/test-room', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'testRoom',
        form: {
          title: 'Create a test room',
          description:
            'Posts any room right now, separate from the daily schedule. Use it to playtest.',
          fields: [
            {
              name: 'roomId',
              label: 'Room',
              type: 'select',
              required: true,
              options: ROOMS.map((r) => ({
                label: `${r.id}. ${r.name}${r.boss ? ' (Friday boss)' : ''}`,
                value: String(r.id),
              })),
            },
          ],
          acceptLabel: 'Create post',
        },
      },
    },
    200
  );
});

menu.post('/hide-ghost', async (c) => {
  const postId = context.postId;
  if (!postId)
    return c.json<UiResponse>({ showToast: 'Open this from an Echo post' }, 400);
  const pool = await redis.zRange(K.ghosts(postId), 0, 59, {
    by: 'rank',
    reverse: true,
  });
  const ghosts = (
    await Promise.all(pool.map((m) => loadGhost(postId, m.member)))
  ).filter((g): g is NonNullable<typeof g> => !!g && !g.hidden);
  if (ghosts.length === 0)
    return c.json<UiResponse>({ showToast: 'No ghosts in this pool' }, 200);
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'hideGhost',
        form: {
          title: 'Hide a ghost',
          description:
            'A hidden ghost vanishes from every pool and cannot be picked again.',
          fields: [
            {
              name: 'ghostId',
              label: 'Ghost',
              type: 'select',
              required: true,
              options: ghosts.map((g) => ({
                label:
                  g.kind === 'archive'
                    ? `Archive: ${g.label}`
                    : `${g.owner} (${g.outcome}, ${g.steps} steps)`,
                value: g.id,
              })),
            },
          ],
          acceptLabel: 'Hide',
        },
      },
    },
    200
  );
});

menu.post('/reset-pool', async (c) => {
  if (!context.postId)
    return c.json<UiResponse>({ showToast: 'Open this from an Echo post' }, 400);
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'resetPool',
        form: {
          title: 'Reset this ghost pool?',
          description:
            "Removes every player's echo from this post and keeps the archive echoes. Players keep their own attempts and scores. This cannot be undone.",
          fields: [
            {
              name: 'confirm',
              label: 'Yes, reset this pool',
              type: 'boolean',
              defaultValue: false,
            },
          ],
          acceptLabel: 'Reset pool',
        },
      },
    },
    200
  );
});
