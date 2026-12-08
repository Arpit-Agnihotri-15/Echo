import { describe, expect, it } from 'vitest';
import { hauntStatus, HAUNT_MILESTONES } from '../src/shared/community';
import { shareText } from '../src/shared/share';
import { selectCandidates, type Raw } from '../src/server/core/ghosts';
import { CONFIG } from '../src/shared/config';
import { roomById } from '../src/shared/rooms';

describe('Haunt Meter milestones', () => {
  it('starts quiet and unlocks each mood at its threshold', () => {
    expect(hauntStatus(0).mood).toBe('Quiet');
    expect(hauntStatus(24).mood).toBe('Quiet');
    expect(hauntStatus(25).mood).toBe('Restless');
    expect(hauntStatus(99).mood).toBe('Restless');
    expect(hauntStatus(100).mood).toBe('Haunted');
    expect(hauntStatus(250).mood).toBe('Poltergeist');
    expect(hauntStatus(500).mood).toBe('Legion');
    expect(hauntStatus(1000).mood).toBe('Cursed');
  });

  it('reports progress to the next mood', () => {
    const s = hauntStatus(40);
    expect(s.nextMood).toBe('Haunted');
    expect(s.toNext).toBe(60);
    expect(s.pct).toBe(20);
    expect(hauntStatus(25).pct).toBe(0);
  });

  it('tops out cleanly and survives bad input', () => {
    const top = hauntStatus(99999);
    expect(top.nextMood).toBeNull();
    expect(top.toNext).toBe(0);
    expect(top.pct).toBe(100);
    expect(hauntStatus(-5).total).toBe(0);
    expect(hauntStatus(Number.NaN).mood).toBe('Quiet');
  });

  it('has strictly increasing thresholds', () => {
    for (let i = 1; i < HAUNT_MILESTONES.length; i++)
      expect(HAUNT_MILESTONES[i]!.at).toBeGreaterThan(HAUNT_MILESTONES[i - 1]!.at);
  });
});

describe('share text', () => {
  it('is spoiler-safe and pluralises', () => {
    expect(
      shareText({ day: 4, outcome: 'escaped', steps: 11, assists: 2, betrayals: 1 })
    ).toBe('Echo #4 | Escaped in 11 steps | 2 echoes helped | 1 betrayal');
    expect(
      shareText({ day: 4, outcome: 'dead', steps: 3, assists: 0, betrayals: 2 })
    ).toBe('Echo #4 | Fell | 0 echoes helped | 2 betrayals');
    expect(
      shareText({ day: 4, outcome: 'timeout', steps: 60, assists: 0, betrayals: 0 })
    ).toContain('Lost in time');
  });
});

const ghost = (id: string, over: Partial<Raw> = {}): Raw => ({
  id,
  owner: `u/${id}`,
  ownerId: `t2_${id}`,
  kind: 'player',
  label: '',
  outcome: 'escaped',
  steps: 10,
  moves: 'RRRR',
  trust: null,
  summons: 0,
  betrayals: 0,
  createdAt: 1,
  assists: 0,
  hidden: false,
  ...over,
});
const archive = (room: ReturnType<typeof roomById>) =>
  room.archive.map((a, i) =>
    ghost(`archive-${i + 1}`, {
      kind: 'archive',
      ownerId: 'archive',
      owner: 'Archive echo',
      label: a.label,
      outcome: 'timeout',
    })
  );
const crowd = (n: number) =>
  Array.from({ length: n }, (_, i) => ghost(`p${i}`, { createdAt: i, steps: 5 + i }));

describe('ghost candidate selection', () => {
  it('never offers more than the slot limit', () => {
    const room = roomById(1);
    const out = selectCandidates([...archive(room), ...crowd(30)], 'p', 'v', 1, []);
    expect(out.length).toBeLessThanOrEqual(CONFIG.candidateSlots);
  });

  it('keeps at least one archive echo even in a crowded pool', () => {
    const room = roomById(1);
    const out = selectCandidates([...archive(room), ...crowd(30)], 'p', 'v', 1, []);
    expect(out.some((g) => g.kind === 'archive')).toBe(true);
  });

  it('keeps all three Perfect echoes for the Friday boss even when crowded', () => {
    const room = roomById(9);
    const out = selectCandidates([...archive(room), ...crowd(30)], 'p', 'v', 1, []);
    const perfect = out.filter((g) => g.label.startsWith('Perfect'));
    expect(perfect).toHaveLength(3);
    expect(out.length).toBeLessThanOrEqual(CONFIG.candidateSlots);
  });

  it('fills spare slots with the remaining archive echoes when the pool is empty', () => {
    const room = roomById(9);
    const out = selectCandidates(archive(room), 'p', 'v', 1, []);
    expect(out).toHaveLength(room.archive.length);
  });

  it('hides hidden ghosts, own ghosts and already-used ghosts', () => {
    const room = roomById(1);
    const pool = [
      ...archive(room),
      ghost('a', { hidden: true }),
      ghost('mine', { ownerId: 't2_viewer' }),
      ghost('used'),
      ghost('ok'),
    ];
    const ids = selectCandidates(pool, 'p', 't2_viewer', 1, ['used']).map((g) => g.id);
    expect(ids).toContain('ok');
    expect(ids).not.toContain('a');
    expect(ids).not.toContain('mine');
    expect(ids).not.toContain('used');
  });

  it('prefers trusted ghosts and shows fresh ones as unknown', () => {
    const room = roomById(1);
    const pool = [
      ...archive(room),
      ghost('trusted', { trust: 0.9, summons: 10 }),
      ghost('meh', { trust: 0.2, summons: 10 }),
      ghost('new', { trust: null }),
    ];
    const out = selectCandidates(pool, 'p', 'v', 1, []);
    expect(out[0]!.id).toBe('trusted');
    expect(out.find((g) => g.id === 'new')!.trust).toBeNull();
  });

  it('is deterministic for the same viewer and attempt', () => {
    const room = roomById(1);
    const pool = [...archive(room), ...crowd(20)];
    const a = selectCandidates(pool, 'p', 'v', 2, []).map((g) => g.id);
    const b = selectCandidates(pool, 'p', 'v', 2, []).map((g) => g.id);
    expect(a).toEqual(b);
  });
});
