// Watches the board through one calibrated camera and reports darts and takeouts.
// Pure: frames in, events out, so it runs in a worker and in Vitest.
//
// Every frame is warped to a top view of the board in millimetres. Reference views
// are kept in that space, so they stay valid when the camera is re-aligned after a
// bump. Only the board plane is mapped correctly: the dart's body appears stretched
// away from the camera, but its tip touches the plane and is where it should be.

import { toStandard, type BoardKind } from '../board/electronic.ts';
import { refineHomography, type Frame } from './calibration.ts';
import { project, type Homography } from './homography.ts';

export type DetectorStatus =
  /** Something is moving. */
  | 'moving'
  /** Waiting for a dart. */
  | 'ready'
  /** Standing still, but the view doesn't look like the board with darts in it. */
  | 'blocked';

export type DetectorEvent =
  | ({ type: 'dart' } & Tip)
  /** All darts have been pulled out. */
  | { type: 'takeout' };

export interface DetectorResult {
  status: DetectorStatus;
  events: DetectorEvent[];
}

const HALF_MM = 250;
const MM = 0.8;
const N = Math.round((2 * HALF_MM) / MM);
/** Motion is checked on every 5th pixel in both directions. */
const COARSE = 5;
const CN = Math.floor(N / COARSE);

const SETTLE_MS = 300;
/** Share of coarse samples that may differ between two frames of a still scene. */
const MOTION_SHARE = 0.0008;
const MOTION_LEVEL = 26;
/** A hand reaching in changes at least this share; a dart falling out changes less. */
const HAND_SHARE = 0.02;
const DIFF_LEVEL = 24;
/** Enough to follow a dart that is already found down to its thin tip. */
const WEAK_LEVEL = 13;

/** Least visible area of a dart, over all its pieces: a black one on a black field shows little. */
const MIN_DART_MM2 = 90;
/**
 * What it takes to believe in a second dart in the same moment. That is rare, while bits
 * of the first one's flight beside its axis are common.
 */
const MIN_EXTRA_DART_MM2 = 250;
const MIN_EXTRA_CONFIDENCE = 0.6;
/** Below this, a change is noise and may become part of the reference. */
const QUIET_MM2 = 40;
const MAX_DART_MM2 = 14_000;
/** A dart is at most this wide across its axis; an arm is wider. */
const MAX_DART_WIDTH_MM = 75;
const MIN_DART_LENGTH_MM = 40;
/** Longest stretch of a dart that may vanish against a background of its own colour. */
const MAX_GAP_MM = 36;
/** After a gap longer than this, a speck doesn't count: it must go on for MIN_PIECE_MM. */
const SMALL_GAP_MM = 5;
const MIN_PIECE_MM = 2;
/** Changed area outside dart-shaped blobs that means the view itself changed. */
const MAX_CLUTTER_MM2 = 900;
const MAX_DARTS = 3;

interface View {
  rgb: Uint8Array;
  /** Per-pixel range over the 3×3 neighbourhood: tolerates sub-pixel movement. */
  lo: Uint8Array;
  hi: Uint8Array;
}

export interface Tip {
  xMm: number;
  yMm: number;
  confidence: number;
  /**
   * Direction from the tip to the flight as this camera sees it, a unit vector on the board.
   * The tip is certain to lie on this line, but less certain where on it.
   */
  axisX: number;
  axisY: number;
}

type Reading =
  | { kind: 'same' }
  /** Something small that is no dart. */
  | { kind: 'unclear' }
  | { kind: 'takeout' } | { kind: 'removed' } | { kind: 'darts'; tips: Tip[] } | { kind: 'blocked' };

export class Detector {
  private h: Homography;
  private readonly kind: BoardKind;
  private map: Float32Array | null = null;
  private mapWidth = 0;
  private mapHeight = 0;
  private coarse: Uint8Array | null = null;
  private stillSince: number | null = null;
  private judged = false;
  private lastRealign = -Infinity;
  /** The board as last seen at rest, and as it was before the first dart. */
  private last: View | null = null;
  private empty: View | null = null;
  private inBoard = 0;
  /** Most movement seen since the last still view. */
  private peakMotion = 0;
  private status: DetectorStatus = 'moving';

  constructor(h: Homography, kind: BoardKind) {
    this.h = h;
    this.kind = kind;
  }

