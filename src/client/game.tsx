import './index.css';
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import { CONFIG } from '../shared/config';
import { bossHeadline } from '../shared/rooms';
import { shareText } from '../shared/share';
import { simulate, toTrajectory, findTile } from '../shared/sim';
import type {
  ShareCommentResponse,
  GhostCard,
  InitResponse,
  LeaderboardResponse,
  Move,
  RunResponse,
  SimResult,
} from '../shared/types';
import { getJson, ping, postJson } from './api';
import { setSound, sfx, soundOn } from './audio';
import { Board, MiniTrail, ghostColor, type BoardGhost } from './Board';

type Screen =
  | 'loading'
  | 'error'
  | 'legacy'
  | 'briefing'
  | 'select'
  | 'play'
  | 'reveal'
  | 'result'
  | 'board'
  | 'help';
type Played = {
  run: RunResponse | null;
  sim: SimResult;
  moves: string;
  lineup: GhostCard[];
  practice: boolean;
};

const outcomeText = {
  escaped: 'Escaped',
  dead: 'Fell',
  timeout: 'Lost in time',
} as const;

const toBoardGhosts = (
  room: InitResponse['room'],
  cards: GhostCard[]
): BoardGhost[] =>
  cards.map((c) => ({
    id: c.id,
    traj: toTrajectory(room, c.moves),
    color: ghostColor(c.owner, c.kind),
    label: c.owner,
  }));

function Header({
  init,
  sound,
  onSound,
  onHelp,
}: {
  init: InitResponse;
  sound: boolean;
  onSound: () => void;
  onHelp: () => void;
}) {
  return (
    <div className="row between">
      <div>
        <div className="muted mono">ECHO #{init.day}</div>
        <h2>{init.room.name}</h2>
      </div>
      <div className="row">
        <button
          className="btn"
          style={{ minHeight: 44, padding: '0 12px' }}
          onClick={onHelp}
          aria-label="How to play"
        >
          ?
        </button>
        <button
          className="btn"
          style={{ minHeight: 44, padding: '0 12px' }}
          onClick={onSound}
          aria-pressed={sound}
          aria-label="Toggle sound"
        >
          {sound ? '🔊' : '🔈'}
        </button>
      </div>
    </div>
  );
}

function Dots({ left }: { left: number }) {
  return (
    <div className="dots" role="img" aria-label={`${left} attempts left`}>
      {Array.from({ length: CONFIG.maxAttempts }, (_, i) => (
        <i key={i} className={i < left ? 'on' : ''} />
      ))}
    </div>
  );
}

function Legacy({
  init,
  onContinue,
}: {
  init: InitResponse;
  onContinue: () => void;
}) {
  const l = init.legacy!;
  return (
    <div
      className="col"
      style={{ alignItems: 'center', textAlign: 'center', paddingTop: 24 }}
    >
      <svg
        className="floaty"
        width="110"
        height="110"
        viewBox="0 0 40 40"
        aria-hidden="true"
      >
        <path
          d="M6 34 V18 a14 14 0 0 1 28 0 V34 l-4.7 -3.5 l-4.7 3.5 l-4.6 -3.5 l-4.7 3.5 l-4.6 -3.5 z"
          fill="#8f84f0"
        />
        <circle cx="15" cy="18" r="2.4" fill="#14122b" />
        <circle cx="25" cy="18" r="2.4" fill="#14122b" />
      </svg>
      <h2>While you were away</h2>
      <p>
        Your echo helped <b>{l.assists}</b> Redditor{l.assists === 1 ? '' : 's'}{' '}
        escape.
      </p>
      <p className="muted">
        It was summoned {l.summons} time{l.summons === 1 ? '' : 's'}.
      </p>
      {l.betrayals > 0 && (
        <p className="callout bad">
          Your echo was a little mischievous: {l.betrayals} player
          {l.betrayals === 1 ? '' : 's'} fell for it.
        </p>
      )}
      <div className="card" style={{ width: '100%' }}>
        <div className="row between">
          <b>{init.player.rank}</b>
          <span className="muted mono">{init.player.echoPoints} pts</span>
        </div>
        <div className="bar" style={{ marginTop: 8 }}>
          <div style={{ width: `${rankPct(init)}%` }} />
        </div>
      </div>
      <button className="btn primary" onClick={onContinue}>
        Continue
      </button>
    </div>
  );
}

