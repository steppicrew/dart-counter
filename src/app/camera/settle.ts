import type { BoardKind } from '../../board/electronic.ts';
import { HANDLE_POINTS, refineHomography, type Frame } from '../../vision/calibration.ts';
import { project, type Homography, type Point } from '../../vision/homography.ts';

/** Where the board is in a camera's picture. */
export interface Aligned {
  homography: Homography;
  /** The same as five points. */
  handles: Point[];
  kind: BoardKind;
  width: number;
  height: number;
}

const KINDS: BoardKind[] = ['steel', 'electronic'];

/** Pulls a rough alignment onto the board's edges; null if they don't match. */
export function settle(image: Frame, homography: Homography, kind: BoardKind): Aligned | null {
  for (const k of [kind, ...KINDS.filter((other) => other !== kind)]) {
    const refined = refineHomography(image, homography, k);
    if (refined) {
      const handles = HANDLE_POINTS.map((p) => project(refined.h, p.x, p.y));
      return { homography: refined.h, handles, kind: k, width: image.width, height: image.height };
    }
  }
  return null;
}
