import { beforeEach, describe, expect, it, vi } from 'vitest';
import { h } from './harness';

import { api } from '../src/server/routes/api';
import { forms } from '../src/server/routes/forms';
import { createPost } from '../src/server/core/post';
import { touchStreak } from '../src/server/core/player';
import { K, seedPost } from '../src/server/core/store';
import { roomById } from '../src/shared/rooms';
import { solveWithGhosts, toTrajectory } from '../src/shared/sim';

vi.mock('@devvit/web/server', async () => {
  const { h: mock } = await import('./harness');
  return { redis: mock.redis, reddit: mock.reddit, context: mock.context };
});

const room1 = roomById(1);
const solve1 = () =>
  solveWithGhosts(
    room1,
    room1.archive
      .filter((a) => a.label.startsWith('Perfect'))
      .map((a) => toTrajectory(room1, a.moves))
  )!;

const as = (userId: string, postId = 't3_p1', name = userId.slice(3)) => {
  h.context.userId = userId;
  h.context.postId = postId;
  h.state.username = name;
};
const post = (path: string, body: unknown = {}) =>
  api.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const run = (body: unknown) => post('/run', body);
const get = (path: string) => api.request(path);
const form = (path: string, body: unknown) =>
  forms.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const winning = (extra: object = {}) => ({
  intended: solve1(),
  lineup: ['archive-1'],
  ...extra,
});
const dead = () => ({ intended: 'RRRRRRRR'.slice(0, 3), lineup: [] });

beforeEach(async () => {
  h.reset();
  await seedPost('t3_p1', 1, room1);
  await seedPost('t3_p2', 2, room1);
});

describe('first install and empty data', () => {
  it('serves init and preview from empty Redis', async () => {
    const res = await get('/init');
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.attemptsLeft).toBe(3);
    expect(j.community.mood).toBe('Quiet');
    expect(j.community.total).toBe(0);
    expect(j.legacy).toBeNull();
    expect(j.cards.length).toBeGreaterThan(0);
    expect((await (await get('/preview')).json()).type).toBe('preview');
  });

  it('adopts a post Echo did not create', async () => {
    h.context.postId = 't3_foreign';
    const res = await get('/init');
    expect(res.status).toBe(200);
    expect((await res.json()).room.id).toBeGreaterThan(0);
  });

  it('does not count archive echoes as real echoes', async () => {
    const j = await (await get('/init')).json();
    expect(j.echoesSoFar).toBe(0);
    expect((await (await get('/preview')).json()).echoesSoFar).toBe(0);
  });

  it('serves the leaderboard with no players', async () => {
    const j = await (await get('/leaderboard')).json();
    expect(j.rows).toEqual([]);
    expect(j.you).toBeNull();
  });
});

describe('server is authoritative for runs', () => {
  it('re-simulates the submitted moves and scores them', async () => {
    const res = await run(winning({ score: 99999, outcome: 'escaped' }));
    const j = await res.json();
    expect(j.outcome).toBe('escaped');
    expect(j.score.total).toBeLessThan(500); // client-claimed score is ignored
    expect(j.steps).toBe(room1.par);
  });

  it('rejects invalid moves and unknown ghosts without using an attempt', async () => {
    expect((await run({ intended: 'XYZ', lineup: [] })).status).toBe(400);
    expect((await run({ intended: '', lineup: [] })).status).toBe(400);
    expect(
      (await run({ intended: 'RR', lineup: ['nope'] })).status
    ).toBe(400);
    expect(
      (await run({ intended: 'RR', lineup: ['a', 'b', 'c', 'd'] })).status
    ).toBe(400);
    const j = await (await get('/init')).json();
    expect(j.attemptsLeft).toBe(3);
  });

  it('requires a logged-in player', async () => {
    h.context.userId = undefined;
    expect((await run(winning())).status).toBe(401);
  });

  it('escapes only when the helper echo really holds the plate', async () => {
    const j = await (await run({ intended: solve1(), lineup: [] })).json();
    expect(j.outcome).not.toBe('escaped');
  });
});

