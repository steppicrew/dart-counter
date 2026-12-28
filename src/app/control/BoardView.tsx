import { clsx } from 'clsx';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CameraControl, CameraView } from '../../protocol/control.ts';
import type { Marker } from '../board/Board.tsx';
import { CameraTile } from './CameraTile.tsx';
import { isTroubled, type ControlledCamera } from './look.ts';
import { RemoteCamera } from './RemoteCamera.tsx';
import './control.scss';

/** The drawn board, or what one of the cameras sees. `children` is the drawn board. */
export function BoardView({ cameras, views, markers, forceBoard, darts, tiles = false, onControl, children }: {
  cameras: ControlledCamera[];
  views: Record<number, CameraView>;
  markers: Marker[];
  /** A dart is being corrected, which takes the drawn board. */
  forceBoard: boolean;
  /** How many were thrown. */
  darts?: number;
  /** There is room to show the cameras beside the board, not only one at a time. */
  tiles?: boolean;
  onControl: (camera: number, c: CameraControl) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<number | null>(null);
  const camera = forceBoard ? undefined : cameras.find((c) => c.n === chosen);
  if (cameras.length === 0) return children;
  if (tiles) return (
    <div className="board-view has-tiles">
      <div className="board-main">
        {camera ? (
          <>
            <button type="button" className="board-back" onClick={() => { setChosen(null); }}>{t('control.toBoard')}</button>
            <h2>{camera.name}</h2>
            <RemoteCamera key={camera.n} camera={camera} view={views[camera.n]} markers={markers} onControl={(c) => { onControl(camera.n, c); }} />
          </>
        ) : children}
      </div>
      <div className="camera-tiles">
        {cameras.map((c) => (
          <CameraTile key={c.n} camera={c} view={views[c.n]} markers={markers} darts={darts ?? 0} open={c === camera} onControl={(x) => { onControl(c.n, x); }} onOpen={() => { setChosen(c === camera ? null : c.n); }} />
        ))}
      </div>
    </div>
  );
  return (
    <div className="board-view">
      <div className="board-tabs">
        <button type="button" aria-pressed={!camera} onClick={() => { setChosen(null); }}>{t('control.board')}</button>
        {cameras.map((c) => (
          <button key={c.n} type="button" className={clsx(isTroubled(c) && 'is-troubled')} aria-pressed={c === camera} onClick={() => { setChosen(c.n); }}>
            {c.name}
          </button>
        ))}
      </div>
      {camera ? (
        <RemoteCamera key={camera.n} camera={camera} view={views[camera.n]} markers={markers} onControl={(c) => { onControl(camera.n, c); }} />
      ) : (
        children
      )}
    </div>
  );
}
