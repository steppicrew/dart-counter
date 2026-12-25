// Finds how far a view of the board has moved against an earlier view, from the pictures
// alone. A phone on a stand is never quite still: a step on the floor or a dart hitting the
// board moves the picture by some pixels, and every wire would look like a change. This
// works for any board, because it needs no idea of what a board looks like.
//
// Lucas-Kanade: from coarse to fine, solve for the mapping that makes the brightness fit.
// Darts and hands are outliers and lose their weight.

import { solve, type Homography } from './homography.ts';

interface Layer {
  size: number;
  /** mm per pixel. */
  mm: number;
  lum: Float32Array;
}

/** Brightness of a square top view at 1/2, 1/4 and 1/8 of its resolution. */
export type Pyramid = readonly Layer[];

export function pyramid(rgb: Uint8Array, size: number, mm: number): Pyramid {
  const lum = new Float32Array(size * size);
  for (let i = 0; i < lum.length; i++) lum[i] = ((rgb[i * 3] ?? 0) + 2 * (rgb[i * 3 + 1] ?? 0) + (rgb[i * 3 + 2] ?? 0)) / 4;
  const layers: Layer[] = [];
  let from: Layer = { size, mm, lum };
  for (let n = 0; n < 3; n++) {
    from = halve(from);
    layers.push(from);
  }
  return layers;
}

function halve({ size, mm, lum }: Layer): Layer {
  const half = size >> 1;
  const out = new Float32Array(half * half);
  for (let r = 0; r < half; r++) {
    for (let c = 0; c < half; c++) {
      const i = r * 2 * size + c * 2;
      out[r * half + c] = ((lum[i] ?? 0) + (lum[i + 1] ?? 0) + (lum[i + size] ?? 0) + (lum[i + size + 1] ?? 0)) / 4;
    }
  }
  return { size: half, mm: mm * 2, lum: out };
}

/** The board and its number ring. What is beside it may be metres behind and moves differently. */
const RADIUS_MM = 215;
/** Scales positions to about ±1, so that the equations are well conditioned. */
const UNIT_MM = 200;
const MIN_GRADIENT = 4;
const MAX_POINTS = 5000;
/** Further than this, it is a guess. */
const MAX_SHIFT_MM = 30;

/**
 * The mapping (in board mm, close to the identity) from places in `ref` to the same places
 * in `view`, or null if the two don't show the same scene.
 */
export function register(view: Pyramid, ref: Pyramid): Homography | null {
  let p = [0, 0, 0, 0, 0, 0, 0, 0];
  let agreement = 0;
  for (let level = ref.length - 1; level >= 0; level--) {
    const [v, r] = [view[level], ref[level]];
    if (!v || !r) return null;
    const points = edges(r);
    if (points.length < 200) return null;
    if (level === ref.length - 1) {
      // First only a shift: with all eight parameters it would run astray from far off.
      for (let i = 0; i < 10; i++) {
        const next = improve(v, r, points, p, true);
        if (!next) return null;
        p = next.p;
      }
    }
    for (let i = 0; i < 6; i++) {
      const next = improve(v, r, points, p, false);
      if (!next) return null;
      p = next.p;
      agreement = next.agreement;
      if (next.step < 0.01 / UNIT_MM) break;
    }
  }
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = p;
  const m: Homography = [1 + a, b, c * UNIT_MM, d, 1 + e, f * UNIT_MM, g / UNIT_MM, h / UNIT_MM, 1];
  return agreement > 0.6 && shiftMm(m) < MAX_SHIFT_MM ? m : null;
}

/** Largest movement of a point on the double ring. */
export function shiftMm(m: Homography): number {
  let max = 0;
  for (const [x, y] of [[170, 0], [0, 170], [-170, 0], [0, -170]] as const) {
    const w = m[6] * x + m[7] * y + m[8];
    max = Math.max(max, Math.hypot((m[0] * x + m[1] * y + m[2]) / w - x, (m[3] * x + m[4] * y + m[5]) / w - y));
  }
  return max;
}

/** a after b. */
export function compose(a: Homography, b: Homography): Homography {
  const at = (r: number, c: number) => [0, 1, 2].reduce((s, k) => s + (a[r * 3 + k] ?? 0) * (b[k * 3 + c] ?? 0), 0);
  const w = at(2, 2);
  return [at(0, 0) / w, at(0, 1) / w, at(0, 2) / w, at(1, 0) / w, at(1, 1) / w, at(1, 2) / w, at(2, 0) / w, at(2, 1) / w, 1];
}

/** Pixels with enough contrast to show a movement. */
function edges({ size, mm, lum }: Layer): number[] {
  const found: number[] = [];
  const radius = RADIUS_MM / mm;
  for (let r = 2; r < size - 2; r++) {
    for (let c = 2; c < size - 2; c++) {
      if (Math.hypot(r - size / 2, c - size / 2) > radius) continue;
      const i = r * size + c;
      // Black: outside the camera's picture.
      if (!lum[i] || !lum[i - 1] || !lum[i + 1] || !lum[i - size] || !lum[i + size]) continue;
      const gx = ((lum[i + 1] ?? 0) - (lum[i - 1] ?? 0)) / 2;
      const gy = ((lum[i + size] ?? 0) - (lum[i - size] ?? 0)) / 2;
      if (gx * gx + gy * gy > MIN_GRADIENT ** 2) found.push(i);
    }
  }
  // Not every nth: that would beat with the rows.
  const keep = MAX_POINTS / found.length;
  return keep >= 1 ? found : found.filter((_, n) => (n * 0.6180339887) % 1 < keep);
}

