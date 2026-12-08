/** In-memory stand-in for the parts of Devvit's redis/reddit/context that Echo uses. */
function build() {
  type Zset = Map<string, number>;
  const kv = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Zset>();
  const sorted = (z: Zset, reverse: boolean) => {
    const arr = [...z.entries()].sort(
      (a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)
    );
    return reverse ? arr.reverse() : arr;
  };
  const redis = {
    get: async (k: string) => kv.get(k),
    set: async (k: string, v: string) => {
      kv.set(k, v);
      return 'OK';
    },
    del: async (...keys: string[]) => {
      for (const k of keys.flat()) {
        kv.delete(k);
        hashes.delete(k);
        zsets.delete(k);
      }
    },
    expire: async () => undefined,
    incrBy: async (k: string, by: number) => {
      const n = Number(kv.get(k) ?? 0) + by;
      kv.set(k, String(n));
      return n;
    },
    hSet: async (k: string, o: Record<string, string>) => {
      const m = hashes.get(k) ?? new Map();
      for (const [f, v] of Object.entries(o)) m.set(f, v);
      hashes.set(k, m);
      return Object.keys(o).length;
    },
    hGetAll: async (k: string) => Object.fromEntries(hashes.get(k) ?? []),
    hIncrBy: async (k: string, f: string, by: number) => {
      const m = hashes.get(k) ?? new Map();
      const n = Number(m.get(f) ?? 0) + by;
      m.set(f, String(n));
      hashes.set(k, m);
      return n;
    },
    zAdd: async (k: string, ...ms: { member: string; score: number }[]) => {
      const z = zsets.get(k) ?? new Map();
      for (const m of ms.flat()) z.set(m.member, m.score);
      zsets.set(k, z);
      return ms.length;
    },
    zRem: async (k: string, members: string[]) => {
      const z = zsets.get(k);
      let n = 0;
      for (const m of members) if (z?.delete(m)) n++;
      return n;
    },
    zScore: async (k: string, m: string) => zsets.get(k)?.get(m),
    zCard: async (k: string) => zsets.get(k)?.size ?? 0,
    zRank: async (k: string, m: string) => {
      const arr = sorted(zsets.get(k) ?? new Map(), false);
      const i = arr.findIndex((e) => e[0] === m);
      return i < 0 ? undefined : i;
    },
    zRange: async (
      k: string,
      start: number,
      stop: number,
      o?: { reverse?: boolean }
    ) => {
      const arr = sorted(zsets.get(k) ?? new Map(), !!o?.reverse);
      const end = stop < 0 ? arr.length + stop : stop;
      return arr
        .slice(start < 0 ? arr.length + start : start, end + 1)
        .map(([member, score]) => ({ member, score }));
    },
  };
  const state = {
    username: 'alice',
    submitted: [] as unknown[],
    commentFails: false,
    postFails: false,
    nextPost: 1,
  };
  const context: {
    postId?: string;
    userId?: string;
    subredditName: string;
  } = { postId: 't3_p1', userId: 't2_alice', subredditName: 'ec__ho_dev' };
  const reddit = {
    getCurrentUsername: async () => state.username,
    submitComment: async (o: unknown) => {
      if (state.commentFails) throw new Error('reddit down');
      state.submitted.push(o);
      return { id: `t1_c${state.submitted.length}` };
    },
    submitCustomPost: async () => {
      if (state.postFails) throw new Error('reddit down');
      return { id: `t3_new${state.nextPost++}` };
    },
  };
  const reset = () => {
    kv.clear();
    hashes.clear();
    zsets.clear();
    state.username = 'alice';
    state.submitted = [];
    state.commentFails = false;
    state.postFails = false;
    state.nextPost = 1;
    context.postId = 't3_p1';
    context.userId = 't2_alice';
  };
  return { redis, reddit, context, state, reset, hashes, zsets, kv };
}

export const h = build();