  /** Take the next still view as the empty board. */
  reset(): void {
    this.last = null;
    this.empty = null;
    this.inBoard = 0;
    this.stillSince = null;
    this.judged = false;
    this.status = 'moving';
  }

  process(frame: Frame, tMs: number): DetectorResult {
    const map = this.mapFor(frame);
    const coarse = sampleCoarse(frame, map);
    const motion = this.coarse === null ? 0 : motionShare(this.coarse, coarse);
    const moving = this.coarse === null || motion > MOTION_SHARE;
    this.peakMotion = Math.max(this.peakMotion, motion);
    this.coarse = coarse;
    if (moving) {
      this.stillSince = null;
      this.judged = false;
      this.status = 'moving';
      return { status: this.status, events: [] };
    }
    this.stillSince ??= tMs;
    if (tMs - this.stillSince < SETTLE_MS) return { status: this.status, events: [] };
    // One look per still phase is enough, repeated slowly to notice gradual change.
    if (this.judged && tMs - this.stillSince < SETTLE_MS + 1500) return { status: this.status, events: [] };
    this.stillSince = tMs - SETTLE_MS;
    this.judged = true;
    return this.judge(frame, tMs);
  }

  private judge(frame: Frame, tMs: number): DetectorResult {
    let view = makeView(warp(frame, this.mapFor(frame)));
    if (!this.last || !this.empty) {
      this.last = view;
      this.empty = view;
      this.status = 'ready';
      return { status: this.status, events: [] };
    }
    let reading = this.read(view, this.last, this.empty);
    if (reading.kind === 'blocked' && tMs - this.lastRealign > 1000) {
      // Perhaps the phone or the board was nudged: find the board again and look once more.
      this.lastRealign = tMs;
      const refined = refineHomography(frame, this.h, this.kind, [10, 6, 4, 3]);
      if (refined) {
        const before = this.h;
        this.setHomography(refined.h);
        view = makeView(warp(frame, this.mapFor(frame)));
        reading = this.read(view, this.last, this.empty);
        if (reading.kind === 'blocked') this.setHomography(before);
      }
    }

    const events: DetectorEvent[] = [];
    switch (reading.kind) {
      case 'blocked':
        this.status = 'blocked';
        return { status: this.status, events };
      case 'takeout':
        // Without a hand in the picture the dart fell out by itself, and the turn goes on.
        if (this.peakMotion >= HAND_SHARE) events.push({ type: 'takeout' });
        this.inBoard = 0;
        this.empty = view;
        break;
      case 'removed':
        break;
      case 'darts':
        for (const tip of reading.tips) {
          if (this.inBoard >= MAX_DARTS) break;
          this.inBoard++;
          const at = toStandard(this.kind, tip.xMm, tip.yMm);
          events.push({ type: 'dart', ...tip, xMm: at.x, yMm: at.y });
        }
        break;
      case 'unclear':
        // Not taken over into the reference: a dart that was missed would else be part of
        // the empty board, and pulling it out would look like a new one.
        this.peakMotion = 0;
        this.status = 'ready';
        return { status: this.status, events };
      case 'same':
        // Follow slow changes of the light.
        if (this.inBoard === 0) this.empty = view;
        break;
    }
    this.last = view;
    this.peakMotion = 0;
    this.status = 'ready';
    return { status: this.status, events };
  }

  private read(view: View, last: View, empty: View): Reading {
    const mask = difference(view.rgb, last);
    const blobs = findBlobs(mask);
    const clutter = blobs.reduce((sum, b) => sum + b.area, 0) * MM * MM;
    if (clutter < MIN_DART_MM2) return { kind: clutter < QUIET_MM2 ? 'same' : 'unclear' };

    if (this.inBoard > 0) {
      const sinceEmpty = difference(view.rgb, empty);
      const left = findBlobs(sinceEmpty);
      if (sum(left) * MM * MM < MIN_DART_MM2) return { kind: 'takeout' };
      let changed = 0;
      let backToEmpty = 0;
      for (const blob of blobs) {
        for (const i of blob.pixels) {
          changed++;
          if (sinceEmpty[i] !== STRONG) backToEmpty++;
        }
      }
      if (backToEmpty > changed * 0.7) return { kind: 'removed' };
    }

    const { tips, rest } = findDarts(mask, blobs, this.h);
    if (tips.length === 0 && clutter <= MAX_CLUTTER_MM2) return { kind: 'unclear' };
    if (tips.length === 0 || tips.length > MAX_DARTS || sum(rest) * MM * MM > MAX_CLUTTER_MM2) return { kind: 'blocked' };
    return { kind: 'darts', tips };
  }

