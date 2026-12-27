import type { BoardKind } from '../board/electronic.ts';
import { findBoard, type Found } from './findBoard.ts';

export interface FindRequest {
  data: ArrayBuffer;
  width: number;
  height: number;
  /** Set when the user chose one. */
  kind?: BoardKind;
}

self.onmessage = ({ data: { data, width, height, kind } }: MessageEvent<FindRequest>) => {
  const found: Found | null = findBoard({ data: new Uint8ClampedArray(data), width, height }, kind && [kind]);
  self.postMessage(found);
};