/** One Gauss-Newton step for the mapping, together with the exposure (gain and offset). */
function improve(view: Layer, ref: Layer, points: readonly number[], p: readonly number[], shiftOnly: boolean) {
  const { size, mm, lum } = view;
  const [p0 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, p6 = 0, p7 = 0] = p;
  const scale = mm / UNIT_MM;
  const n = points.length;
  const values = new Float32Array(n);
  const refs = new Float32Array(n);
  // x, y, u, v and the gradient at (u, v), for each point.
  const geo = new Float64Array(n * 6);
  let used = 0;
  for (const i of points) {
    const x = ((i % size) - size / 2) * scale;
    const y = (size / 2 - Math.floor(i / size)) * scale;
    const w = 1 + p6 * x + p7 * y;
    const u = ((1 + p0) * x + p1 * y + p2) / w;
    const v = (p3 * x + (1 + p4) * y + p5) / w;
    const col = u / scale + size / 2;
    const row = size / 2 - v / scale;
    const c0 = Math.floor(col);
    const r0 = Math.floor(row);
    if (c0 < 1 || r0 < 1 || c0 >= size - 2 || r0 >= size - 2) continue;
    const fc = col - c0;
    const fr = row - r0;
    const j = r0 * size + c0;
    const [a, b, c, d] = [lum[j] ?? 0, lum[j + 1] ?? 0, lum[j + size] ?? 0, lum[j + size + 1] ?? 0];
    if (!a || !b || !c || !d) continue;
    values[used] = (a * (1 - fc) + b * fc) * (1 - fr) + (c * (1 - fc) + d * fc) * fr;
    refs[used] = ref.lum[i] ?? 0;
    const gx = ((b - a) * (1 - fr) + (d - c) * fr) / scale;
    const gy = -((c - a) * (1 - fc) + (d - b) * fc) / scale;
    geo.set([x, y, u, v, gx, gy], used * 6);
    used++;
  }
  if (used < 150) return null;

  const [gain, offset] = exposure(values.subarray(0, used), refs.subarray(0, used));
  const residuals = new Float32Array(used);
  for (let k = 0; k < used; k++) residuals[k] = (values[k] ?? 0) - gain * (refs[k] ?? 0) - offset;
  const typical = residuals.map(Math.abs).sort()[used >> 1] ?? 0;
  const spread = Math.max(4, 2 * typical);

  const m = shiftOnly ? 4 : 10;
  const ata = new Array<number>(m * m).fill(0);
  const atb = new Array<number>(m).fill(0);
  const row = new Array<number>(m).fill(0);
  let agree = 0;
  for (let k = 0; k < used; k++) {
    const e = residuals[k] ?? 0;
    if (Math.abs(e) < 20) agree++;
    const weight = 1 / (1 + (e / spread) ** 2) ** 2;
    const o = k * 6;
    const [x, y, u, v, gx, gy] = [geo[o] ?? 0, geo[o + 1] ?? 0, geo[o + 2] ?? 0, geo[o + 3] ?? 0, geo[o + 4] ?? 0, geo[o + 5] ?? 0];
    const t = gx * u + gy * v;
    // Gain and offset last, so that both sizes share the code.
    const terms = shiftOnly ? [gx, gy] : [gx * x, gx * y, gx, gy * x, gy * y, gy, -t * x, -t * y];
    for (const [c, value] of terms.entries()) row[c] = value;
    row[m - 2] = -(refs[k] ?? 0) / 100;
    row[m - 1] = -1;
    for (let r = 0; r < m; r++) {
      const wr = (row[r] ?? 0) * weight;
      atb[r] = (atb[r] ?? 0) - wr * e;
      for (let c = 0; c < m; c++) ata[r * m + c] = (ata[r * m + c] ?? 0) + wr * (row[c] ?? 0);
    }
  }
  for (let r = 0; r < m; r++) ata[r * m + r] = (ata[r * m + r] ?? 0) * 1.0001 + 1e-6;
  const delta = solve(ata, atb);
  if (!delta) return null;
  const change = shiftOnly ? [0, 0, delta[0] ?? 0, 0, 0, delta[1] ?? 0, 0, 0] : delta.slice(0, 8);
  return {
    p: p.map((value, i) => value + (change[i] ?? 0)),
    step: Math.max(...change.map(Math.abs)),
    agreement: agree / points.length,
  };
}

/** Rough gain and offset from the spread of brightness; the solver refines both. */
function exposure(values: Float32Array, refs: Float32Array): [number, number] {
  const quartiles = (a: Float32Array) => {
    const sorted = a.slice().sort();
    return [sorted[sorted.length >> 2] ?? 0, sorted[(sorted.length * 3) >> 2] ?? 0] as const;
  };
  const [v1, v3] = quartiles(values);
  const [r1, r3] = quartiles(refs);
  const gain = Math.min(2.5, Math.max(0.4, (v3 - v1) / Math.max(1, r3 - r1)));
  return [gain, (v1 + v3) / 2 - (gain * (r1 + r3)) / 2];
}