const rankPct = (init: InitResponse) =>
  init.player.nextRank
    ? Math.min(
        100,
        Math.round(
          (init.player.echoPoints /
            (init.player.echoPoints + init.player.toNext)) *
            100
        )
      )
    : 100;

function Help({ onBack }: { onBack: () => void }) {
  const items = [
    [
      'Echo',
      'Every run leaves a ghost. Tap “Hold & finish” to leave an echo standing on a plate. Next attempt it holds the door while you walk through.',
    ],
    [
      'Plate',
      'A plate opens its matching door while anyone stands on it, you or a ghost. Ghosts pass through walls and doors. The door reacts one step later.',
    ],
    [
      'Trap',
      'Coral “!” plates arm the spikes. A ghost standing on one can get you killed. Check who you bring: your echo might help you, or betray you.',
    ],
  ];
  return (
    <div className="col">
      <h2>How to play</h2>
      {items.map(([t, d]) => (
        <div className="card" key={t}>
          <b>{t}</b>
          <p className="muted">{d}</p>
        </div>
      ))}
      <p className="muted">
        Turn-based: no timers. Arrow keys / WASD, swipe, or the pad. Space
        waits. Enter = Hold &amp; finish. 3 attempts a day.
      </p>
      <button className="btn primary" onClick={onBack}>
        Got it
      </button>
    </div>
  );
}

function Briefing({
  init,
  attemptsLeft,
  onSelect,
  onPractice,
  onBoard,
  onAnon,
  anon,
}: {
  init: InitResponse;
  attemptsLeft: number;
  onSelect: () => void;
  onPractice: () => void;
  onBoard: () => void;
  onAnon: () => void;
  anon: boolean;
}) {
  const start = findTile(init.room, 'S');
  return (
    <div className="col">
      <Board room={init.room} step={0} player={start} ghosts={[]} />
      {bossHeadline(init.room, init.haunt) && (
        <p className="callout good" role="status">
          {bossHeadline(init.room, init.haunt)}
        </p>
      )}
      <p className="callout">{init.room.hint}</p>
      <div className="row between">
        <span className="muted">Par {init.room.par} steps</span>
        <Dots left={attemptsLeft} />
      </div>
      <div className="card col" style={{ gap: 6 }}>
        <div className="row between">
          <span className="muted">Haunt Meter</span>
          <b className="mono">{init.community.mood}</b>
        </div>
        <div
          className="bar"
          role="progressbar"
          aria-label="Haunt Meter progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={init.community.pct}
        >
          <div style={{ width: `${init.community.pct}%` }} />
        </div>
        <span className="muted">
          {init.community.nextMood
            ? `${init.community.toNext} more escapes in this subreddit to reach ${init.community.nextMood}.`
            : init.community.blurb}{' '}
          {init.haunt} escaped this room.
        </span>
      </div>
      {!init.loggedIn && (
        <p className="callout bad">
          Log in to Reddit to save echoes and scores. You can still practice.
        </p>
      )}
      {init.loggedIn && attemptsLeft > 0 && (
        <button className="btn primary" onClick={onSelect}>
          Choose ghosts
        </button>
      )}
      <button className="btn" onClick={onPractice}>
        Practice (no score)
      </button>
      <div className="row between">
        <button className="btn" style={{ minHeight: 44 }} onClick={onBoard}>
          Leaderboard
        </button>
        {init.loggedIn && (
          <button
            className="btn"
            style={{ minHeight: 44 }}
            aria-pressed={anon}
            onClick={onAnon}
          >
            {anon ? 'Anonymous echo: on' : 'Anonymous echo: off'}
          </button>
        )}
      </div>
    </div>
  );
}

