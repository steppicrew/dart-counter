// Notices throws that leave no dart in the board: bounced out, or gone past it. Pure.
//
// The detector only compares still views, so it never sees them. Here every video frame is
// looked at, very small: a throw is a short stir that is at the board at once and soon over.
// A hand comes in slowly, covers whole areas and stays longer. If the board then shows no new
// dart, the throw was a miss.

import type { DetectorResult } from './detector.ts';
import { invert, type Homography } from './homography.ts';

/** A small grey picture. */
export interface Small {
  data: Uint8Array;
  width: number;
  height: number;
}

/** Longest side of the pictures that `look` expects. */
export const SMALL_SIDE = 320;

const CELL = 6;
/** A pixel has changed if it differs by more than this from the frame before. */
const LEVEL = 20;
/** Share of a cell that must have changed, on top of its usual noise. */
const CELL_SHARE = 0.15;
const SOLID_SHARE = 0.6;
/** How fast the usual noise of a cell is learnt, per frame. */
const NOISE_RATE = 0.03;
const NOISE_FACTOR = 3;

/** The board with its ring of numbers. */
const BOARD_MM = 225;
const NEAR_MM = 350;
/**
 * Out to here a dart that went well past the board is noticed too. People stand and walk
 * there, so these throws are judged apart and more strictly.
 */
const FAR_MM = 650;
/** A dart that far off is small; anything larger is somebody. */
const MAX_FAR_CELLS = 24;

const MIN_CELLS = 2;
/** This many cells of the board itself must change for a dart that touched it. */
const MIN_BOARD_CELLS = 4;
/** Something really there changes some cells completely; the picture's own flicker never does. */
const MIN_SOLID = 2;
/** Not longer after the stir began. A hand needs more time to get there. */
const REACH_MS = 200;
/** After this long without a stir it is over. */
const QUIET_MS = 500;
const MAX_STIR_MS = 1900;
/** Something that only passed beside the board must be even faster to be a dart. */
const MAX_PASS_MS = 450;
/** More of it than this in fully changed cells is a hand or an arm, not a dart. */
const MAX_SOLID = 0.5;
const HAND_CELLS = 30;
/** Changes in this share of the surroundings: the phone was knocked, or the light switched. */
const MAX_NEAR_SHARE = 0.35;
/**
 * When the camera adapts to the light, a bit changes in very many places. A dart is small,
 * and a good part of what it changes is changed completely.
 */
const MANY_CELLS = 60;
const MIN_SOLID_SHARE = 0.08;
/** Nobody throws so soon after a hand was at the board, or after touching the phone. */
const HAND_MS = 3000;
const TOUCH_MS = 1500;
/** Without a verdict from the detector within this time, nothing is said. */
const GIVE_UP_MS = 5000;

const OUTSIDE = 0;
const NEAR = 1;
const BOARD = 2;
const FAR = 3;

interface Stir {
  start: number;
  last: number;
  /** When it was first seen on the board itself. */
  reached: number | null;
  /** Most cells that changed completely at once. */
  solid: number;
  peak: number;
  solidAtPeak: number;
  nearShare: number;
}

export class MissWatch {
  private h: Homography;
  /** Size of the pictures that the homography belongs to. */
  private readonly pictureWidth: number;
  private zones: Uint8Array | null = null;
  private nearCells = 0;
  private noise: Float32Array | null = null;
  private before: Uint8Array | null = null;
  private stir: Stir | null = null;
  private farStir: Stir | null = null;
  /** When something moved in the wider surroundings that was no throw. */
  private farOtherAt = -Infinity;
  /** A throw that is over, until the detector has looked at the board. */
  private thrown: { start: number; end: number } | null = null;
  private handAt = -Infinity;
  private touchedAt = -Infinity;
  /** When something moved near the board that was no throw. */
  private otherAt = -Infinity;
  private dartAt = -Infinity;

  constructor(h: Homography, pictureWidth: number) {
    this.h = h;
    this.pictureWidth = pictureWidth;
  }

  /** Somebody touched this phone: what moves now is the phone. */
  touched(tMs: number): void {
    this.touchedAt = tMs;
    this.stir = null;
    this.farStir = null;
  }