  private setHomography(h: Homography): void {
    this.h = h;
    this.map = null;
  }

  private mapFor(frame: Frame): Float32Array {
    if (this.map && this.mapWidth === frame.width && this.mapHeight === frame.height) return this.map;
    const map = new Float32Array(N * N * 2);
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const p = project(this.h, col * MM - HALF_MM, HALF_MM - row * MM);
        const ok = p.x >= 0 && p.y >= 0 && p.x < frame.width - 1 && p.y < frame.height - 1;
        const o = (row * N + col) * 2;
        map[o] = ok ? p.x : -1;
        map[o + 1] = ok ? p.y : -1;
      }
    }
    this.map = map;
    this.mapWidth = frame.width;
    this.mapHeight = frame.height;
    this.coarse = null;
    return map;
  }
}

const sum = (blobs: Blob[]) => blobs.reduce((s, b) => s + b.area, 0);

function sampleCoarse(frame: Frame, map: Float32Array): Uint8Array {
  const out = new Uint8Array(CN * CN);
  for (let r = 0; r < CN; r++) {
    for (let c = 0; c < CN; c++) {
      const o = (r * COARSE * N + c * COARSE) * 2;
      const x = map[o] ?? -1;
      if (x < 0) continue;
      const p = (Math.round(map[o + 1] ?? 0) * frame.width + Math.round(x)) * 4;
      // Green carries most of the brightness; +1 row smooths sensor noise.
      out[r * CN + c] = ((frame.data[p + 1] ?? 0) + (frame.data[p + 5] ?? 0)) >> 1;
    }
  }
  return out;
}

function motionShare(a: Uint8Array, b: Uint8Array): number {
  let changed = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > MOTION_LEVEL) changed++;
  return changed / a.length;
}

/** Top view of the board, bilinear, RGB. Pixels outside the frame stay black. */
function warp(frame: Frame, map: Float32Array): Uint8Array {
  const { data, width } = frame;
  const out = new Uint8Array(N * N * 3);
  for (let i = 0; i < N * N; i++) {
    const x = map[i * 2] ?? -1;
    if (x < 0) continue;
    const y = map[i * 2 + 1] ?? 0;
    const x0 = x | 0;
    const y0 = y | 0;
    const fx = x - x0;
    const fy = y - y0;
    const p = (y0 * width + x0) * 4;
    const q = p + width * 4;
    for (let c = 0; c < 3; c++) {
      const top = (data[p + c] ?? 0) * (1 - fx) + (data[p + 4 + c] ?? 0) * fx;
      const bottom = (data[q + c] ?? 0) * (1 - fx) + (data[q + 4 + c] ?? 0) * fx;
      out[i * 3 + c] = top * (1 - fy) + bottom * fy + 0.5;
    }
  }
  return out;
}

function makeView(rgb: Uint8Array): View {
  const lo = new Uint8Array(rgb);
  const hi = new Uint8Array(rgb);
  spread(lo, 3, Math.min);
  spread(lo, N * 3, Math.min);
  spread(hi, 3, Math.max);
  spread(hi, N * 3, Math.max);
  return { rgb, lo, hi };
}

/** In-place 1×3 min or max filter along one direction. */
function spread(a: Uint8Array, stride: number, pick: (...v: number[]) => number): void {
  const src = new Uint8Array(a);
  for (let i = stride; i < a.length - stride; i++) a[i] = pick(src[i - stride] ?? 0, src[i] ?? 0, src[i + stride] ?? 0);
}

const STRONG = 2;
const WEAK = 1;

