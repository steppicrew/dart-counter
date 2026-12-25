// Turns the reports of any number of cameras into one stream of darts and takeouts.
// Pure: the caller passes the host's clock, and calls `tick` regularly.
//
// The cameras' clocks are never compared; only the arrival time here counts.

import type { DetectorEvent, Tip } from '../vision/detector.ts';
import { combine, type FusedDart } from './combine.ts';

export type FusionEvent = ({ type: 'dart' } & FusedDart) | { type: 'takeout' };

/** Reports about one throw arrive within this time. */
export const THROW_WINDOW_MS = 1500;
/** For a camera that still sees something move, it is worth waiting longer: it is about to judge. */
export const BUSY_WINDOW_MS = 3500;
/**
 * A camera that reports a throw it hadn't seen this soon after the others is late. It is not
 * another dart, even if it places it somewhere else.
 */
export const LATE_MS = 4000;
/** Darts that one camera reports within this time were found in the same picture. */
const SAME_LOOK_MS = 100;
/** So long after the first camera saw an empty board, the others needn't all agree. */
const TAKEOUT_WINDOW_MS = 2000;
/** A late report this close to a known dart is the same dart. */
const SAME_DART_MM = 25;

interface Throw {
  since: number;
  /** The camera that saw it first. */
  reporter: string;
  tips: Map<string, Tip>;
  /** The camera that reported it had just reported another one, from the same picture. */
  extra: boolean;
  /** Set once it was passed on. */
  result: FusedDart | null;
}

interface Camera {
  /** Can see the board right now, so its report is worth waiting for. */
  watching: boolean;
  /** Something is moving in its picture. */
  busy: boolean;
  /** Has seen darts since its last takeout. */
  sawDarts: boolean;
  empty: boolean;
  /** When it last reported a dart. */
  lastDart: number;
}

export class Fusion {
  private cameras = new Map<string, Camera>();
  private throws: Throw[] = [];
  private emptySince: number | null = null;

  setCamera(id: string, watching: boolean, busy = false): void {
    const camera = this.cameras.get(id);
    if (camera) Object.assign(camera, { watching, busy });
    else this.cameras.set(id, { watching, busy, sawDarts: false, empty: false, lastDart: -Infinity });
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
      this.addTip(id, event, now, now - camera.lastDart < SAME_LOOK_MS);
      camera.lastDart = now;
    }
    return this.tick(now);
  }

  /** Passes on what is complete or has waited long enough. */
  tick(now: number): FusionEvent[] {
    const events: FusionEvent[] = [];
    for (const t of this.throws) {
      if (t.result) continue;
      const waitedMs = now - t.since;
      const waiting = [...this.cameras].some(
        ([id, c]) => c.watching && !t.tips.has(id) && waitedMs < (c.busy ? BUSY_WINDOW_MS : THROW_WINDOW_MS),
      );
      if (waiting) continue;
      if (t.extra && this.isContradicted(t)) {
        this.throws = this.throws.filter((other) => other !== t);
        continue;
      }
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

  /**
   * Two new darts in one picture are rare; more often it is one dart and something that
   * looks like another. Another camera that saw the first but not this one settles it.
   */
  private isContradicted(t: Throw): boolean {
    const { reporter } = t;
    if (t.tips.size > 1) return false;
    return this.throws.some(
      (other) => other !== t && Math.abs(other.since - t.since) <= THROW_WINDOW_MS && other.tips.has(reporter)
        && [...other.tips.keys()].some((id) => id !== reporter && this.cameras.get(id)?.watching),
    );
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

  private addTip(id: string, tip: Tip, now: number, extra: boolean): void {
    // A camera reports each dart once, so its report belongs to a throw it hasn't seen: one
    // still open, one passed on a moment ago, or a known dart close by. The nearest one wins.
    const distance = (t: Throw) => {
      const [first] = t.tips.values();
      const at = t.result ?? first ?? tip;
      return Math.hypot(at.xMm - tip.xMm, at.yMm - tip.yMm);
    };
    const [target] = this.throws
      .filter((t) => !t.tips.has(id) && (!t.result || now - t.since < LATE_MS || distance(t) < SAME_DART_MM))
      .sort((a, b) => distance(a) - distance(b));
    if (target) {
      target.tips.set(id, tip);
      return;
    }
    this.throws.push({ since: now, reporter: id, tips: new Map([[id, tip]]), extra, result: null });
  }
}
