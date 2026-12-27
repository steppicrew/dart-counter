// The last board alignment on this phone, as a starting point for the next one.

import { get, set } from 'idb-keyval';
import type { BoardKind } from '../board/electronic.ts';
import { HANDLE_POINTS } from '../vision/calibration.ts';
import type { Point } from '../vision/homography.ts';
import { storageKey } from './name.ts';

export interface SavedCalibration {
  width: number;
  height: number;
  /** Image positions of HANDLE_POINTS. */
  handles: Point[];
  kind: BoardKind;
  camera?: string;
  zoom?: number;
}

const KEY = storageKey('calibration');

export async function loadCalibration(): Promise<SavedCalibration | null> {
  try {
    const saved = await get<SavedCalibration>(KEY);
    // Older versions saved four handles and no kind.
    return saved?.handles.length === HANDLE_POINTS.length ? saved : null;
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