function Select({
  init,
  picked,
  toggle,
  onStart,
  onBack,
  practice,
}: {
  init: InitResponse;
  picked: string[];
  toggle: (id: string) => void;
  onStart: () => void;
  onBack: () => void;
  practice: boolean;
}) {
  const hasOthers = init.cards.some((c) => c.kind === 'player');
  return (
    <div className="col">
      <div className="row between">
        <h2>Who do you trust today?</h2>
        <span className="mono muted">
          {picked.length}/{CONFIG.maxLineup}
        </span>
      </div>
      {!hasOthers && (
        <p className="muted">
          You are the first to enter today. Archive echoes are labelled and
          always solve the room.
        </p>
      )}
      {init.cards.map((c) => {
        const on = picked.includes(c.id);
        return (
          <button
            key={c.id}
            className="gcard"
            aria-pressed={on}
            onClick={() => toggle(c.id)}
          >
            <MiniTrail
              room={init.room}
              moves={c.moves}
              color={ghostColor(c.owner, c.kind)}
            />
            <div className="col" style={{ gap: 6 }}>
              <b>{c.kind === 'archive' ? `⚙ Archive echo` : c.owner}</b>
              <span className="muted">{c.label}</span>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {c.kind !== 'archive' && (
                  <span
                    className={`tag ${c.outcome === 'escaped' ? 'good' : c.outcome === 'dead' ? 'bad' : ''}`}
                  >
                    {outcomeText[c.outcome]}
                  </span>
                )}
                <span className="tag">{c.steps} steps</span>
                {c.kind !== 'archive' && c.kind !== 'self' && (
                  <span className="tag">
                    Trust{' '}
                    {c.trust === null
                      ? 'Unknown'
                      : `${Math.round(c.trust * 100)}%`}
                  </span>
                )}
                {c.betrayals > 0 && (
                  <span className="tag bad">
                    {c.betrayals} betrayal{c.betrayals === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            </div>
          </button>
        );
      })}
      <button className="btn primary" onClick={onStart}>
        {practice ? 'Start practice' : 'Start attempt'}
      </button>
      <button className="btn" onClick={onBack}>
        Back
      </button>
    </div>
  );
}

function Play({
  init,
  lineup,
  onDone,
}: {
  init: InitResponse;
  lineup: GhostCard[];
  onDone: (moves: string, early: boolean) => void;
}) {
  const room = init.room;
  const [moves, setMoves] = useState<Move[]>([]);
  const [said, setSaid] = useState('');
  const sent = useRef(false);
  const ghosts = useMemo(() => toBoardGhosts(room, lineup), [room, lineup]);
  const sim = useMemo(
    () =>
      simulate(
        room,
        moves,
        ghosts.map((g) => g.traj)
      ),
    [room, moves, ghosts]
  );
  const over = sim.outcome !== 'timeout' || moves.length >= room.maxSteps;
  const player = sim.path[sim.path.length - 1]!;

  const finish = useCallback(
    (early: boolean) => {
      if (sent.current) return;
      sent.current = true;
      onDone(moves.join(''), early);
    },
    [moves, onDone]
  );

  const move = useCallback(
    (m: Move) => {
      if (over || sent.current) return;
      setMoves((prev) => {
        const next = [...prev, m];
        const r = simulate(
          room,
          next,
          ghosts.map((g) => g.traj)
        );
        const eff = r.effective[r.effective.length - 1];
        if (m !== '.' && eff === '.') setSaid('Bump. That cost a step.');
        else setSaid(`Step ${next.length}`);
        sfx.step();
        return next;
      });
    },
    [over, room, ghosts]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, Move> = {
        ArrowUp: 'U',
        w: 'U',
        ArrowDown: 'D',
        s: 'D',
        ArrowLeft: 'L',
        a: 'L',
        ArrowRight: 'R',
        d: 'R',
        ' ': '.',
      };
      const m = map[e.key];
      if (m) {
        e.preventDefault();
        move(m);
      } else if (e.key === 'Enter' && moves.length > 0) {
        e.preventDefault();
        finish(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, finish, moves.length]);

  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => finish(false), 650);
    return () => clearTimeout(t);
  }, [over, finish]);

  return (
    <div className="col">
      <div className="row between">
        <span className="mono">
          Step {moves.length}/{room.maxSteps}
        </span>
        <span className="muted">Par {room.par}</span>
      </div>
      <Board
        room={room}
        step={moves.length}
        player={player}
        ghosts={ghosts}
        trails={moves.length === 0}
        dead={sim.outcome === 'dead'}
        onSwipe={move}
      />
      <div className="sr" aria-live="polite">
        {said}
      </div>
      {over && (
        <p className={`callout ${sim.outcome === 'escaped' ? 'good' : 'bad'}`}>
          {sim.outcome === 'escaped'
            ? 'Out! Replaying what the ghosts did…'
            : sim.outcome === 'dead'
              ? 'You fell. Your echo will warn the next Redditor.'
              : 'Out of time.'}
        </p>
      )}
      <div className="dpad" role="group" aria-label="Move">
        <span />
        <button aria-label="Up" onClick={() => move('U')}>
          ▲
        </button>
        <span />
        <button aria-label="Left" onClick={() => move('L')}>
          ◀
        </button>
        <button aria-label="Wait" onClick={() => move('.')}>
          •
        </button>
        <button aria-label="Right" onClick={() => move('R')}>
          ▶
        </button>
        <span />
        <button aria-label="Down" onClick={() => move('D')}>
          ▼
        </button>
        <span />
      </div>
      <button
        className="btn"
        disabled={moves.length === 0 || over}
        onClick={() => finish(true)}
      >
        Hold &amp; finish (leave an echo here)
      </button>
    </div>
  );
}

function Reveal({
  init,
  played,
  onDone,
}: {
  init: InitResponse;
  played: Played;
  onDone: () => void;
}) {
  const room = init.room;
  const ghosts = useMemo(
    () => toBoardGhosts(room, played.lineup),
    [room, played.lineup]
  );
  const [t, setT] = useState(0);
  const total = played.sim.steps;
  const reduced =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    const id = setInterval(
      () => setT((x) => Math.min(total, x + 1)),
      reduced ? 120 : 420
    );
    return () => clearInterval(id);
  }, [total, reduced]);
  const events = played.run?.events ?? [];
  const here = events.find((e) => e.t === t);
  useEffect(() => {
    if (here) {
      if (here.type === 'assist') sfx.assist();
      else sfx.betray();
    } else if (t > 0) sfx.step();
    if (t === total && played.sim.outcome === 'escaped') sfx.escape();
  }, [t, here, total, played.sim.outcome]);
  const flash = here ? { ghostId: here.ghostId, kind: here.type } : null;
  const done = t >= total;
  return (
    <div className="col">
      <h2>What the ghosts did</h2>
      <Board
        room={room}
        step={t}
        player={played.sim.path[Math.min(t, played.sim.path.length - 1)]!}
        ghosts={ghosts}
        dead={played.sim.outcome === 'dead' && done}
        flash={flash}
      />
      <div style={{ minHeight: 48 }} aria-live="polite">
        {here?.type === 'assist' && (
          <p className="callout good">
            {here.owner}'s echo held the door for you.
          </p>
        )}
        {here?.type === 'betray' && (
          <p className="callout bad">
            {here.owner}'s echo stood on the wrong plate. Ouch.
          </p>
        )}
      </div>
      <div className="row between">
        <span className="mono muted">
          Step {t}/{total}
        </span>
        <button
          className="btn"
          style={{ minHeight: 44 }}
          onClick={() => setT(total)}
        >
          Skip
        </button>
      </div>
      <button className="btn primary" disabled={!done} onClick={onDone}>
        See score
      </button>
    </div>
  );
}

