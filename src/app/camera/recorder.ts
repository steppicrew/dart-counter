// Records what the camera saw together with what the detector made of it, so that a
// failure on a real board can be replayed. Everything stays on the phone until the
// user shares the files.

import type { BoardKind } from '../../board/electronic.ts';
import type { DetectorResult } from '../../vision/detector.ts';

interface Entry extends DetectorResult {
  /** Milliseconds since the recording started. */
  tMs: number;
}

/** A video this long is about 150 MB. */
export const MAX_RECORDING_MS = 3 * 60_000;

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

  /** The video, and a text file with the alignment and every reading. */
  async stop(): Promise<File[]> {
    if (this.recorder.state !== 'inactive') {
      await new Promise((resolve) => {
        this.recorder.onstop = resolve;
        this.recorder.stop();
      });
    }
    const type = this.recorder.mimeType.split(';')[0] || 'video/mp4';
    const name = `doublecheck-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`;
    const log = JSON.stringify({ ...this.about, readings: this.entries });
    return [
      new File(this.chunks, `${name}.${type.includes('webm') ? 'webm' : 'mp4'}`, { type }),
      // Phones share .txt, but often refuse .json.
      new File([log], `${name}.txt`, { type: 'text/plain' }),
    ];
  }
}

/** Share sheet where there is one, else downloads. Must be called from a tap. */
export async function saveFiles(files: File[]): Promise<void> {
  if ('canShare' in navigator && navigator.canShare({ files })) {
    try {
      await navigator.share({ files });
      return;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
    }
  }
  for (const file of files) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => { URL.revokeObjectURL(link.href); }, 60_000);
  }
}
