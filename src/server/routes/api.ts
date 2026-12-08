import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { hauntStatus } from '../../shared/community';
import { CONFIG } from '../../shared/config';
import { betterRun, score } from '../../shared/scoring';
import { shareText } from '../../shared/share';
import { parseMoves, simulate, toTrajectory } from '../../shared/sim';
import type {
  ErrorResponse,
  InitResponse,
  LeaderboardResponse,
  PreviewResponse,
  RunRequest,
  RunResponse,
  ShareCommentResponse,
} from '../../shared/types';
import { buildCandidates, loadGhost, selfCards } from '../core/ghosts';
import { currentName, playerStats, touchStreak } from '../core/player';
import {
  K,
  bumpEchoes,
  echoCount,
  ensurePost,
  metric,
  num,
  qualityScore,
} from '../core/store';
import type { Room } from '../../shared/types';

export const api = new Hono();

const err = (message: string): ErrorResponse => ({ status: 'error', message });

async function publishBest(
  postId: string,
  room: Room,
  userId: string,
  anonymous: boolean,
  name: string
) {
  const run = await redis.hGetAll(K.run(postId, userId));
  if (!run.bestGhost || run.published === '1') return run.bestGhost ?? '';
  const id = run.bestGhost;
  await bumpEchoes(postId, room, 1);
  await redis.hSet(K.ghost(postId, id), {
    published: '1',
    owner: anonymous ? 'A Redditor' : `u/${name}`,
  });
  await redis.zAdd(K.ghosts(postId), {
    member: id,
    score: qualityScore(run.bestOutcome as never, num(run.bestSteps)),
  });
  await redis.zAdd(K.ghostsNew(postId), { member: id, score: Date.now() });
  await redis.hSet(K.run(postId, userId), { published: '1' });
  return id;
}

api.get('/preview', async (c) => {
  const { postId } = context;
  if (!postId) return c.json(err('postId missing'), 400);
  const { room, day } = await ensurePost(postId);
  const top = await redis.zRange(K.ghosts(postId), 0, 2, {
    by: 'rank',
    reverse: true,
  });
  const trails = (
    await Promise.all(top.map((m) => loadGhost(postId, m.member)))
  ).flatMap((g) => (g && !g.hidden ? [g.moves] : []));
  const echoes = await echoCount(postId, room);
  return c.json<PreviewResponse>({
    type: 'preview',
    day,
    room,
    trails,
    echoesSoFar: echoes,
  });
});

api.get('/init', async (c) => {
  const { postId, userId } = context;
  if (!postId)
    return c.json(err('postId is required but missing from context'), 400);
  try {
    const { room, day } = await ensurePost(postId);
    await metric(postId, 'opened');
    const run = userId ? await redis.hGetAll(K.run(postId, userId)) : {};
    const used = num(run.attempts);
    const name = userId ? await currentName() : 'anonymous';
    if (userId) await redis.hSet(K.user(userId), { name });
    const player = await playerStats(userId, name);
    const [cards, mine, haunt, echoes, legacyRaw, hauntTotal] = await Promise.all([
      buildCandidates(
        postId,
        userId ?? 'guest',
        used + 1,
        (run.used ?? '').split(',').filter(Boolean)
      ),
      userId ? selfCards(postId, userId, used) : Promise.resolve([]),
      redis.get(K.haunt(postId)),
      echoCount(postId, room),
      userId
        ? redis.hGetAll(K.legacy(userId))
        : Promise.resolve({} as Record<string, string>),
      redis.get(K.hauntTotal),
    ]);
    const legacy = {
      assists: num(legacyRaw.assists),
      betrayals: num(legacyRaw.betrayals),
      summons: num(legacyRaw.summons),
    };
    return c.json<InitResponse>({
      type: 'init',
      postId,
      day,
      loggedIn: !!userId,
      room,
      attemptsLeft: Math.max(0, CONFIG.maxAttempts - used),
      bestScore: num(run.bestScore),
      published: run.published === '1',
      player,
      legacy:
        legacy.summons + legacy.assists + legacy.betrayals > 0 ? legacy : null,
      cards: [...mine, ...cards],
      haunt: num(haunt ?? undefined),
      community: hauntStatus(num(hauntTotal ?? undefined)),
      echoesSoFar: echoes,
    });
  } catch (e) {
    console.error('init failed', e);
    return c.json(err(e instanceof Error ? e.message : 'init failed'), 400);
  }
});

api.post('/legacy/seen', async (c) => {
  if (context.userId) await redis.del(K.legacy(context.userId));
  return c.json({ ok: true });
});