  /** Takes the next video frame. */
  look(small: Small, tMs: number): void {
    const { data, width, height } = small;
    const cols = Math.floor(width / CELL);
    const rows = Math.floor(height / CELL);
    const { before } = this;
    this.before = data;
    this.zones ??= this.findZones(width, cols, rows);
    if (this.noise?.length !== cols * rows) this.noise = new Float32Array(cols * rows);
    if (before?.length !== data.length) return;

    let board = 0;
    let near = 0;
    let far = 0;
    let farSolid = 0;
    let all = 0;
    let solid = 0;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        let changed = 0;
        for (let y = cy * CELL; y < (cy + 1) * CELL; y++) {
          for (let i = y * width + cx * CELL, end = i + CELL; i < end; i++) {
            if (Math.abs((data[i] ?? 0) - (before[i] ?? 0)) > LEVEL) changed++;
          }
        }
        const share = changed / (CELL * CELL);
        const c = cy * cols + cx;
        const noise = this.noise[c] ?? 0;
        this.noise[c] = noise + (share - noise) * NOISE_RATE;
        if (share < CELL_SHARE + noise * NOISE_FACTOR) continue;
        all++;
        if (share > SOLID_SHARE) solid++;
        const zone = this.zones[c];
        if (zone === BOARD) board++;
        else if (zone === NEAR) near++;
        else if (zone === FAR) {
          far++;
          if (share > SOLID_SHARE) farSolid++;
        }
      }
    }

    if (this.stir && tMs - this.stir.last > QUIET_MS) {
      const { start, last } = this.stir;
      if (this.isThrow(this.stir)) this.thrown = { start, end: last };
      // A hand right after it: that was its beginning.
      else if (this.stir.solid >= MIN_SOLID) {
        this.thrown = null;
        this.otherAt = last;
      }
      this.stir = null;
    }
    this.lookFar(far, farSolid, tMs);
    if (board + near < MIN_CELLS) return;
    this.stir ??= { start: tMs, last: tMs, reached: null, solid: 0, peak: 0, solidAtPeak: 0, nearShare: 0 };
    const { stir } = this;
    stir.last = tMs;
    if (board >= MIN_BOARD_CELLS) stir.reached ??= tMs;
    stir.solid = Math.max(stir.solid, solid);
    if (all > stir.peak) {
      stir.peak = all;
      stir.solidAtPeak = solid;
    }
    stir.nearShare = Math.max(stir.nearShare, near / this.nearCells);
  }

  /** A dart that goes past at a distance: short, small, and nothing else moves there for a while. */
  private lookFar(cells: number, solid: number, tMs: number): void {
    const { farStir } = this;
    if (farStir && tMs - farStir.last > QUIET_MS) {
      const { start, last, peak } = farStir;
      const quiet = !this.stir && start - Math.max(this.otherAt, this.farOtherAt) >= HAND_MS;
      const allowed = start - this.handAt >= HAND_MS && start - this.touchedAt >= TOUCH_MS;
      const isDart = last > start && last - start <= MAX_PASS_MS && farStir.solid >= MIN_SOLID && peak <= MAX_FAR_CELLS;
      if (isDart && quiet && allowed) this.thrown ??= { start, end: last };
      else if (!isDart) this.farOtherAt = last;
      this.farStir = null;
    }
    if (cells < MIN_CELLS) return;
    this.farStir ??= { start: tMs, last: tMs, reached: null, solid: 0, peak: 0, solidAtPeak: 0, nearShare: 0 };
    this.farStir.last = tMs;
    this.farStir.solid = Math.max(this.farStir.solid, solid);
    this.farStir.peak = Math.max(this.farStir.peak, cells);
  }

  /** Takes what the detector says about the frame of `tMs`. True: the last throw left no dart. */
  judge(result: Pick<DetectorResult, 'status' | 'seen' | 'events' | 'homography'>, tMs: number): boolean {
    if (result.homography !== this.h) {
      this.h = result.homography;
      this.zones = null;
    }
    const { seen, status } = result;
    if (seen === 'blocked' || seen === 'takeout' || seen === 'removed' || seen === 'uncovered' || seen === 'realigned' || status === 'noBoard') this.handAt = tMs;
    if (result.events.some((e) => e.type === 'dart')) this.dartAt = tMs;
    const { thrown } = this;
    if (!thrown || this.stir || tMs <= thrown.end) return false;
    if (Math.max(this.dartAt, this.handAt) >= thrown.start || tMs - thrown.end > GIVE_UP_MS) {
      this.thrown = null;
      return false;
    }
    if (status !== 'ready' || (seen !== 'same' && seen !== 'unclear' && seen !== 'nudged')) return false;
    this.thrown = null;
    return true;
  }

  private isThrow({ start, last, reached, solid, peak, solidAtPeak, nearShare }: Stir): boolean {
    if (start - this.handAt < HAND_MS || start - this.touchedAt < TOUCH_MS) return false;
    if (nearShare > MAX_NEAR_SHARE || (solidAtPeak > HAND_CELLS && solidAtPeak > peak * MAX_SOLID)) return false;
    if (peak > MANY_CELLS && solidAtPeak < peak * MIN_SOLID_SHARE) return false;
    // A stir in a single frame is a glitch of the camera.
    if (last === start || solid < MIN_SOLID) return false;
    // Beside the board, an arm that is taken away looks like a dart.
    if (reached === null) return last - start <= MAX_PASS_MS && start - this.otherAt >= HAND_MS;
    return reached - start <= REACH_MS && last - start <= MAX_STIR_MS;
  }

  /** Which cells show the board, and which its surroundings. */
  private findZones(width: number, cols: number, rows: number): Uint8Array {
    const zones = new Uint8Array(cols * rows);
    const scale = this.pictureWidth / width;
    const back = invert(this.h);
    this.nearCells = 1;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const x = (cx + 0.5) * CELL * scale;
        const y = (cy + 0.5) * CELL * scale;
        const w = back[6] * x + back[7] * y + back[8];
        const r = Math.hypot(back[0] * x + back[1] * y + back[2], back[3] * x + back[4] * y + back[5]) / Math.abs(w);
        const zone = r < BOARD_MM ? BOARD : r < NEAR_MM ? NEAR : r < FAR_MM ? FAR : OUTSIDE;
        zones[cy * cols + cx] = zone;
        if (zone === NEAR) this.nearCells++;
      }
    }
    return zones;
  }
}
