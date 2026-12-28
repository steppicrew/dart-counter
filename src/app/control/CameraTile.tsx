import { useTranslation } from 'react-i18next';
import { clsx } from 'clsx';
import type { CameraControl, CameraView } from '../../protocol/control.ts';
import { HANDLE_POINTS } from '../../vision/calibration.ts';
import { fitHomography } from '../../vision/homography.ts';
import type { Marker } from '../board/Board.tsx';
import { CameraPicture } from './CameraPicture.tsx';
import { frameOf, isTroubled, useLook, type ControlledCamera } from './look.ts';

/** Seldom, because the tiles are always there and every picture costs the phone energy. */
const LOOK_MS = 4000;

/** A camera beside the board: its picture and state. A tap opens it with everything to look after it. */
export function CameraTile({ camera, view, markers, darts, open, onControl, onOpen }: {
  camera: ControlledCamera;
  view: CameraView | undefined;
  markers: Marker[];
  /** A new picture comes with every dart. */
  darts: number;
  /** Shown large already. */
  open: boolean;
  onControl: (c: CameraControl) => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const { state, name } = camera;
  const running = state !== 'off' && state !== 'lost';
  useLook(running, LOOK_MS, onControl, darts);
  return (
    <button type="button" className={clsx('camera-tile', isTroubled(camera) && 'is-troubled')} aria-pressed={open} onClick={onOpen}>
      {running && view ? (
        <CameraPicture view={view} frame={frameOf(view, state)} homography={fitHomography(HANDLE_POINTS, view.handles)} markers={markers} />
      ) : (
        <span className="remote-picture" />
      )}
      <span className="camera-tile-name">
        <span>{name}</span>
        <span className={`camera-status is-${state}`}>{t(`link.state.${state}`)}</span>
      </span>
    </button>
  );
}