api.post('/run', async (c) => {
  const { postId, userId } = context;
  if (!postId) return c.json(err('postId missing'), 400);
  if (!userId) return c.json(err('Log in to play'), 401);
  const body = await c.req.json<RunRequest>();
  const { room } = await ensurePost(postId);

  // 3. validate input
  const intended = parseMoves(body.intended ?? '');
  if (!intended || intended.length === 0)
    return c.json(err('Invalid moves'), 400);
  const lineup = [...new Set(Array.isArray(body.lineup) ? body.lineup : [])];
  if (lineup.length > CONFIG.maxLineup)
    return c.json(err('Too many ghosts'), 400);

  // 4. load ghosts from Redis (never from the client)
  const ghostRecs: NonNullable<Awaited<ReturnType<typeof loadGhost>>>[] = [];
  for (const id of lineup) {
    const g = await loadGhost(postId, id);
    if (!g || g.hidden) return c.json(err('Unknown ghost'), 400);
    const mine = g.ownerId === userId;
    const inPool = (await redis.zScore(K.ghosts(postId), id)) !== undefined;
    if (!mine && !inPool) return c.json(err('Ghost not available'), 400);
    ghostRecs.push(g);
  }

  // 2. atomic attempt counter
  const runKey = K.run(postId, userId);
  const attempt = await redis.hIncrBy(runKey, 'attempts', 1);
  if (
    attempt > CONFIG.maxAttempts ||
    (body.attempt && body.attempt !== attempt)
  ) {
    await redis.hIncrBy(runKey, 'attempts', -1);
    return c.json(err('Attempt already used'), 409);
  }

  // 5-6. authoritative simulation and score
  const sim = simulate(
    room,
    intended,
    ghostRecs.map((g) => toTrajectory(room, g.moves))
  );
  const assistGhosts = sim.events
    .filter((e) => e.type === 'assist')
    .map((e) => ghostRecs[e.ghostIndex]!);
  const sc = score({
    outcome: sim.outcome,
    steps: sim.steps,
    par: room.par,
    attempt,
    assists: assistGhosts.length,
    unknownAssist: assistGhosts.some(
      (g) => g.summons < CONFIG.unknownBelowSummons
    ),
    onlyForeignGhosts:
      ghostRecs.length > 0 && ghostRecs.every((g) => g.ownerId !== userId),
  });

  // 7. persist
  const name = await currentName();
  await redis.hSet(K.user(userId), { name });
  const prev = await redis.hGetAll(runKey);
  const user = await redis.hGetAll(K.user(userId));
  const anonymous = user.anonymous === '1';
  const ghostId = `${userId}-${attempt}`;
  await redis.hSet(K.ghost(postId, ghostId), {
    owner: anonymous ? 'A Redditor' : `u/${name}`,
    ownerId: userId,
    moves: sim.effective,
    outcome: sim.outcome,
    steps: String(sim.steps),
    kind: 'player',
    label: '',
    createdAt: String(Date.now()),
    published: '0',
  });
  if (attempt === 1)
    await redis.hSet(runKey, { openedAt: String(body.openedAt ?? Date.now()) });
  const used = new Set((prev.used ?? '').split(',').filter(Boolean));
  lineup.forEach((id) => used.add(id));
  const best = prev.bestGhost
    ? { outcome: prev.bestOutcome as never, steps: num(prev.bestSteps) }
    : null;
  const newBest =
    !best || betterRun({ outcome: sim.outcome, steps: sim.steps }, best);
  const bestScore = Math.max(num(prev.bestScore), sc.total);
  await redis.hSet(runKey, {
    lastOutcome: sim.outcome,
    lastSteps: String(sim.steps),
    lastAssists: String(assistGhosts.length),
    lastBetrayals: String(
      sim.events.filter((e) => e.type === 'betray').length
    ),
    used: [...used].join(','),
    bestScore: String(bestScore),
    ...(newBest
      ? {
          bestGhost: ghostId,
          bestOutcome: sim.outcome,
          bestSteps: String(sim.steps),
        }
      : {}),
  });

  const eventsOut: RunResponse['events'] = [];
  for (const id of lineup)
    await redis.hIncrBy(K.gstat(postId, id), 'summons', 1);
  for (const e of sim.events) {
    const g = ghostRecs[e.ghostIndex]!;
    await redis.hIncrBy(
      K.gstat(postId, g.id),
      e.type === 'assist' ? 'assists' : 'betrayals',
      1
    );
    eventsOut.push({ t: e.t, type: e.type, ghostId: g.id, owner: g.owner });
  }
  for (const g of ghostRecs) {
    if (g.kind !== 'player' || g.ownerId === userId) continue;
    const mine = sim.events.filter((e) => ghostRecs[e.ghostIndex] === g);
    await redis.hIncrBy(K.legacy(g.ownerId), 'summons', 1);
    for (const e of mine) {
      await redis.hIncrBy(
        K.legacy(g.ownerId),
        e.type === 'assist' ? 'assists' : 'betrayals',
        1
      );
      if (e.type === 'assist')
        await redis.hIncrBy(
          K.user(g.ownerId),
          'echoPoints',
          CONFIG.assistEchoPoints
        );
    }
  }
  const gain = Math.max(0, sc.total - num(prev.bestScore));
  if (gain > 0) await redis.hIncrBy(K.user(userId), 'echoPoints', gain);
  if (sc.total > 0)
    await redis.zAdd(K.lbDay(postId), { member: userId, score: bestScore });
  if (sim.outcome === 'escaped') {
    await redis.incrBy(K.haunt(postId), 1);
    await redis.incrBy(K.hauntTotal, 1);
  }
  await metric(postId, 'attempts');
  await metric(
    postId,
    sim.outcome === 'escaped'
      ? 'escapes'
      : sim.outcome === 'dead'
        ? 'deaths'
        : 'timeouts'
  );
  const streak = await touchStreak(userId);

  // 8. publish echo after the last attempt
  let published = false;
  if (attempt >= CONFIG.maxAttempts) {
    await publishBest(postId, room, userId, anonymous, name);
    published = true;
  }
  const player = await playerStats(userId, name);
  return c.json<RunResponse>({
    type: 'run',
    outcome: sim.outcome,
    steps: sim.steps,
    effective: sim.effective,
    score: sc,
    events: eventsOut,
    bestScore,
    attemptsLeft: Math.max(0, CONFIG.maxAttempts - attempt),
    published,
    player,
    streak,
    ghostId,
  });
});

