import { redis } from '@devvit/web/server';
import { CONFIG } from '../../shared/config';
import { trustScore } from '../../shared/scoring';
import type { GhostCard, Outcome } from '../../shared/types';
import { K, num } from './store';

type Raw = GhostCard & {
  ownerId: string;
  createdAt: number;
  assists: number;
  hidden: boolean;
};

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export async function loadGhost(
  postId: string,
  id: string
): Promise<Raw | null> {
  const [g, s] = await Promise.all([
    redis.hGetAll(K.ghost(postId, id)),
    redis.hGetAll(K.gstat(postId, id)),
  ]);
  if (!g.moves) return null;
  const summons = num(s.summons);
  const assists = num(s.assists);
  const kind = (g.kind as GhostCard['kind']) ?? 'player';
  return {
    id,
    owner: g.owner ?? 'A Redditor',
    ownerId: g.ownerId ?? '',
    kind,
    label: g.label ?? '',
    outcome: (g.outcome as Outcome) ?? 'timeout',
    steps: num(g.steps),
    moves: g.moves,
    trust:
      summons >= CONFIG.unknownBelowSummons
        ? trustScore(assists, summons)
        : null,
    summons,
    betrayals: num(s.betrayals),
    createdAt: num(g.createdAt),
    assists,
    hidden: g.hidden === '1',
  };
}

const strip = (r: Raw): GhostCard => ({
  id: r.id,
  owner: r.owner,
  kind: r.kind,
  label: r.label,
  outcome: r.outcome,
  steps: r.steps,
  moves: r.moves,
  trust: r.trust,
  summons: r.summons,
  betrayals: r.betrayals,
});

/** PRD 8.7: 2 reliable, 2 fresh, 1 fastest, 1 fallen, 1 wildcard, archive fill. Server-built. */
export async function buildCandidates(
  postId: string,
  viewerId: string,
  attempt: number,
  used: string[]
) {
  const [top, fresh] = await Promise.all([
    redis.zRange(K.ghosts(postId), 0, 39, { by: 'rank', reverse: true }),
    redis.zRange(K.ghostsNew(postId), 0, 19, { by: 'rank', reverse: true }),
  ]);
  const ids = [
    ...new Set([...top.map((m) => m.member), ...fresh.map((m) => m.member)]),
  ];
  const all = (
    await Promise.all(ids.map((id) => loadGhost(postId, id)))
  ).filter((g): g is Raw => !!g && !g.hidden);
  const archive = all
    .filter((g) => g.kind === 'archive')
    .sort((a, b) => a.id.localeCompare(b.id));
  const foreign = all.filter(
    (g) => g.kind === 'player' && g.ownerId !== viewerId && !used.includes(g.id)
  );

  const picked: Raw[] = [];
  const take = (list: Raw[], n: number) => {
    for (const g of list) {
      if (n <= 0) break;
      if (!picked.includes(g)) {
        picked.push(g);
        n--;
      }
    }
  };
  take(
    foreign
      .filter((g) => g.trust !== null)
      .sort((a, b) => (b.trust ?? 0) - (a.trust ?? 0)),
    2
  );
  take(
    foreign
      .filter((g) => g.trust === null)
      .sort((a, b) => b.createdAt - a.createdAt),
    2
  );
  take(
    foreign
      .filter((g) => g.outcome === 'escaped')
      .sort((a, b) => a.steps - b.steps),
    1
  );
  take(
    foreign.filter((g) => g.outcome === 'dead'),
    1
  );
  const rest = foreign.filter((g) => !picked.includes(g));
  if (rest.length)
    take([rest[hash(`${viewerId}:${postId}:${attempt}`) % rest.length]!], 1);
  // archive: always one, then fill remaining slots with more archive echoes
  const archiveFirst = archive[0];
  if (archiveFirst) picked.push(archiveFirst);
  for (const a of archive.slice(1)) {
    if (picked.length >= CONFIG.candidateSlots) break;
    picked.push(a);
  }
  return picked.slice(0, CONFIG.candidateSlots).map(strip);
}

export async function selfCards(
  postId: string,
  userId: string,
  attemptsUsed: number
): Promise<GhostCard[]> {
  const out: GhostCard[] = [];
  for (let n = 1; n <= attemptsUsed; n++) {
    const g = await loadGhost(postId, `${userId}-${n}`);
    if (g)
      out.push({
        ...strip(g),
        kind: 'self',
        owner: 'You',
        label: `You (attempt ${n})`,
      });
  }
  return out;
}
