import { CONFIG } from './config';
import type { Outcome, ScoreBreakdown } from './types';

export type ScoreInput = {
  outcome: Outcome;
  steps: number;
  par: number;
  attempt: number;
  /** Number of distinct ghosts that earned an assist. */
  assists: number;
  /** An assisting ghost had fewer than 5 summons before this run. */
  unknownAssist: boolean;
  /** Lineup is non-empty and contains no ghost owned by the player. */
  onlyForeignGhosts: boolean;
};

export function score(i: ScoreInput): ScoreBreakdown {
  const zero = {
    escape: 0,
    efficiency: 0,
    assist: 0,
    gambler: 0,
    cleanSweep: 0,
    total: 0,
  };
  if (i.outcome !== 'escaped') return zero;
  const efficiency = Math.max(
    0,
    Math.min(
      CONFIG.efficiencyMax,
      CONFIG.efficiencyPerStep * (i.par + CONFIG.efficiencySlack - i.steps)
    )
  );
  const assist = CONFIG.assistPoints * Math.min(CONFIG.assistCap, i.assists);
  const gambler = i.unknownAssist ? CONFIG.gamblerPoints : 0;
  const cleanSweep =
    i.attempt === 1 && i.onlyForeignGhosts ? CONFIG.cleanSweepPoints : 0;
  const escape = CONFIG.escapePoints;
  return {
    escape,
    efficiency,
    assist,
    gambler,
    cleanSweep,
    total: escape + efficiency + assist + gambler + cleanSweep,
  };
}

const OUTCOME_RANK: Record<Outcome, number> = {
  escaped: 2,
  dead: 1,
  timeout: 0,
};

/** Ranking for publishing the echo: escaped > fallen > timeout, then fewer steps. */
export function betterRun(
  a: { outcome: Outcome; steps: number },
  b: { outcome: Outcome; steps: number }
): boolean {
  if (OUTCOME_RANK[a.outcome] !== OUTCOME_RANK[b.outcome]) {
    return OUTCOME_RANK[a.outcome] > OUTCOME_RANK[b.outcome];
  }
  return a.steps < b.steps;
}

export const trustScore = (assists: number, summons: number) =>
  (assists + 1) / (summons + 2);
