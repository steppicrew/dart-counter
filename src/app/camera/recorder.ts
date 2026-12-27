// Records what the camera saw together with what the detector made of it, so that a
// failure on a real board can be replayed. Everything stays on the phone until the
// user shares the files.

import type { BoardKind } from '../../board/electronic.ts';
import { isNative } from '../../native/platform.ts';
import { shareNatively } from '../../native/share.ts';
import type { DetectorResult } from '../../vision/detector.ts';

interface Entry extends DetectorResult {
  /** Milliseconds since the recording started. */
  tMs: number;
}

/** A video this long is about 150 MB. */
export const MAX_RECORDING_MS = 3 * 60_000;

/** The video, and a text file with the alignment and every reading. */
export interface Recording {
  video: File;
  log: File;
}

export class Recorder {
  private readonly started = performance.now();
  private readonly entries: Entry[] = [];
  private readonly chunks: Blob[] = [];
  private readonly recorder: MediaRecorder;
  private readonly about: { kind: BoardKind; width: number; height: number };

  static get supported(): boolean {
    return 'MediaRecorder' in window;
  }

  constructor(stream: MediaStream, about: { kind: BoardKind; width: number; height: number }) {
    this.about = about;
    this.recorder = new MediaRecorder(stream, { videoBitsPerSecond: 7_000_000 });
    this.recorder.ondataavailable = ({ data }) => {
      if (data.size) this.chunks.push(data);
    };
    this.recorder.start(1000);
  }

  log(result: DetectorResult): void {
    this.entries.push({ tMs: Math.round(performance.now() - this.started), ...result });
  }

  async stop(): Promise<Recording> {
    if (this.recorder.state !== 'inactive') {
      await new Promise((resolve) => {
        this.recorder.onstop = resolve;
        this.recorder.stop();
      });
    }
    const type = this.recorder.mimeType.split(';')[0] || 'video/mp4';
    const name = `doublecheck-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`;
    const log = JSON.stringify({ ...this.about, readings: this.entries });
    return {
      video: new File(this.chunks, `${name}.${type.includes('webm') ? 'webm' : 'mp4'}`, { type }),
      // Phones share .txt, but often refuse .json.
      log: new File([log], `${name}.txt`, { type: 'text/plain' }),
    };
  }
}

export type ShareResult = 'shared' | 'cancelled' | 'failed';

/**
 * Share sheet where there is one, else a download. Must be called from a tap. One file at a
 * time: many apps accept only one, or one of the two kinds.
 */
export async function shareFile(file: File): Promise<ShareResult> {
  if (isNative) return shareNatively(file);
  if (!('canShare' in navigator && navigator.canShare({ files: [file] }))) {
    downloadFile(file);
    return 'shared';
  }
  try {
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (e) {
    return e instanceof Error && e.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export function downloadFile(file: File): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => { URL.revokeObjectURL(link.href); }, 60_000);
}
