/** Every tunable number lives here (PRD 4.7). */
export const CONFIG = {
  maxAttempts: 3,
  maxLineup: 3,
  maxSteps: 60,
  escapePoints: 100,
  efficiencyMax: 50,
  efficiencyPerStep: 5,
  efficiencySlack: 10,
  assistPoints: 15,
  assistCap: 2,
  gamblerPoints: 20,
  cleanSweepPoints: 25,
  unknownBelowSummons: 5,
  assistEchoPoints: 5,
  candidateSlots: 8,
  previewSteps: 6,
  restTokenEveryDays: 7,
} as const;

export const RANKS = [
  { name: 'Whisper', min: 0 },
  { name: 'Shade', min: 100 },
  { name: 'Wraith', min: 300 },
  { name: 'Specter', min: 700 },
  { name: 'Phantom', min: 1500 },
] as const;

export const rankFor = (points: number) => {
  let idx = 0;
  RANKS.forEach((r, i) => {
    if (points >= r.min) idx = i;
  });
  const cur = RANKS[idx]!;
  const next = RANKS[idx + 1] ?? null;
  return {
    rank: cur.name as string,
    nextRank: next ? (next.name as string) : null,
    toNext: next ? next.min - points : 0,
  };
};