function Result({
  init,
  played,
  attemptsLeft,
  bestScore,
  published,
  onTry,
  onDone,
  onBoard,
  onPractice,
}: {
  init: InitResponse;
  played: Played | null;
  attemptsLeft: number;
  bestScore: number;
  published: boolean;
  onTry: () => void;
  onDone: () => void;
  onBoard: () => void;
  onPractice: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const player = played?.run?.player ?? init.player;
  const streak = played?.run?.streak ?? player.streak;
  const run = played?.run ?? null;
  const assists = run?.events.filter((e) => e.type === 'assist').length ?? 0;
  const betrayals = run?.events.filter((e) => e.type === 'betray').length ?? 0;
  const share = run
    ? shareText({
        day: init.day,
        outcome: run.outcome,
        steps: run.steps,
        assists,
        betrayals,
      })
    : `Echo #${init.day} | Best score ${bestScore}`;
  const [commentState, setCommentState] = useState<
    'idle' | 'posting' | 'posted' | 'error'
  >('idle');
  const postComment = async () => {
    setCommentState('posting');
    try {
      await postJson<ShareCommentResponse>('/api/share-comment');
      setCommentState('posted');
      ping('shares');
    } catch {
      setCommentState('error');
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(share);
      setCopied(true);
      ping('shares');
    } catch {
      setCopied(false);
    }
  };
  const pct = rankPct({ ...init, player });
  return (
    <div className="col">
      {played?.practice ? (
        <h2>Practice: {outcomeText[played.sim.outcome]}</h2>
      ) : (
        <h2>{run ? outcomeText[run.outcome] : 'Back already?'}</h2>
      )}
      {run && (
        <div className="card col" style={{ gap: 4 }}>
          <div className="big">{run.score.total}</div>
          <table>
            <tbody>
              <tr>
                <td>Escape</td>
                <td>{run.score.escape}</td>
              </tr>
              <tr>
                <td>Efficiency (par {init.room.par})</td>
                <td>{run.score.efficiency}</td>
              </tr>
              <tr>
                <td>Assists</td>
                <td>{run.score.assist}</td>
              </tr>
              <tr>
                <td>Gambler bonus</td>
                <td>{run.score.gambler}</td>
              </tr>
              <tr>
                <td>Clean sweep</td>
                <td>{run.score.cleanSweep}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {played?.practice && (
        <p className="muted">Practice runs give no score and leave no echo.</p>
      )}
      {run?.outcome === 'dead' && (
        <p className="callout bad">
          You fell. Your echo will warn the next Redditor.
        </p>
      )}
      <div className="card col" style={{ gap: 6 }}>
        <div className="row between">
          <b>Best today: {bestScore}</b>
          <span className="mono">{player.rank}</span>
        </div>
        <div className="bar">
          <div style={{ width: `${pct}%` }} />
        </div>
        <span className="muted">
          {player.nextRank
            ? `${player.toNext} pts to ${player.nextRank}`
            : 'Top rank reached'}{' '}
          · Streak{' '}
          {streak > 0
            ? `${streak} day${streak === 1 ? '' : 's'}`
            : 'none. Come back tomorrow to start a streak.'}
        </span>
      </div>
      {published && (
        <p className="callout good">
          Your echo is published. Come back tomorrow to see who it helped.
        </p>
      )}
      <div className="row between">
        <span className="muted">Attempts left</span>
        <Dots left={attemptsLeft} />
      </div>
      {init.loggedIn && attemptsLeft > 0 && !published && (
        <button className="btn primary" onClick={onTry}>
          Try again
        </button>
      )}
      {init.loggedIn &&
        !published &&
        ((played && !played.practice) || bestScore > 0 || init.published) && (
          <button className="btn" onClick={onDone}>
            Done for today (publish my echo)
          </button>
        )}
      <div className="row between">
        <button className="btn" style={{ minHeight: 44 }} onClick={copy}>
          {copied ? 'Copied!' : 'Copy result'}
        </button>
        <button className="btn" style={{ minHeight: 44 }} onClick={onBoard}>
          Leaderboard
        </button>
        <button className="btn" style={{ minHeight: 44 }} onClick={onPractice}>
          Practice
        </button>
      </div>
      {init.loggedIn && run && !played?.practice && (
        <>
          <button
            className="btn"
            style={{ minHeight: 44 }}
            onClick={postComment}
            disabled={commentState === 'posting' || commentState === 'posted'}
          >
            {commentState === 'posting'
              ? 'Posting...'
              : commentState === 'posted'
                ? 'Posted as a comment'
                : 'Post result as a comment'}
          </button>
          {commentState === 'error' && (
            <p className="callout bad" role="alert">
              Could not post the comment. You can still copy the result.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Board20({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  useEffect(() => {
    getJson<LeaderboardResponse>('/api/leaderboard')
      .then(setData)
      .catch(() => undefined);
  }, []);
  return (
    <div className="col">
      <h2>Today's leaderboard</h2>
      {!data && <p className="muted">Loading…</p>}
      {data && data.rows.length === 0 && (
        <p className="muted">No escapes yet. Be the first.</p>
      )}
      {data?.rows.map((r) => (
        <div
          key={r.rank}
          className="card row between"
          style={r.you ? { borderColor: 'var(--player)' } : undefined}
        >
          <span className="mono">{r.rank}.</span>
          <span style={{ flex: 1 }}>{r.name}</span>
          <b className="mono">{r.score}</b>
        </div>
      ))}
      {data?.you && data.you.rank > 20 && (
        <div className="card row between">
          <span className="mono">{data.you.rank}.</span>
          <span style={{ flex: 1 }}>You</span>
          <b className="mono">{data.you.score}</b>
        </div>
      )}
      <button className="btn primary" onClick={onBack}>
        Back
      </button>
    </div>
  );
}

function App() {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [err, setErr] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [practice, setPractice] = useState(false);
  const [played, setPlayed] = useState<Played | null>(null);
  const [lineup, setLineup] = useState<GhostCard[]>([]);
  const [sound, setSoundState] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [published, setPublished] = useState(false);
  const [anon, setAnon] = useState(false);
  const [back, setBack] = useState<Screen>('briefing');
  const openedAt = useRef(0);

  const load = useCallback(async (first: boolean) => {
    try {
      const d = await getJson<InitResponse>('/api/init');
      setInit(d);
      setAttemptsLeft(d.attemptsLeft);
      setBestScore(d.bestScore);
      setPublished(d.published);
      setAnon(d.player.anonymous);
      if (first)
        setScreen(
          d.legacy
            ? 'legacy'
            : d.loggedIn && d.attemptsLeft === 0
              ? 'result'
              : 'briefing'
        );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load');
      setScreen('error');
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(true);
  }, [load]);

  if (screen === 'loading' || !init) {
    return (
      <div className="app">
        <div className="col" style={{ paddingTop: 80, alignItems: 'center' }}>
          <h1>ECHO</h1>
          <p className="muted">
            {screen === 'error' ? err : 'Waking the ghosts…'}
          </p>
          {screen === 'error' && (
            <button
              className="btn primary"
              onClick={() => {
                setScreen('loading');
                void load(true);
              }}
            >
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  const toggleSound = () => {
    const n = !sound;
    setSoundState(n);
    setSound(n);
  };
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id)
        ? p.filter((x) => x !== id)
        : p.length < CONFIG.maxLineup
          ? [...p, id]
          : p
    );
  const goSelect = async (pr: boolean) => {
    setPractice(pr);
    setPicked([]);
    await load(false);
    ping('ghostSelect');
    setScreen('select');
  };
  const openHelp = () => {
    setBack(screen === 'help' ? 'briefing' : screen);
    setScreen('help');
  };

  const onDone = async (moves: string, early: boolean) => {
    const cards = init.cards.filter((c) => picked.includes(c.id));
    const ghosts = cards.map((c) => toTrajectory(init.room, c.moves));
    const intended = moves.split('') as Move[];
    if (practice || !init.loggedIn || attemptsLeft <= 0) {
      const sim = simulate(init.room, intended, ghosts);
      setPlayed({ run: null, sim, moves, lineup: cards, practice: true });
      setScreen('reveal');
      return;
    }
    try {
      const run = await postJson<RunResponse>('/api/run', {
        attempt: CONFIG.maxAttempts - attemptsLeft + 1,
        intended: moves,
        lineup: picked,
        finishedEarly: early,
        openedAt: openedAt.current,
      });
      const sim = simulate(
        init.room,
        run.effective.split('') as Move[],
        ghosts
      );
      setPlayed({
        run,
        sim: { ...sim, outcome: run.outcome, steps: run.steps },
        moves,
        lineup: cards,
        practice: false,
      });
      setAttemptsLeft(run.attemptsLeft);
      setBestScore(run.bestScore);
      setPublished(run.published);
      setInit((i) => (i ? { ...i, player: run.player } : i));
      setScreen('reveal');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Submit failed');
      setScreen('error');
    }
  };

  const toggleAnon = async () => {
    const n = !anon;
    setAnon(n);
    await postJson('/api/settings', { anonymous: n }).catch(() => undefined);
  };
  const finishDay = async () => {
    await postJson('/api/finish').catch(() => undefined);
    setPublished(true);
    await load(false);
  };

  return (
    <div className="app">
      <Header
        init={init}
        sound={sound || soundOn()}
        onSound={toggleSound}
        onHelp={openHelp}
      />
      {screen === 'legacy' && (
        <Legacy
          init={init}
          onContinue={() => {
            void postJson('/api/legacy/seen').catch(() => undefined);
            ping('legacyViewed');
            setScreen(attemptsLeft === 0 ? 'result' : 'briefing');
          }}
        />
      )}
      {screen === 'help' && <Help onBack={() => setScreen(back)} />}
      {screen === 'briefing' && (
        <Briefing
          init={init}
          attemptsLeft={attemptsLeft}
          anon={anon}
          onAnon={toggleAnon}
          onSelect={() => void goSelect(false)}
          onPractice={() => void goSelect(true)}
          onBoard={() => {
            setBack('briefing');
            setScreen('board');
          }}
        />
      )}
      {screen === 'select' && (
        <Select
          init={init}
          picked={picked}
          toggle={toggle}
          practice={practice}
          onBack={() =>
            setScreen(attemptsLeft === 0 && played ? 'result' : 'briefing')
          }
          onStart={() => {
            ping('attemptStarted');
            openedAt.current = Date.now();
            setLineup(init.cards.filter((c) => picked.includes(c.id)));
            setScreen('play');
          }}
        />
      )}
      {screen === 'play' && (
        <Play
          key={`${attemptsLeft}-${picked.join()}-${practice}`}
          init={init}
          lineup={lineup}
          onDone={(m, e) => void onDone(m, e)}
        />
      )}
      {screen === 'reveal' && played && (
        <Reveal
          init={init}
          played={played}
          onDone={() => setScreen('result')}
        />
      )}
      {screen === 'result' && (
        <Result
          init={init}
          played={played}
          attemptsLeft={attemptsLeft}
          bestScore={bestScore}
          published={published}
          onTry={() => void goSelect(false)}
          onDone={() => void finishDay()}
          onBoard={() => {
            setBack('result');
            setScreen('board');
          }}
          onPractice={() => void goSelect(true)}
        />
      )}
      {screen === 'board' && <Board20 onBack={() => setScreen(back)} />}
      {screen === 'error' && (
        <div className="col">
          <p className="callout bad">{err}</p>
          <button
            className="btn primary"
            onClick={() => {
              setScreen('briefing');
              void load(false);
            }}
          >
            Back
          </button>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
