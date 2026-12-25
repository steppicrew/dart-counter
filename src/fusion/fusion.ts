// Turns the reports of any number of cameras into one stream of darts and takeouts.
// Pure: the caller passes the host's clock, and calls `tick` regularly.
//
// The cameras' clocks are never compared; only the arrival time here counts.

import type { DetectorEvent, Tip } from '../vision/detector.ts';
import { combine, type FusedDart } from './combine.ts';

export type FusionEvent = ({ type: 'dart' } & FusedDart) | { type: 'takeout' };

/** Reports about one throw arrive within this time. */
export const THROW_WINDOW_MS = 1500;
/** So long after the first camera saw an empty board, the others needn't all agree. */
const TAKEOUT_WINDOW_MS = 2000;
/** A late report this close to a known dart is the same dart. */
const SAME_DART_MM = 25;

interface Throw {
  since: number;
  tips: Map<string, Tip>;
  /** Set once it was passed on. */
  result: FusedDart | null;
}

interface Camera {
  /** Can see the board right now, so its report is worth waiting for. */
  watching: boolean;
  /** Has seen darts since its last takeout. */
  sawDarts: boolean;
  empty: boolean;
}

export class Fusion {
  private cameras = new Map<string, Camera>();
  private throws: Throw[] = [];
  private emptySince: number | null = null;

  setCamera(id: string, watching: boolean): void {
    const camera = this.cameras.get(id);
    if (camera) camera.watching = watching;
    else this.cameras.set(id, { watching, sawDarts: false, empty: false });
  }

  removeCamera(id: string): void {
    this.cameras.delete(id);
  }

  report(id: string, event: DetectorEvent, now: number): FusionEvent[] {
    this.setCamera(id, true);
    const camera = this.cameras.get(id);
    if (!camera) return [];
    if (event.type === 'takeout') {
      // Already counted, or a camera that is late: its darts went with the last takeout.
      const counts = camera.sawDarts;
      camera.sawDarts = false;
      if (counts) {
        camera.empty = true;
        this.emptySince ??= now;
      }
    } else {
      camera.sawDarts = true;
      camera.empty = false;
      this.addTip(id, event, now);
    }
    return this.tick(now);
  }

  /** Passes on what is complete or has waited long enough. */
  tick(now: number): FusionEvent[] {
    const events: FusionEvent[] = [];
    for (const t of this.throws) {
      if (t.result) continue;
      const waiting = [...this.cameras].some(([id, c]) => c.watching && !t.tips.has(id));
      if (waiting && now - t.since < THROW_WINDOW_MS) continue;
      t.result = combine([...t.tips.values()]);
      events.push({ type: 'dart', ...t.result });
    }
    if (this.emptySince !== null) {
      const sawDarts = [...this.cameras.values()].filter((c) => c.sawDarts).length;
      const empty = [...this.cameras.values()].filter((c) => c.empty).length;
      if (sawDarts === 0 || (now - this.emptySince >= TAKEOUT_WINDOW_MS && empty >= sawDarts)) {
        this.clear();
        events.push({ type: 'takeout' });
      }
    }
    return events;
  }

  /** The board is empty, whatever the cameras say. */
  clear(): void {
    this.throws = [];
    this.emptySince = null;
    // Cameras that haven't noticed yet will report a takeout nobody needs any more.
    for (const c of this.cameras.values()) {
      c.empty = false;
      c.sawDarts = false;
    }
  }

  private addTip(id: string, tip: Tip, now: number): void {
    // A camera reports each dart once, so its report belongs to a throw it hasn't seen:
    // one still open, or a known dart close by that it noticed late. The nearer one wins.
    const distance = (t: Throw) => {
      const [first] = t.tips.values();
      const at = t.result ?? first ?? tip;
      return Math.hypot(at.xMm - tip.xMm, at.yMm - tip.yMm);
    };
    const [target] = this.throws
      .filter((t) => !t.tips.has(id) && (!t.result || distance(t) < SAME_DART_MM))
      .sort((a, b) => distance(a) - distance(b));
    if (target) target.tips.set(id, tip);
    else this.throws.push({ since: now, tips: new Map([[id, tip]]), result: null });
  }
}