/** Marks (STRONG or WEAK) where `rgb` shows something the reference doesn't, ignoring exposure changes and shadows. */
function difference(rgb: Uint8Array, ref: View): Uint8Array {
  const gain = [0, 1, 2].map((c) => exposureGain(rgb, ref.rgb, c));
  const mask = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    let max = 0;
    let darker = 0;
    let minRatio = Infinity;
    let maxRatio = 0;
    for (let c = 0; c < 3; c++) {
      const o = i * 3 + c;
      const v = (rgb[o] ?? 0) / (gain[c] ?? 1);
      const lo = ref.lo[o] ?? 0;
      const hi = ref.hi[o] ?? 0;
      const d = v < lo ? lo - v : v > hi ? v - hi : 0;
      if (d > max) max = d;
      if (v < lo) darker++;
      const ratio = (v + 6) / ((ref.rgb[o] ?? 0) + 6);
      if (ratio < minRatio) minRatio = ratio;
      if (ratio > maxRatio) maxRatio = ratio;
    }
    if (max < WEAK_LEVEL) continue;
    // A shadow dims all channels alike and never to near black.
    let shadow = darker === 3 && minRatio > 0.25 && maxRatio - minRatio < 0.1;
    if (!shadow && darker > 0) {
      // On a colour edge the ratio means little: accept anything a shadow could make of
      // the colours around it.
      let edge = 0;
      let possible = true;
      for (let c = 0; c < 3; c++) {
        const o = i * 3 + c;
        const v = (rgb[o] ?? 0) / (gain[c] ?? 1);
        const lo = ref.lo[o] ?? 0;
        const hi = ref.hi[o] ?? 0;
        edge = Math.max(edge, hi - lo);
        if (v < lo * 0.5 - 6 || v > hi) possible = false;
      }
      shadow = possible && edge > 60;
    }
    if (shadow) continue;
    if (max >= DIFF_LEVEL) mask[i] = STRONG;
    // Faint and darker is more likely the soft edge of a shadow than steel.
    else if (darker < 3) mask[i] = WEAK;
  }
  return mask;
}

/** Median brightness ratio between two views, from a sparse sample. */
function exposureGain(rgb: Uint8Array, ref: Uint8Array, channel: number): number {
  const counts = new Uint32Array(400);
  let total = 0;
  for (let i = channel; i < rgb.length; i += 3 * 37) {
    const r = ref[i] ?? 0;
    if (r < 60 || r > 245) continue;
    const bin = Math.min(399, Math.round(((rgb[i] ?? 0) / r) * 100));
    counts[bin] = (counts[bin] ?? 0) + 1;
    total++;
  }
  if (total < 100) return 1;
  let seen = 0;
  for (let bin = 0; bin < counts.length; bin++) {
    seen += counts[bin] ?? 0;
    if (seen * 2 >= total) return Math.max(0.3, bin / 100);
  }
  return 1;
}

interface Blob {
  area: number;
  pixels: number[];
}

/** Connected strong regions of the mask, joining across gaps of up to 2 pixels. Specks are dropped. */
function findBlobs(mask: Uint8Array): Blob[] {
  const seen = new Uint8Array(mask.length);
  const blobs: Blob[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== STRONG || seen[start]) continue;
    const pixels = [start];
    seen[start] = 1;
    // `pixels` doubles as the queue: it grows while we walk it.
    for (const i of pixels) {
      const row = Math.floor(i / N);
      const col = i % N;
      for (let r = Math.max(0, row - 3); r <= Math.min(N - 1, row + 3); r++) {
        for (let c = Math.max(0, col - 3); c <= Math.min(N - 1, col + 3); c++) {
          const j = r * N + c;
          if (mask[j] === STRONG && !seen[j]) {
            seen[j] = 1;
            pixels.push(j);
          }
        }
      }
    }
    if (pixels.length >= 8) blobs.push({ area: pixels.length, pixels });
  }
  return blobs;
}

