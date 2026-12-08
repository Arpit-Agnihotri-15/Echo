import type { CommunityStatus } from './community';

export type Move = 'U' | 'D' | 'L' | 'R' | '.';
export type Pos = { x: number; y: number };
export type Trajectory = Pos[];
export type Outcome = 'escaped' | 'dead' | 'timeout';

export type Room = {
  id: number;
  name: string;
  difficulty: number;
  /** Friday boss room: needs three echoes. */
  boss?: boolean;
  grid: string[];
  /** door letter -> plate letter */
  links: Record<string, string>;
  /** spike symbol -> trap plate symbol, e.g. {"^":"1"} */
  trapLinks: Record<string, string>;
  maxSteps: number;
  par: number;
  hint: string;
  /** Archive echoes built by the room author (effective-move strings). */
  archive: { label: string; moves: string }[];
};

export type SimEvent = {
  t: number;
  type: 'assist' | 'betray';
  ghostIndex: number;
};

export type SimResult = {
  outcome: Outcome;
  steps: number;
  effective: string;
  path: Pos[];
  events: SimEvent[];
};

export type GhostCard = {
  id: string;
  owner: string;
  kind: 'player' | 'archive' | 'self';
  label: string;
  outcome: Outcome;
  steps: number;
  moves: string;
  /** null = "Unknown" (under 5 summons) */
  trust: number | null;
  summons: number;
  betrayals: number;
};

export type ScoreBreakdown = {
  escape: number;
  efficiency: number;
  assist: number;
  gambler: number;
  cleanSweep: number;
  total: number;
};

export type Legacy = { assists: number; betrayals: number; summons: number };

export type PlayerStats = {
  name: string;
  rank: string;
  nextRank: string | null;
  echoPoints: number;
  toNext: number;
  streak: number;
  anonymous: boolean;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  day: number;
  loggedIn: boolean;
  room: Room;
  attemptsLeft: number;
  bestScore: number;
  published: boolean;
  player: PlayerStats;
  legacy: Legacy | null;
  cards: GhostCard[];
  haunt: number;
  community: CommunityStatus;
  echoesSoFar: number;
};

export type PreviewResponse = {
  type: 'preview';
  day: number;
  room: Room;
  trails: string[];
  echoesSoFar: number;
};

export type RunRequest = {
  attempt: number;
  intended: string;
  lineup: string[];
  finishedEarly: boolean;
  openedAt?: number;
};

export type RunResponse = {
  type: 'run';
  outcome: Outcome;
  steps: number;
  effective: string;
  score: ScoreBreakdown;
  events: {
    t: number;
    type: 'assist' | 'betray';
    ghostId: string;
    owner: string;
  }[];
  bestScore: number;
  attemptsLeft: number;
  published: boolean;
  player: PlayerStats;
  streak: number;
  ghostId: string;
};

export type LeaderboardResponse = {
  type: 'leaderboard';
  rows: { rank: number; name: string; score: number; you: boolean }[];
  you: { rank: number; score: number } | null;
};

export type ErrorResponse = { status: 'error'; message: string };

export type ShareCommentResponse = {
  status: 'posted' | 'already';
  commentId?: string;
};
