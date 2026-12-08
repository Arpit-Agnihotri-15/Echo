/** Haunt Meter: every escape in the subreddit adds one. Milestones set the community's mood. */
export const HAUNT_MILESTONES = [
  { at: 0, mood: 'Quiet', blurb: 'The crypt is calm. For now.' },
  { at: 25, mood: 'Restless', blurb: 'Something stirs in the walls.' },
  { at: 100, mood: 'Haunted', blurb: 'The echoes are getting bold.' },
  { at: 250, mood: 'Poltergeist', blurb: 'Doors slam on their own.' },
  { at: 500, mood: 'Legion', blurb: 'Too many echoes to count.' },
  { at: 1000, mood: 'Cursed', blurb: 'The whole subreddit is haunted.' },
] as const;

export type CommunityStatus = {
  /** Escapes by everyone in this subreddit, all time. */
  total: number;
  mood: string;
  blurb: string;
  nextMood: string | null;
  /** Escapes still needed for the next mood (0 at the top). */
  toNext: number;
  /** Progress through the current tier, 0-100. */
  pct: number;
};

export function hauntStatus(totalRaw: number): CommunityStatus {
  const total = Math.max(0, Math.floor(Number.isFinite(totalRaw) ? totalRaw : 0));
  let idx = 0;
  HAUNT_MILESTONES.forEach((m, i) => {
    if (total >= m.at) idx = i;
  });
  const cur = HAUNT_MILESTONES[idx]!;
  const next = HAUNT_MILESTONES[idx + 1] ?? null;
  const pct = next
    ? Math.min(100, Math.round(((total - cur.at) / (next.at - cur.at)) * 100))
    : 100;
  return {
    total,
    mood: cur.mood,
    blurb: cur.blurb,
    nextMood: next ? next.mood : null,
    toNext: next ? next.at - total : 0,
    pct,
  };
}