interface Axis {
  /** A point on the line and its unit direction, in mm. */
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const toMm = (i: number) => ({ x: (i % N) * MM - HALF_MM, y: HALF_MM - Math.floor(i / N) * MM });

/**
 * Finds the darts in a mask. A dart rarely shows up in one piece: wires and fields of
 * its own colour cut it up. So look for the longest straight run across all pieces,
 * take the pieces on it as one dart, and repeat with what is left.
 */
function findDarts(mask: Uint8Array, blobs: Blob[], h: Homography): { tips: Tip[]; rest: Blob[] } {
  const tips: Tip[] = [];
  let rest = blobs;
  // Without the specks that findBlobs dropped.
  const free = new Uint8Array(mask.length);
  for (const b of blobs) for (const i of b.pixels) free[i] = STRONG;
  while (tips.length <= MAX_DARTS && sum(rest) * MM * MM >= MIN_DART_MM2) {
    const line = longestRun(free, rest.flatMap((b) => b.pixels));
    if (!line) break;
    const on = rest.filter((b) => b.pixels.some((i) => isNear(toMm(i), line)));
    const tip = readDart(mask, on.flatMap((b) => b.pixels), line, h);
    if (!tip) break;
    if (tips.length > 0 && (sum(on) * MM * MM < MIN_EXTRA_DART_MM2 || tip.confidence < MIN_EXTRA_CONFIDENCE)) break;
    tips.push(tip);
    rest = rest.filter((b) => !on.includes(b));
    for (const b of on) for (const i of b.pixels) free[i] = 0;
  }
  return { tips, rest };
}

/** A straight run of changed pixels, from `from` to `to` mm along the axis. */
interface Run extends Axis {
  from: number;
  to: number;
}

const along = (p: { x: number; y: number }, a: Axis) => (p.x - a.x) * a.dx + (p.y - a.y) * a.dy;
const across = (p: { x: number; y: number }, a: Axis) => (p.y - a.y) * a.dx - (p.x - a.x) * a.dy;

/** On the run, or on its extension where a torn-up flight may be. */
function isNear(p: { x: number; y: number }, run: Run): boolean {
  const t = along(p, run);
  return Math.abs(across(p, run)) < 4 && t > run.from - 40 && t < run.to + 40;
}

function longestRun(mask: Uint8Array, pixels: readonly number[]): Run | null {
  let best: Run | null = null;
  let bestFilled = 0;
  // Fixed-seed sampling, so the same frame always gives the same answer.
  let seed = 1;
  const pick = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return toMm(pixels[Math.floor((seed / 4294967296) * pixels.length)] ?? 0);
  };
  for (let i = 0; i < 700; i++) {
    const p = pick();
    const q = pick();
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < 12) continue;
    const axis = { x: p.x, y: p.y, dx: (q.x - p.x) / d, dy: (q.y - p.y) / d };
    const back = walk(mask, axis, 0, -1);
    const ahead = walk(mask, axis, 0, 1);
    if (back.filled + ahead.filled > bestFilled) {
      bestFilled = back.filled + ahead.filled;
      best = { ...axis, from: back.end, to: ahead.end };
    }
  }
  return best && best.to - best.from >= MIN_DART_LENGTH_MM ? best : null;
}

/** Follows the axis until the dart ends, bridging gaps. */
function walk(mask: Uint8Array, axis: Axis, start: number, sign: 1 | -1): { end: number; filled: number } {
  const step = MM / 2;
  let end = start;
  let filled = 0;
  let gap = 0;
  /** What has been seen since the last long gap, until it is long enough to count. */
  let piece = MIN_PIECE_MM;
  for (let t = start; gap <= MAX_GAP_MM; t += step * sign) {
    if (onDart(mask, axis, t)) {
      piece += step;
      if (piece >= MIN_PIECE_MM) {
        end = t;
        filled += step;
        gap = 0;
      } else gap += step;
    } else {
      gap += step;
      if (Math.abs(t - end) > SMALL_GAP_MM) piece = 0;
    }
  }
  return { end, filled };
}

