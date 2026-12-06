import { describe, expect, it } from 'vitest';
import { betterRun, score, trustScore } from '../src/shared/scoring';
import { rankFor } from '../src/shared/config';

const base = {
  outcome: 'escaped' as const,
  steps: 7,
  par: 7,
  attempt: 2,
  assists: 1,
  unknownAssist: false,
  onlyForeignGhosts: false,
};

describe('scoring', () => {
  it('matches the PRD example (escape 100 + efficiency 50 + assist 15 = 165)', () => {
    expect(score(base).total).toBe(165);
  });
  it('efficiency drops 5 per step over par and floors at 0', () => {
    expect(score({ ...base, steps: 9 }).efficiency).toBe(40);
    expect(score({ ...base, steps: 40 }).efficiency).toBe(0);
    expect(score({ ...base, steps: 3 }).efficiency).toBe(50);
  });
  it('caps assists at 2', () => {
    expect(score({ ...base, assists: 5 }).assist).toBe(30);
  });
  it('gambler and clean sweep bonuses', () => {
    const s = score({
      ...base,
      attempt: 1,
      unknownAssist: true,
      onlyForeignGhosts: true,
    });
    expect(s.gambler).toBe(20);
    expect(s.cleanSweep).toBe(25);
  });
  it('clean sweep only on attempt 1', () => {
    expect(
      score({ ...base, attempt: 2, onlyForeignGhosts: true }).cleanSweep
    ).toBe(0);
  });
  it('failing a run scores zero', () => {
    expect(score({ ...base, outcome: 'dead' }).total).toBe(0);
  });
  it('ranks echoes: escaped > fallen > timeout, then fewer steps', () => {
    expect(
      betterRun(
        { outcome: 'escaped', steps: 20 },
        { outcome: 'dead', steps: 3 }
      )
    ).toBe(true);
    expect(
      betterRun({ outcome: 'dead', steps: 5 }, { outcome: 'timeout', steps: 2 })
    ).toBe(true);
    expect(
      betterRun(
        { outcome: 'escaped', steps: 8 },
        { outcome: 'escaped', steps: 9 }
      )
    ).toBe(true);
  });
  it('trust score and rank ladder', () => {
    expect(trustScore(3, 8)).toBeCloseTo(0.4);
    expect(rankFor(0).rank).toBe('Whisper');
    expect(rankFor(300).rank).toBe('Wraith');
    expect(rankFor(1500).nextRank).toBeNull();
  });
});
