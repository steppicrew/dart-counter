import { clsx } from 'clsx';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CameraControl, CameraView } from '../../protocol/control.ts';
import type { Marker } from '../board/Board.tsx';
import { RemoteCamera, type ControlledCamera } from './RemoteCamera.tsx';
import './control.scss';

/** The drawn board, or what one of the cameras sees. `children` is the drawn board. */
export function BoardView({ cameras, views, markers, forceBoard, onControl, children }: {
  cameras: ControlledCamera[];
  views: Record<number, CameraView>;
  markers: Marker[];
  /** A dart is being corrected, which takes the drawn board. */
  forceBoard: boolean;
  onControl: (camera: number, c: CameraControl) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<number | null>(null);
  const camera = forceBoard ? undefined : cameras.find((c) => c.n === chosen);
  if (cameras.length === 0) return children;
  const troubled = (c: ControlledCamera) => c.state === 'lost' || c.state === 'noBoard' || c.state === 'blocked';
  return (
    <div className="board-view">
      <div className="board-tabs">
        <button type="button" aria-pressed={!camera} onClick={() => { setChosen(null); }}>{t('control.board')}</button>
        {cameras.map((c) => (
          <button key={c.n} type="button" className={clsx(troubled(c) && 'is-troubled')} aria-pressed={c === camera} onClick={() => { setChosen(c.n); }}>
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