/** The tip of the dart on `run`, or null if its pixels can't be a dart. */
function readDart(mask: Uint8Array, pixels: readonly number[], run: Run, h: Homography): Tip | null {
  if (pixels.length * MM * MM > MAX_DART_MM2) return null;
  const points = pixels.map(toMm);
  const offsets = points.map((p) => Math.abs(across(p, run))).sort((a, b) => a - b);
  if (2 * (offsets[Math.floor(0.97 * offsets.length)] ?? 0) > MAX_DART_WIDTH_MM) return null;

  // Which end is the tip? Anything above the board plane is displaced away from the
  // camera, i.e. towards growing depth, so the flight points that way. The flight end
  // is also the one with more to see.
  const gx = h[6] / h[8];
  const gy = h[7] / h[8];
  const slope = Math.hypot(gx, gy);
  const depthCue = slope > 0 ? ((run.dx * gx + run.dy * gy) / slope) * Math.min(1, slope * 170 * 15) : 0;
  const middle = (run.from + run.to) / 2;
  const widthCue = (2 * points.filter((p) => along(p, run) > middle).length) / points.length - 1;
  let axis: Axis = run;
  // Point the axis from the tip to the flight.
  if (depthCue + widthCue < 0) axis = { x: run.x, y: run.y, dx: -run.dx, dy: -run.dy };

  // Fit the line to the slim front part only; the flight is wide and lopsided.
  const length = run.to - run.from;
  const front = axis === run ? run.from : -run.to;
  const centre = { x: axis.x + axis.dx * (front + length / 2), y: axis.y + axis.dy * (front + length / 2) };
  for (const band of [4, 2.5]) {
    const slim = points.filter((p) => {
      const t = along(p, axis);
      return Math.abs(across(p, axis)) < band && Math.abs(t - along(centre, axis) + length * 0.22) < length * 0.32;
    });
    if (slim.length < 25) break;
    const next = fitLine(slim);
    const flip = next.dx * axis.dx + next.dy * axis.dy < 0 ? -1 : 1;
    axis = { x: next.x, y: next.y, dx: next.dx * flip, dy: next.dy * flip };
  }

  const tip = lastPixels(mask, axis, along(centre, axis));
  if (!tip) return null;
  const agreement = depthCue * widthCue > 0 ? 1 : 0.6;
  return { xMm: tip.x, yMm: tip.y, axisX: axis.dx, axisY: axis.dy, confidence: agreement * Math.min(1, length / 80) };
}

/** Where the changed pixels along the axis end, going from `start` towards the tip (falling t). */
function lastPixels(mask: Uint8Array, axis: Axis, start: number): { x: number; y: number } | null {
  // The axis is a fit, so follow the dart sideways as it goes. The band is narrow because
  // the dart's shadow leaves the tip in another direction and must not be followed.
  const reach = 1.4;
  let end: number | null = null;
  let side = 0;
  let gap = 0;
  let piece = MIN_PIECE_MM;
  for (let t = start; gap <= MAX_GAP_MM; t -= MM) {
    let n = 0;
    let offsets = 0;
    for (let off = side - reach; off <= side + reach; off += MM / 2) {
      const col = Math.round((axis.x + axis.dx * t - axis.dy * off + HALF_MM) / MM);
      const row = Math.round((HALF_MM - axis.y - axis.dy * t - axis.dx * off) / MM);
      if (col >= 0 && row >= 0 && col < N && row < N && mask[row * N + col]) {
        n++;
        offsets += off;
      }
    }
    if (n > 0) {
      piece += MM;
      if (piece >= MIN_PIECE_MM) {
        side = side * 0.85 + (offsets / n) * 0.15;
        end = t;
        gap = 0;
        continue;
      }
    } else if (gap > SMALL_GAP_MM) piece = 0;
    gap += MM;
  }
  if (end === null) return null;
  // The steel point is thin and grey; close to the board it may only show faintly.
  const beside = { ...axis, x: axis.x - axis.dy * side, y: axis.y + axis.dx * side };
  for (let t = end, stop = end - 6; t > stop && t > end - 1.5; t -= MM / 2) if (onDart(mask, beside, t)) end = t;
  return { x: axis.x + axis.dx * end - axis.dy * side, y: axis.y + axis.dy * end + axis.dx * side };
}

/** Is there a changed pixel within about 1 mm of the axis at position t? */
function onDart(mask: Uint8Array, axis: Axis, t: number): boolean {
  for (const off of [-1.2, -0.6, 0, 0.6, 1.2]) {
    const x = axis.x + axis.dx * t - axis.dy * off;
    const y = axis.y + axis.dy * t + axis.dx * off;
    const col = Math.round((x + HALF_MM) / MM);
    const row = Math.round((HALF_MM - y) / MM);
    if (col >= 0 && row >= 0 && col < N && row < N && mask[row * N + col]) return true;
  }
  return false;
}

/** Principal axis of a set of points. */
function fitLine(points: readonly { x: number; y: number }[]): Axis {
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= points.length;
  my /= points.length;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const p of points) {
    xx += (p.x - mx) ** 2;
    xy += (p.x - mx) * (p.y - my);
    yy += (p.y - my) ** 2;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  return { x: mx, y: my, dx: Math.cos(angle), dy: Math.sin(angle) };
}
