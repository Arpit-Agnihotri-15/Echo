import './index.css';
import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { findTile, toTrajectory } from '../shared/sim';
import type { PreviewResponse } from '../shared/types';
import { getJson, ping } from './api';
import { Board, ghostColor } from './Board';

export const Splash = () => {
  const [p, setP] = useState<PreviewResponse | null>(null);
  const [t, setT] = useState(0);
  useEffect(() => {
    getJson<PreviewResponse>('/api/preview')
      .then(setP)
      .catch(() => undefined);
    ping('splash');
  }, []);
  useEffect(() => {
    const id = setInterval(() => setT((x) => (x + 1) % 14), 450);
    return () => clearInterval(id);
  }, []);
  const ghosts = useMemo(() => {
    if (!p) return [];
    const trails = p.trails.length
      ? p.trails
      : p.room.archive.slice(0, 1).map((a) => a.moves);
    return trails.map((m, i) => ({
      id: `s${i}`,
      traj: toTrajectory(p.room, m),
      color: ghostColor(
        `g${i}`,
        i === 0 && !p.trails.length ? 'archive' : 'player'
      ),
      label: '',
    }));
  }, [p]);
  return (
    <div
      className="app"
      style={{ justifyContent: 'center', minHeight: '100%' }}
    >
      <div className="row between">
        <h1>ECHO</h1>
        <span className="pill">{p ? `#${p.day}` : 'DAILY'}</span>
      </div>
      <p className="muted">
        Every run leaves a ghost. Someone else will have to trust it.
      </p>
      {p && (
        <Board
          room={p.room}
          step={t}
          player={findTile(p.room, 'S')}
          ghosts={ghosts}
          trails
        />
      )}
      <div className="row between">
        <span className="muted">
          {p
            ? `${p.echoesSoFar} echo${p.echoesSoFar === 1 ? '' : 'es'} so far`
            : ' '}
        </span>
        <button
          className="btn primary"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          Play
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