describe('attempt limits and duplicates', () => {
  it('allows exactly three attempts a day', async () => {
    for (let i = 0; i < 3; i++) expect((await run(dead())).status).toBe(200);
    const fourth = await run(dead());
    expect(fourth.status).toBe(409);
    const rec = await h.redis.hGetAll(K.run('t3_p1', 't2_alice'));
    expect(rec.attempts).toBe('3');
  });

  it('lets only one of two simultaneous duplicate submissions through', async () => {
    const results = await Promise.all([
      run({ ...dead(), attempt: 1 }),
      run({ ...dead(), attempt: 1 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const rec = await h.redis.hGetAll(K.run('t3_p1', 't2_alice'));
    expect(rec.attempts).toBe('1');
  });

  it('rejects a stale attempt number', async () => {
    await run(dead());
    expect((await run({ ...dead(), attempt: 1 })).status).toBe(409);
  });
});

describe('isolation', () => {
  it('keeps players separate', async () => {
    await run(dead());
    as('t2_bob');
    const j = await (await get('/init')).json();
    expect(j.attemptsLeft).toBe(3);
  });

  it('keeps posts separate: attempts, haunt and ghosts', async () => {
    await run(winning());
    as('t2_alice', 't3_p2');
    const j = await (await get('/init')).json();
    expect(j.attemptsLeft).toBe(3);
    expect(j.haunt).toBe(0);
    // a ghost id from post 1 does not exist in post 2
    expect(
      (await run({ intended: 'RR', lineup: ['t2_alice-1'] })).status
    ).toBe(400);
  });

  it("another player's echo is only usable once published", async () => {
    await run(dead()); // alice attempt 1 -> ghost t2_alice-1, unpublished
    as('t2_bob');
    expect(
      (await run({ intended: 'RR', lineup: ['t2_alice-1'] })).status
    ).toBe(400);
    as('t2_alice');
    expect((await post('/finish')).status).toBe(200);
    as('t2_bob');
    expect(
      (await run({ intended: 'RR', lineup: ['t2_alice-1'] })).status
    ).toBe(200);
  });
});

describe('ghosts, attribution and community', () => {
  it('publishing adds exactly one real echo and /finish is idempotent', async () => {
    await run(winning());
    await post('/finish');
    await post('/finish');
    const j = await (await get('/init')).json();
    expect(j.echoesSoFar).toBe(1);
    expect(await h.redis.zScore(K.ghosts('t3_p1'), 't2_alice-1')).toBeDefined();
  });

  it('credits assists to the helper and updates legacy and points', async () => {
    as('t2_alice');
    await run(dead());
    await post('/finish');
    as('t2_bob', 't3_p1', 'bob');
    // bob uses alice's published echo plus the archive helper
    const r = await (
      await run({ intended: solve1(), lineup: ['archive-1', 't2_alice-1'] })
    ).json();
    expect(r.outcome).toBe('escaped');
    const stat = await h.redis.hGetAll(K.gstat('t3_p1', 't2_alice-1'));
    expect(stat.summons).toBe('1');
    const legacy = await h.redis.hGetAll(K.legacy('t2_alice'));
    expect(legacy.summons).toBe('1');
  });

  it('counts escapes for the post and the whole subreddit', async () => {
    await run(winning());
    as('t2_bob', 't3_p2', 'bob');
    await run(winning());
    expect(await h.redis.get(K.haunt('t3_p1'))).toBe('1');
    expect(await h.redis.get(K.haunt('t3_p2'))).toBe('1');
    expect(await h.redis.get(K.hauntTotal)).toBe('2');
    as('t2_alice');
    const j = await (await get('/init')).json();
    expect(j.community.total).toBe(2);
  });

  it('a death does not raise the Haunt Meter', async () => {
    await run(dead());
    expect(await h.redis.get(K.hauntTotal)).toBeUndefined();
  });

  it('ranks the leaderboard by best score and pins the player', async () => {
    await run(winning());
    as('t2_bob', 't3_p1', 'bob');
    await run(dead());
    const j = await (await get('/leaderboard')).json();
    expect(j.rows[0].name).toBe('u/alice');
    as('t2_alice');
    const mine = await (await get('/leaderboard')).json();
    expect(mine.you.rank).toBe(1);
  });
});

describe('streaks and rest tokens', () => {
  const at = async (iso: string) => {
    vi.setSystemTime(new Date(`${iso}T12:00:00Z`));
    return touchStreak('t2_alice');
  };
  it('counts consecutive days, resets after a gap, earns a token every 7', async () => {
    vi.useFakeTimers();
    try {
      expect(await at('2026-12-01')).toBe(1);
      expect(await at('2026-12-01')).toBe(1); // same day, no change
      expect(await at('2026-12-02')).toBe(2);
      expect(await at('2026-12-05')).toBe(1); // missed days, no token
      for (let d = 6; d <= 11; d++)
        await at(`2026-12-${String(d).padStart(2, '0')}`);
      const u = await h.redis.hGetAll(K.user('t2_alice'));
      expect(u.streak).toBe('7');
      expect(u.restTokens).toBe('1');
      // miss exactly one day: the token protects the streak
      expect(await at('2026-12-13')).toBe(8);
      expect((await h.redis.hGetAll(K.user('t2_alice'))).restTokens).toBe('0');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('share as a Reddit comment', () => {
  it('needs a played run first', async () => {
    expect((await post('/share-comment')).status).toBe(400);
  });

  it('posts once, as the user, with text built on the server', async () => {
    await run(winning());
    const a = await post('/share-comment', { text: 'I AM A HACKER' });
    expect(a.status).toBe(200);
    expect((await a.json()).status).toBe('posted');
    const sent = h.state.submitted[0] as { text: string; runAs: string };
    expect(sent.runAs).toBe('USER');
    expect(sent.text).toContain('Escaped in 7 steps');
    expect(sent.text).not.toContain('HACKER');
    expect((await (await post('/share-comment')).json()).status).toBe('already');
    expect(h.state.submitted).toHaveLength(1);
  });

  it('posts only once even for simultaneous requests', async () => {
    await run(winning());
    await Promise.all([post('/share-comment'), post('/share-comment')]);
    expect(h.state.submitted).toHaveLength(1);
  });

  it('can retry after Reddit fails', async () => {
    await run(winning());
    h.state.commentFails = true;
    expect((await post('/share-comment')).status).toBe(502);
    h.state.commentFails = false;
    expect((await (await post('/share-comment')).json()).status).toBe('posted');
  });
});

describe('moderator forms', () => {
  it('hides a real ghost, fixes the echo count, rejects unknown ids', async () => {
    await run(dead());
    await post('/finish');
    expect(
      (await (await get('/init')).json()).echoesSoFar
    ).toBe(1);
    expect((await form('/hide-ghost', { ghostId: ['nope'] })).status).toBe(400);
    expect((await form('/hide-ghost', { ghostId: ['t2_alice-1'] })).status).toBe(
      200
    );
    as('t2_bob');
    const j = await (await get('/init')).json();
    expect(j.echoesSoFar).toBe(0);
    expect(j.cards.some((c: { id: string }) => c.id === 't2_alice-1')).toBe(
      false
    );
    expect(
      (await run({ intended: 'RR', lineup: ['t2_alice-1'] })).status
    ).toBe(400);
  });

  it('reset needs confirmation, then keeps only archive echoes', async () => {
    await run(dead());
    await post('/finish');
    await form('/reset-pool', { confirm: false });
    expect(await h.redis.zScore(K.ghosts('t3_p1'), 't2_alice-1')).toBeDefined();
    await form('/reset-pool', { confirm: true });
    expect(await h.redis.zScore(K.ghosts('t3_p1'), 't2_alice-1')).toBeUndefined();
    expect(await h.redis.zScore(K.ghosts('t3_p1'), 'archive-1')).toBeDefined();
    expect((await (await get('/init')).json()).echoesSoFar).toBe(0);
  });

  it('creates a test room for any room id and rejects bad ones', async () => {
    expect((await form('/test-room', { roomId: ['9'] })).status).toBe(200);
    expect(
      (await h.redis.hGetAll(K.post('t3_new1'))).roomId
    ).toBe('9');
    expect((await form('/test-room', { roomId: ['42'] })).status).toBe(400);
  });
});

describe('daily post creation', () => {
  it('is idempotent for the same UTC day', async () => {
    const a = await createPost();
    const b = await createPost();
    expect(a.created).toBe(true);
    expect(b).toEqual({ created: false, postId: a.postId });
    expect(h.state.nextPost).toBe(2); // only one post was ever submitted
  });

  it('creates one post even when called at the same moment', async () => {
    await Promise.all([createPost(), createPost(), createPost()]);
    expect(h.state.nextPost).toBe(2);
  });

  it('releases the claim when Reddit fails so a retry works', async () => {
    h.state.postFails = true;
    await expect(createPost()).rejects.toThrow();
    h.state.postFails = false;
    expect((await createPost()).created).toBe(true);
  });

  it('seeds the room that the schedule picks for today', async () => {
    const { postId } = await createPost();
    expect(postId).toBeTruthy();
    const rec = await h.redis.hGetAll(K.post(postId!));
    expect(Number(rec.roomId)).toBeGreaterThan(0);
  });
});
