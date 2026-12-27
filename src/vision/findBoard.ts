// Finds the board in a picture without any help. Steel-tip and electronic boards share
// one thing that nothing else has: twenty light and dark fields in turn around a centre.
// So try very many rough views of a board on a small picture and keep the ones where the
// light fields are light and the dark ones dark; then let the exact alignment decide.

import type { BoardKind } from '../board/electronic.ts';
import { polarToBoard, SEGMENT_ANGLE_DEG } from '../board/geometry.ts';
import { refineHomography, type Frame, type Refined } from './calibration.ts';
import type { Homography } from './homography.ts';

/** Longer side of the small picture. */
const SMALL = 480;
/** The middle of each single field, inside and outside the treble ring. */
const FIELDS = Array.from({ length: 40 }, (_, n) => {
  // In an order that covers the whole board early: 7 has no common factor with 40.
  const i = (n * 7) % 40;
  return polarToBoard(i < 20 ? 65 : 134, i * SEGMENT_ANGLE_DEG);
});

interface Small {
  lum: Float32Array;
  width: number;
  height: number;
  /** Small pixels per picture pixel. */
  scale: number;
}

interface Guess {
  h: Homography;
  score: number;
}

export interface Found extends Refined {
  kind: BoardKind;
}

/** Stricter than for an alignment by hand. Views that lock in at the wrong place reach 0.77, the right one 0.85 with darts in the board. */
const MIN_FOUND_QUALITY = 0.8;

/** Looks for an upright board, or returns null. Takes well under a second. */
export function findBoard(frame: Frame, kinds: readonly BoardKind[] = ['steel', 'electronic']): Found | null {
  const small = shrink(frame);
  let best: Found | null = null;
  for (const guess of guesses(small)) {
    const h = climb(small, guess);
    const s = small.scale;
    const full: Homography = [h[0] / s, h[1] / s, h[2] / s, h[3] / s, h[4] / s, h[5] / s, h[6], h[7], 1];
    for (const kind of kinds) {
      const rough = refineHomography(frame, full, kind, [14, 10, 7, 5, 3, 3]);
      // The first fit may still be a little off.
      const refined = rough && refineHomography(frame, rough.h, kind, [5, 3, 3, 2]);
      if (refined && refined.quality > (best?.quality ?? 0)) best = { ...refined, kind };
    }
    if (best && best.quality > 0.95) break;
  }
  return best && best.quality >= MIN_FOUND_QUALITY ? best : null;
}

function shrink({ data, width, height }: Frame): Small {
  const step = Math.max(1, Math.round(Math.max(width, height) / SMALL));
  const w = Math.floor(width / step);
  const h = Math.floor(height / step);
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) sum += data[((y * step + dy) * width + x * step + dx) * 4 + 1] ?? 0;
      }
      lum[y * w + x] = sum / (step * step);
    }
  }
  return { lum, width: w, height: h, scale: 1 / step };
}

/** How well the light and dark fields separate. 0 when a field lies outside the picture. */
function score({ lum, width, height }: Small, h: Homography): number {
  const at = new Int32Array(FIELDS.length);
  for (const [n, f] of FIELDS.entries()) {
    const w = h[6] * f.x + h[7] * f.y + 1;
    const x = Math.round((h[0] * f.x + h[1] * f.y + h[2]) / w);
    const y = Math.round((h[3] * f.x + h[4] * f.y + h[5]) / w);
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    at[n] = y * width + x;
  }
  return contrast(lum, 0, at);
}

/** Difference between the means of light and dark fields over the spread within each group. */
function contrast(lum: Float32Array, centre: number, offsets: Int32Array): number {
  let [sumL, sumD, sqL, sqD] = [0, 0, 0, 0];
  const n = offsets.length;
  // Light and dark take turns in FIELDS, because 7 is odd.
  for (let i = 0; i < n; i += 2) {
    // Most guesses are nonsense: give up after a few fields.
    if (i === 12 && sumL <= sumD) return 0;
    const dark = lum[centre + (offsets[i] ?? 0)] ?? 0;
    const light = lum[centre + (offsets[i + 1] ?? 0)] ?? 0;
    sumD += dark;
    sqD += dark * dark;
    sumL += light;
    sqL += light * light;
  }
  const [meanL, meanD] = [(2 * sumL) / n, (2 * sumD) / n];
  const variance = (2 * sqL) / n - meanL * meanL + ((2 * sqD) / n - meanD * meanD);
  return (meanL - meanD) / Math.sqrt(variance + 60);
}

type Direction = readonly [amount: number, turnDeg: number];
/** Where the camera may be: this far from the board's axis, and in which direction from it. */
const VIEWS: Direction[] = [
  [0, 0],
  ...[20, 33, 45, 56].flatMap((tilt) => Array.from({ length: 12 }, (_, i) => [tilt, i * 30] as const)),
];

