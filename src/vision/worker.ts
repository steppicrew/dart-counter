import type { BoardKind } from '../board/electronic.ts';
import { Detector, type DetectorResult } from './detector.ts';
import type { Homography } from './homography.ts';

export type ToWorker =
  | { type: 'start'; homography: Homography; kind: BoardKind }
  | { type: 'frame'; data: ArrayBuffer; width: number; height: number; tMs: number }
  /** The board is empty now, whatever it looks like. */
  | { type: 'reset' };

/** Answer to every frame, so the page sends the next one only when this one is done. */
export type FromWorker = DetectorResult;

let detector: Detector | null = null;

self.onmessage = ({ data: msg }: MessageEvent<ToWorker>) => {
  switch (msg.type) {
    case 'start':
      detector = new Detector(msg.homography, msg.kind);
      break;
    case 'reset':
      detector?.reset();
      break;
    case 'frame': {
      const frame = { data: new Uint8ClampedArray(msg.data), width: msg.width, height: msg.height };
      const result: FromWorker = detector?.process(frame, msg.tMs) ?? { status: 'moving', events: [] };
      self.postMessage(result);
      break;
    }
  }
};