api.post('/finish', async (c) => {
  const { postId, userId } = context;
  if (!postId || !userId) return c.json(err('Log in to play'), 401);
  const { room } = await ensurePost(postId);
  const run = await redis.hGetAll(K.run(postId, userId));
  if (num(run.attempts) < 1)
    return c.json(err('Play at least one attempt first'), 400);
  const user = await redis.hGetAll(K.user(userId));
  const ghostId = await publishBest(
    postId,
    room,
    userId,
    user.anonymous === '1',
    await currentName()
  );
  return c.json({ ok: true, ghostId, player: await playerStats(userId) });
});

api.post('/share-comment', async (c) => {
  const { postId, userId } = context;
  if (!postId || !userId) return c.json(err('Log in to play'), 401);
  const { day } = await ensurePost(postId);
  const runKey = K.run(postId, userId);
  const run = await redis.hGetAll(runKey);
  if (!run.lastOutcome) return c.json(err('Play an attempt first'), 400);
  if (run.sharedComment === '1')
    return c.json<ShareCommentResponse>({ status: 'already' });
  // Atomic claim: only the first request may post.
  if ((await redis.hIncrBy(runKey, 'shareClaim', 1)) !== 1)
    return c.json<ShareCommentResponse>({ status: 'already' });
  try {
    // The text is rebuilt from the stored result, never taken from the client.
    const text = shareText({
      day,
      outcome: run.lastOutcome as never,
      steps: num(run.lastSteps),
      assists: num(run.lastAssists),
      betrayals: num(run.lastBetrayals),
    });
    const comment = await reddit.submitComment({
      id: postId,
      text,
      runAs: 'USER',
    });
    await redis.hSet(runKey, { sharedComment: '1' });
    await metric(postId, 'shareComments');
    return c.json<ShareCommentResponse>({
      status: 'posted',
      commentId: comment.id,
    });
  } catch (e) {
    await redis.hIncrBy(runKey, 'shareClaim', -1);
    console.error('share-comment failed', e);
    return c.json(err('Could not post the comment'), 502);
  }
});

api.get('/leaderboard', async (c) => {
  const { postId, userId } = context;
  if (!postId) return c.json(err('postId missing'), 400);
  const top = await redis.zRange(K.lbDay(postId), 0, 19, {
    by: 'rank',
    reverse: true,
  });
  const rows = await Promise.all(
    top.map(async (m, i) => {
      const u = await redis.hGetAll(K.user(m.member));
      return {
        rank: i + 1,
        name: u.anonymous === '1' ? 'A Redditor' : `u/${u.name ?? 'unknown'}`,
        score: m.score,
        you: m.member === userId,
      };
    })
  );
  let you: LeaderboardResponse['you'] = null;
  if (userId) {
    const [s, card, idx] = await Promise.all([
      redis.zScore(K.lbDay(postId), userId),
      redis.zCard(K.lbDay(postId)),
      redis.zRank(K.lbDay(postId), userId),
    ]);
    if (s !== undefined && idx !== undefined)
      you = { rank: card - idx, score: s };
  }
  return c.json<LeaderboardResponse>({ type: 'leaderboard', rows, you });
});

api.post('/settings', async (c) => {
  const { userId } = context;
  if (!userId) return c.json(err('Log in first'), 401);
  const b = await c.req.json<{ anonymous?: boolean }>();
  if (typeof b.anonymous === 'boolean')
    await redis.hSet(K.user(userId), { anonymous: b.anonymous ? '1' : '0' });
  return c.json({ ok: true });
});

const EVENTS = new Set([
  'splash',
  'ghostSelect',
  'attemptStarted',
  'shares',
  'legacyViewed',
]);
api.post('/event', async (c) => {
  const { postId } = context;
  const { name } = await c.req.json<{ name: string }>();
  if (postId && EVENTS.has(name)) await metric(postId, name);
  return c.json({ ok: true });
});
