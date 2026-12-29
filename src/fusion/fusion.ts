// Turns the reports of any number of cameras into one stream of darts and takeouts.
// Pure: the caller passes the host's clock, and calls `tick` regularly.
//
// The cameras' clocks are never compared; only the arrival time here counts.

import type { CameraEvent } from '../protocol/messages.ts';
import type { Tip } from '../vision/detector.ts';
import { combine, type FusedDart } from './combine.ts';

export type FusionEvent = ({ type: 'dart' } & FusedDart) 
  /** A throw that left no dart in the board: it bounced out or went past. */
  | { type: 'miss' }
  | { type: 'takeout' };

/** Reports about one throw arrive within this time. */
export const THROW_WINDOW_MS = 1500;
/** For a camera that still sees something move, it is worth waiting longer: it is about to judge. */
export const BUSY_WINDOW_MS = 3500;
/**
 * A camera that reports a throw it hadn't seen this soon after the others is late. It is not
 * another dart, even if it places it somewhere else.
 */
export const LATE_MS = 4000;
/**
 * How long a miss waits for the other cameras: they may still find a dart. After that, half
 * of those that can see the board must agree, and at least two of them if there are two:
 * somebody walking past one phone is no throw.
 */
const MISS_WINDOW_MS = 3000;
/** Nobody throws so soon after the darts were pulled out: what flies by then is a hand or a dart in it. */
export const NO_MISS_MS = 5000;
/** Darts that one camera reports within this time were found in the same picture. */
const SAME_LOOK_MS = 100;
/** So long after the first camera saw an empty board, the others needn't all agree. */
const TAKEOUT_WINDOW_MS = 2000;
/** A late report this close to a known dart is the same dart. */
const SAME_DART_MM = 25;
/** Two darts in one picture with their points this close are one dart, seen as two. */
const TWIN_MM = 5;

interface Throw {
  since: number;
  /** The camera that saw it first. */
  reporter: string;
  tips: Map<string, Tip>;
  /** When a camera reported it after it was passed on. */
  late: Map<string, number>;
  /** The cameras that saw something fly, but no new dart. */
  misses: Set<string>;
  /** The camera that reported it had just reported another one, from the same picture. */
  extra: boolean;
  /** Set once it was passed on. A dart that no camera saw in the board stays null. */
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

type Spot = Pick<Tip, 'xMm' | 'yMm'>;
const apart = (a: Spot, b: Spot): number => Math.hypot(a.xMm - b.xMm, a.yMm - b.yMm);
const isTwin = (a: Tip | undefined, b: Tip): boolean => a !== undefined && apart(a, b) < TWIN_MM;

export class Fusion {
  private cameras = new Map<string, Camera>();
  private throws: Throw[] = [];
  private emptySince: number | null = null;
  private clearedAt = -Infinity;

  setCamera(id: string, watching: boolean, busy = false): void {
    const camera = this.cameras.get(id);
    if (camera) Object.assign(camera, { watching, busy });
    else this.cameras.set(id, { watching, busy, sawDarts: false, empty: false, lastDart: -Infinity });
  }

  removeCamera(id: string): void {
    this.cameras.delete(id);
  }

  report(id: string, event: CameraEvent, now: number): FusionEvent[] {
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
    } else if (event.type === 'miss') {
      this.addMiss(id, now);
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
      if (t.tips.size === 0) {
        const others = [...this.cameras].filter(([id, c]) => c.watching && !t.misses.has(id)).length;
        if (others > 0 && waitedMs < MISS_WINDOW_MS) continue;
        this.throws = this.throws.filter((other) => other !== t);
        if (others === 0 || (t.misses.size >= 2 && t.misses.size >= others)) events.push({ type: 'miss' });
        continue;
      }
      const waiting = [...this.cameras].some(
        ([id, c]) => c.watching && !t.tips.has(id) && !t.misses.has(id) && waitedMs < (c.busy ? BUSY_WINDOW_MS : THROW_WINDOW_MS),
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
        this.clear(now);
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
  clear(now: number): void {
    this.clearedAt = now;
    this.throws = [];
    this.emptySince = null;
    // Cameras that haven't noticed yet will report a takeout nobody needs any more.
    for (const c of this.cameras.values()) {
      c.empty = false;
      c.sawDarts = false;
    }
  }

  private addMiss(id: string, now: number): void {
    if (now - this.clearedAt < NO_MISS_MS) return;
    // Another camera did see the dart, or saw something fly too.
    const target = this.throws.find((t) => !t.tips.has(id) && !t.misses.has(id) && now - t.since < LATE_MS);
    if (target) target.misses.add(id);
    else this.throws.push({ since: now, reporter: id, tips: new Map(), late: new Map(), misses: new Set([id]), extra: false, result: null });
  }

  private addTip(id: string, tip: Tip, now: number, extra: boolean): void {
    // Or the other camera's report would go to one of them, and the other would count as well.
    if (extra && this.throws.some((t) => isTwin(t.tips.get(id), tip))) return;
    // A camera reports each dart once, so its report belongs to a throw it hasn't seen: a known
    // dart close by, one still open, or one passed on a moment ago. Of several, the nearest wins.
    const distance = (t: Throw) => {
      const [first] = t.tips.values();
      return apart(t.result ?? first ?? tip, tip);
    };
    const rank = (t: Throw) => (t.result && distance(t) >= SAME_DART_MM ? 1 : 0);
    const [target] = this.throws
      // A camera that saw no dart in this throw now sees the next one.
      .filter((t) => !t.tips.has(id) && !t.misses.has(id) && (!t.result || now - t.since < LATE_MS || rank(t) === 0))
      .sort((a, b) => rank(a) - rank(b) || distance(a) - distance(b));
    if (target) {
      target.tips.set(id, tip);
      if (target.result) target.late.set(id, now);
      return;
    }
    const tips = new Map([[id, tip], ...this.takeBack(tip, now)]);
    this.throws.push({ since: now, reporter: id, tips, late: new Map(), misses: new Set(), extra, result: null });
  }

  /**
   * A camera that never saw the last dart is the first to see this one: its report was taken
   * for a late one of the last dart. Now that there is a dart closer to it, it belongs there.
   */
  private takeBack(tip: Tip, now: number): [string, Tip][] {
    const taken: [string, Tip][] = [];
    for (const { result, tips, late } of this.throws) {
      for (const [id, at] of late) {
        const other = tips.get(id);
        if (!result || !other || now - at > THROW_WINDOW_MS) continue;
        const off = apart(result, other);
        if (off < SAME_DART_MM || off <= apart(tip, other)) continue;
        tips.delete(id);
        late.delete(id);
        taken.push([id, other]);
      }
    }
    return taken;
  }
}
