import { useMemo, useRef, type PointerEvent } from 'react';
import { findTile, roomSize } from '../shared/sim';
import type { Pos, Room, Trajectory } from '../shared/types';

export type BoardGhost = {
  id: string;
  traj: Trajectory;
  color: string;
  label: string;
};
const T = 40;

export const ghostColor = (owner: string, kind: string) => {
  if (kind === 'archive') return '#7d93b5';
  let h = 0;
  for (const c of owner) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${230 + (h % 110)}, 75%, 72%)`;
};

const doorsOf = (room: Room) => Object.keys(room.links);

type Props = {
  room: Room;
  step: number;
  player: Pos;
  ghosts: BoardGhost[];
  trails?: boolean;
  dead?: boolean;
  flash?: { ghostId: string; kind: 'assist' | 'betray' } | null;
  onSwipe?: (dir: 'U' | 'D' | 'L' | 'R') => void;
};

export function Board({
  room,
  step,
  player,
  ghosts,
  trails,
  dead,
  flash,
  onSwipe,
}: Props) {
  const { w, h } = roomSize(room);
  const start = useMemo(() => findTile(room, 'S'), [room]);
  const tileAt = (x: number, y: number) => room.grid[y]?.[x] ?? '#';

  // occupancy at end of `step` decides what is open / armed right now
  const occ: Pos[] = [
    player,
    ...ghosts.flatMap((g) => (g.traj[step] ? [g.traj[step]!] : [])),
  ];
  const on = (plate: string) => occ.some((p) => tileAt(p.x, p.y) === plate);
  const doorOpen = (d: string) => !!room.links[d] && on(room.links[d]!);
  const armed = (s: string) => !!room.trapLinks[s] && on(room.trapLinks[s]!);

  const origin = useRef({ x: 0, y: 0 });
  const onDown = (e: PointerEvent) => {
    origin.current.x = e.clientX;
    origin.current.y = e.clientY;
  };
  const onUp = (e: PointerEvent) => {
    const dx = e.clientX - origin.current.x,
      dy = e.clientY - origin.current.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    onSwipe?.(
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U'
    );
  };

  const cells = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = tileAt(x, y);
      const px = x * T,
        py = y * T;
      if (ch === '#') continue;
      cells.push(
        <rect
          key={`f${x}${y}`}
          x={px + 1}
          y={py + 1}
          width={T - 2}
          height={T - 2}
          rx={5}
          fill="#2a2660"
        />
      );
      if (ch === 'S')
        cells.push(
          <rect
            key={`s${x}${y}`}
            x={px + 5}
            y={py + 5}
            width={T - 10}
            height={T - 10}
            rx={6}
            fill="none"
            stroke="#12b5a6"
            strokeWidth={2}
          />
        );
      if (ch === 'E')
        cells.push(
          <g key={`e${x}${y}`}>
            <rect
              x={px + 6}
              y={py + 6}
              width={T - 12}
              height={T - 12}
              rx={7}
              fill="#e8a33d"
            />
            <text
              x={px + T / 2}
              y={py + T / 2 + 5}
              textAnchor="middle"
              fontSize={15}
              fontWeight={800}
              fill="#2b1a00"
            >
              E
            </text>
          </g>
        );
      if (/[a-d]/.test(ch))
        cells.push(
          <g key={`p${x}${y}`}>
            <circle
              cx={px + T / 2}
              cy={py + T / 2}
              r={12}
              fill="none"
              stroke={on(ch) ? '#12b5a6' : '#8f84f0'}
              strokeWidth={3}
            />
            <text
              x={px + T / 2}
              y={py + T / 2 + 5}
              textAnchor="middle"
              fontSize={14}
              fontWeight={700}
              fill="#ece9ff"
            >
              {ch}
            </text>
          </g>
        );
      if (/[1-4]/.test(ch))
        cells.push(
          <g key={`t${x}${y}`}>
            <circle
              cx={px + T / 2}
              cy={py + T / 2}
              r={12}
              fill={on(ch) ? '#e5566d' : '#5a2536'}
              stroke="#e5566d"
              strokeWidth={2}
            />
            <text
              x={px + T / 2}
              y={py + T / 2 + 5}
              textAnchor="middle"
              fontSize={15}
              fontWeight={800}
              fill="#fff"
            >
              !
            </text>
          </g>
        );
      if (doorsOf(room).includes(ch)) {
        const open = doorOpen(ch);
        cells.push(
          <g key={`d${x}${y}`}>
            <rect
              x={px + 12}
              y={py + 3}
              width={T - 24}
              height={T - 6}
              rx={4}
              fill="#5b4fe0"
              opacity={open ? 0.28 : 1}
            />
            <text
              x={px + T / 2}
              y={py + T / 2 + 5}
              textAnchor="middle"
              fontSize={13}
              fontWeight={800}
              fill="#fff"
            >
              {ch}
            </text>
          </g>
        );
      }
      if (room.trapLinks[ch] !== undefined) {
        const a = armed(ch);
        cells.push(
          <g key={`k${x}${y}`}>
            {[0, 1, 2].map((i) => (
              <polygon
                key={i}
                points={`${px + 5 + i * 10},${py + T - 8} ${px + 10 + i * 10},${py + (a ? 8 : T - 16)} ${px + 15 + i * 10},${py + T - 8}`}
                fill={a ? '#e5566d' : '#6b3342'}
              />
            ))}
          </g>
        );
      }
    }
  }

  const blob = (
    p: Pos,
    color: string,
    key: string,
    glow: boolean,
    bad: boolean
  ) => {
    const cx = p.x * T + T / 2,
      cy = p.y * T + T / 2;
    return (
      <g
        key={key}
        style={{ transition: 'transform .12s' }}
        transform={`translate(${cx - T / 2} ${cy - T / 2})`}
      >
        <path
          d={`M8 30 V17 a12 12 0 0 1 24 0 V30 l-4 -3 l-4 3 l-4 -3 l-4 3 l-4 -3 z`}
          fill={color}
          opacity={0.85}
          stroke={glow ? (bad ? '#e5566d' : '#12b5a6') : 'none'}
          strokeWidth={3}
        />
        <circle cx={15} cy={17} r={2.2} fill="#14122b" />
        <circle cx={25} cy={17} r={2.2} fill="#14122b" />
      </g>
    );
  };

  return (
    <svg
      className="board"
      viewBox={`0 0 ${w * T} ${h * T}`}
      role="img"
      aria-label={`Room ${room.name}. Step ${step}.`}
      onPointerDown={onDown}
      onPointerUp={onUp}
    >
      {cells}
      {trails &&
        ghosts.map((g) => (
          <polyline
            key={`tr${g.id}`}
            fill="none"
            stroke={g.color}
            strokeOpacity={0.55}
            strokeDasharray="4 5"
            strokeWidth={2.5}
            points={g.traj
              .slice(0, 7)
              .map((p) => `${p.x * T + T / 2},${p.y * T + T / 2}`)
              .join(' ')}
          />
        ))}
      {ghosts.map((g) =>
        g.traj[step]
          ? blob(
              g.traj[step]!,
              g.color,
              `g${g.id}`,
              flash?.ghostId === g.id,
              flash?.kind === 'betray'
            )
          : null
      )}
      <g
        transform={`translate(${player.x * T + T / 2} ${player.y * T + T / 2})`}
        style={{ transition: 'transform .12s' }}
      >
        <circle
          r={11}
          fill={dead ? '#e5566d' : '#12b5a6'}
          stroke="#ffffff"
          strokeWidth={2.5}
        />
      </g>
      {step === 0 && (
        <circle cx={start.x * T + T / 2} cy={start.y * T + T / 2} r={0} />
      )}
    </svg>
  );
}

/** Small thumbnail with a faint trail, for ghost cards (first 6 steps only). */
export function MiniTrail({
  room,
  moves,
  color,
}: {
  room: Room;
  moves: string;
  color: string;
}) {
  const { w, h } = roomSize(room);
  const s = findTile(room, 'S');
  const pts: string[] = [`${s.x + 0.5},${s.y + 0.5}`];
  let x = s.x,
    y = s.y;
  for (const c of moves.slice(0, 6)) {
    if (c === 'U') y--;
    else if (c === 'D') y++;
    else if (c === 'L') x--;
    else if (c === 'R') x++;
    pts.push(`${x + 0.5},${y + 0.5}`);
  }
  const walls = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (room.grid[j]![i] !== '#')
        walls.push(
          <rect
            key={`${i}${j}`}
            x={i + 0.05}
            y={j + 0.05}
            width={0.9}
            height={0.9}
            fill="#2a2660"
          />
        );
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={76}
      aria-hidden="true"
      style={{ background: '#0d0b1f', borderRadius: 8 }}
    >
      {walls}
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={0.22}
        strokeDasharray="0.4 0.35"
      />
      <circle cx={s.x + 0.5} cy={s.y + 0.5} r={0.3} fill="#12b5a6" />
    </svg>
  );
}
