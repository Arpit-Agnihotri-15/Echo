import type { Outcome } from './types';

/** Spoiler-safe result line: no moves, no room layout. Used by Copy and by the Reddit comment. */
export function shareText(opts: {
  day: number;
  outcome: Outcome;
  steps: number;
  assists: number;
  betrayals: number;
}): string {
  const result =
    opts.outcome === 'escaped'
      ? `Escaped in ${opts.steps} steps`
      : opts.outcome === 'dead'
        ? 'Fell'
        : 'Lost in time';
  const b = opts.betrayals;
  return `Echo #${opts.day} | ${result} | ${opts.assists} echoes helped | ${b} betrayal${b === 1 ? '' : 's'}`;
}
