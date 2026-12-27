// Plane-to-image mapping. Pure: no DOM.
//
// Everywhere in vision/ a homography maps board millimetres to image pixels
// (row-major 3×3). Image y points down, board y points up; the matrix absorbs that.

export type Homography = readonly [number, number, number, number, number, number, number, number, number];

export interface Point {
  x: number;
  y: number;
}

export function project(h: Homography, x: number, y: number): Point {
  const w = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
}

/** Inverse mapping (image → board), up to scale. */
export function invert(h: Homography): Homography {
  const [a, b, c, d, e, f, g, i, j] = h;
  return [
    e * j - f * i, c * i - b * j, b * f - c * e,
    f * g - d * j, a * j - c * g, c * d - a * f,
    d * i - e * g, b * g - a * i, a * e - b * d,
  ];
}

/** Solves A·x = b (n×n, row-major) by Gaussian elimination; null if singular. */
export function solve(a: number[], b: number[]): number[] | null {
  const n = b.length;
  const m = Float64Array.from(a);
  const x = Float64Array.from(b);
  const at = (r: number, c: number) => m[r * n + c] ?? 0;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(at(r, col)) > Math.abs(at(pivot, col))) pivot = r;
    if (Math.abs(at(pivot, col)) < 1e-12) return null;
    if (pivot !== col) {
      for (let c = 0; c < n; c++) {
        const tmp = at(col, c);
        m[col * n + c] = at(pivot, c);
        m[pivot * n + c] = tmp;
      }
      const tmp = x[col] ?? 0;
      x[col] = x[pivot] ?? 0;
      x[pivot] = tmp;
    }
    for (let r = col + 1; r < n; r++) {
      const k = at(r, col) / at(col, col);
      if (k === 0) continue;
      for (let c = col; c < n; c++) m[r * n + c] = at(r, c) - k * at(col, c);
      x[r] = (x[r] ?? 0) - k * (x[col] ?? 0);
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let sum = x[r] ?? 0;
    for (let c = r + 1; c < n; c++) sum -= at(r, c) * (x[c] ?? 0);
    x[r] = sum / at(r, r);
  }
  return [...x];
}

/**
 * The homography that fits four or more board ↔ image pairs best (exactly, for four), or
 * null if the image points can't be a view of the board's front: three in a line, crossed
 * over, or mirrored. The first four of `board` must run clockwise as seen from the front.
 */
export function fitHomography(board: readonly Point[], image: readonly Point[]): Homography | null {
  if (board.length < 4 || image.length !== board.length) return null;
  for (let i = 0; i < 4; i++) {
    const p = image[i];
    const q = image[(i + 1) % 4];
    const r = image[(i + 2) % 4];
    if (!p || !q || !r) return null;
    // Clockwise on screen is a positive turn, because image y points down.
    if ((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) <= 1) return null;
  }
  // Scaled to about ±1 on both sides, so the elimination is well conditioned.
  const bs = 1 / 170;
  const is = 1 / 1000;
  const ata = new Array<number>(64).fill(0);
  const atb = new Array<number>(8).fill(0);
  const add = (row: number[], value: number) => {
    for (const [r, v] of row.entries()) {
      atb[r] = (atb[r] ?? 0) + v * value;
      for (const [c, w] of row.entries()) ata[r * 8 + c] = (ata[r * 8 + c] ?? 0) + v * w;
    }
  };
  for (const [i, p] of board.entries()) {
    const q = image[i];
    if (!q) return null;
    const [x, y, u, v] = [p.x * bs, p.y * bs, q.x * is, q.y * is];
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const s = solve(ata, atb);
  if (!s) return null;
  const [h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0, h6 = 0, h7 = 0] = s;
  return [(h0 * bs) / is, (h1 * bs) / is, h2 / is, (h3 * bs) / is, (h4 * bs) / is, h5 / is, h6 * bs, h7 * bs, 1];
}

/** Below this, tests on synthetic frames lose darts. */
export const MIN_VIEW_ANGLE_DEG = 30;

/**
 * How far the camera is from looking straight at the board, in degrees: from the front
 * a circle stays a circle, from the side it becomes an ellipse.
 */
export function viewAngleDeg(h: Homography): number {
  const at = project(h, 0, 0);
  const px = project(h, 1, 0);
  const py = project(h, 0, 1);
  const [a, b, c, d] = [px.x - at.x, py.x - at.x, px.y - at.y, py.y - at.y];
  const sum = a * a + b * b + c * c + d * d;
  const det = Math.abs(a * d - b * c);
  // Ratio of the ellipse's axes, from the singular values of the local scaling.
  const root = Math.sqrt(Math.max(0, sum * sum - 4 * det * det));
  const ratio = Math.sqrt((sum - root) / (sum + root));
  return (Math.acos(Math.min(1, ratio)) * 180) / Math.PI;
}