/** How a phone held upright sees the board from there: the homography's rows, without the centre. */
function viewFrom([tiltDeg, turnDeg]: Direction, radius: number, focal: number) {
  const [tilt, turn] = [(tiltDeg * Math.PI) / 180, (turnDeg * Math.PI) / 180];
  // From the camera to the bull, and the camera's right and down as seen on the board.
  const [fx, fy, fz] = [-Math.sin(tilt) * Math.cos(turn), -Math.sin(tilt) * Math.sin(turn), -Math.cos(tilt)];
  const flat = Math.hypot(fx, fz);
  const [rx, rz] = [-fz / flat, fx / flat];
  const k = radius / 170;
  const distance = focal / k;
  return {
    u: [k * rx, 0] as const,
    v: [k * fy * rz, k * (fz * rx - fx * rz)] as const,
    w: [fx / distance, fy / distance] as const,
  };
}

/**
 * A board leaning against a wall, or a phone tilted up, turns the picture a little. Close to
 * that is a circle squeezed along any direction, without perspective.
 */
const SQUEEZES: Direction[] = [0.87, 0.75, 0.62].flatMap((flat) => Array.from({ length: 8 }, (_, i) => [flat, i * 22.5] as const));

function squeezed([flat, turnDeg]: Direction, radius: number) {
  const a = (turnDeg * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const k = radius / 170;
  const xy = k * (flat - 1) * c * s;
  return {
    u: [k * (flat * c * c + s * s), -xy] as const,
    v: [xy, -k * (flat * s * s + c * c)] as const,
    w: [0, 0] as const,
  };
}

/** Views worth a closer look, best first. */
function guesses(small: Small): Guess[] {
  const { width, height } = small;
  const found: Guess[] = [];
  const shorter = Math.min(width, height);
  for (let radius = shorter * 0.13; radius < shorter * 0.52; radius *= 1.13) {
    const step = Math.max(2, Math.round(radius * 0.08));
    const views = [
      ...VIEWS.map((v) => viewFrom(v, radius, Math.max(width, height) * 1.1)),
      ...SQUEEZES.map((q) => squeezed(q, radius)),
    ];
    for (const { u, v, w } of views) {
      // Relative to the centre, the fields are at the same place wherever the board is.
      const offsets = new Int32Array(FIELDS.length);
      let [left, right, up, down] = [0, 0, 0, 0];
      for (const [n, f] of FIELDS.entries()) {
        const depth = w[0] * f.x + w[1] * f.y + 1;
        const dx = Math.round((u[0] * f.x + u[1] * f.y) / depth);
        const dy = Math.round((v[0] * f.x + v[1] * f.y) / depth);
        offsets[n] = dy * width + dx;
        [left, right] = [Math.min(left, dx), Math.max(right, dx)];
        [up, down] = [Math.min(up, dy), Math.max(down, dy)];
      }
      for (let y = -up; y < height - down; y += step) {
        for (let x = -left; x < width - right; x += step) {
          const value = contrast(small.lum, y * width + x, offsets);
          if (value > 0.9) {
            const h: Homography = [u[0] + x * w[0], u[1] + x * w[1], x, v[0] + y * w[0], v[1] + y * w[1], y, w[0], w[1], 1];
            found.push({ h, score: value });
          }
        }
      }
    }
  }
  found.sort((a, b) => b.score - a.score);
  const kept: Guess[] = [];
  for (const g of found) {
    // A few per place: the best rough guess is not always the one that locks in.
    const near = kept.filter((k) => Math.hypot(k.h[2] - g.h[2], k.h[5] - g.h[5]) < shorter * 0.04).length;
    if (near < 6) kept.push(g);
    if (kept.length >= 16) break;
  }
  return kept;
}

/** Improves a guess by trying small changes of the picture positions of four points. */
function climb(small: Small, { h, score: start }: Guess): Homography {
  let best = h;
  let top = start;
  const k = Math.sqrt(Math.abs(h[0] * h[4] - h[1] * h[3])) * 170;
  for (let size = 0.08; size > 0.01; size *= 0.6) {
    for (let round = 0; round < 6; round++) {
      let improved = false;
      for (let i = 0; i < 8; i++) {
        for (const sign of [1, -1]) {
          const next = [...best] as unknown as Homography & number[];
          const amount = i === 2 || i === 5 ? k * size : i >= 6 ? size / 170 : (k / 170) * size;
          (next as number[])[i] = (next[i] ?? 0) + sign * amount;
          if (i >= 6) {
            // Tilting around the centre must not move it.
            const row = i - 6;
            (next as number[])[row] = (next[row] ?? 0) + sign * amount * next[2];
            (next as number[])[row + 3] = (next[row + 3] ?? 0) + sign * amount * next[5];
          }
          const value = score(small, next);
          if (value > top) {
            top = value;
            best = next;
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
  }
  return best;
}
