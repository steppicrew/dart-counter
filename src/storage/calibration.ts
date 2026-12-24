// The last board alignment on this phone, as a starting point for the next one.

import { get, set } from 'idb-keyval';
import type { Point } from '../vision/homography.ts';

export interface SavedCalibration {
  width: number;
  height: number;
  /** Image positions of HANDLE_POINTS. */
  handles: Point[];
}

const KEY = 'doublecheck.calibration';

export async function loadCalibration(): Promise<SavedCalibration | null> {
  try {
    return (await get<SavedCalibration>(KEY)) ?? null;
  } catch {
    return null;
  }
}

export async function saveCalibration(c: SavedCalibration): Promise<void> {
  try {
    await set(KEY, c);
  } catch {
    // Without storage the user aligns the board again next time.
  }
}
