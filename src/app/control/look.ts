import { useEffect, useRef } from 'react';
import type { CameraControl, CameraView } from '../../protocol/control.ts';
import type { CameraState } from '../../protocol/messages.ts';
import { HANDLE_POINTS } from '../../vision/calibration.ts';
import { fitHomography, project, type Homography, type Point } from '../../vision/homography.ts';

/** A camera as other devices see it. Number 0 is the master camera's own. */
export interface ControlledCamera {
  n: number;
  name: string;
  state: CameraState | 'lost';
}

/** Something about it needs a look. */
export const isTroubled = ({ state }: ControlledCamera) => state === 'lost' || state === 'noBoard' || state === 'blocked';

/** Asks a camera for a picture every `ms` while this is on screen, and at once when `now` changes. */
export function useLook(running: boolean, ms: number, onControl: (c: CameraControl) => void, now?: number): void {
  const onControlRef = useRef(onControl);
  useEffect(() => {
    onControlRef.current = onControl;
  }, [onControl]);
  useEffect(() => {
    if (!running) return;
    const look = () => {
      if (document.visibilityState === 'visible') onControlRef.current({ do: 'look' });
    };
    look();
    const timer = window.setInterval(look, ms);
    return () => { window.clearInterval(timer); };
  }, [running, ms, now]);
}

/** The part of a picture to show: around the board once it is found, else all of it. */
export function frameOf(view: CameraView, state: CameraState | 'lost', whole = false) {
  // The camera's own points, not those being dragged: the picture must not move under the finger.
  const found = !whole && state !== 'align' ? fitHomography(HANDLE_POINTS, view.handles) : null;
  return found ? around(found) : { x: 0, y: 0, width: view.width, height: view.height };
}

/** The part of the picture with the board and its flights. */
function around(h: Homography) {
  const points: Point[] = Array.from({ length: 12 }, (_, i) => project(h, 250 * Math.cos((i * Math.PI) / 6), 250 * Math.sin((i * Math.PI) / 6)));
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y) };
}
