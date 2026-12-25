import { findBoard, type Found } from './findBoard.ts';

export interface FindRequest {
  data: ArrayBuffer;
  width: number;
  height: number;
}

self.onmessage = ({ data: { data, width, height } }: MessageEvent<FindRequest>) => {
  const found: Found | null = findBoard({ data: new Uint8ClampedArray(data), width, height });
  self.postMessage(found);
};
