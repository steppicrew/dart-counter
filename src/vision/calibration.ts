// Finds the board precisely in a camera frame, starting from a rough alignment.
//
// The user drags four handles onto the double ring, which is good to a few
// millimetres. The board's own colour edges then pull the homography into place:
// for points on known edges, look across the edge for the expected colour change
// and solve for the homography that fits all of them.

import type { BoardKind } from '../board/electronic.ts';
import { polarToBoard, RADII, SEGMENT_ANGLE_DEG } from '../board/geometry.ts';
import { project, solve, type Homography, type Point } from './homography.ts';

/** RGBA pixels, laid out like ImageData. */
export interface Frame {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

type Rgb = readonly [number, number, number];

/** Typical colours as a camera sees them. Only the direction of change matters. */
const BLACK: Rgb = [30, 30, 30];
const CREAM: Rgb = [220, 205, 170];
const RED: Rgb = [190, 40, 45];
const GREEN: Rgb = [25, 120, 70];

/** Clockwise angles of the wires the user marks: 20/1, 6/10, 3/19, 11/14. */
const HANDLE_ANGLES_DEG = [9, 99, 189, 279] as const;
/** Those four on the outer double wire, then the bull. */
export const HANDLE_POINTS: readonly Point[] = [
  ...HANDLE_ANGLES_DEG.map((deg) => polarToBoard(RADII.doubleOuter, deg)),
  { x: 0, y: 0 },
];

interface EdgePoint {
  x: number;
  y: number;
  /** Unit vector across the edge, and the colour change along it. */
  nx: number;
  ny: number;
  change: Rgb;
  /** Edges of the same make: see `matchShare`. */
  group: string;
}

const minus = (a: Rgb, b: Rgb): Rgb => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Half the width of the black web of an electronic board, between two fields: a light field begins this far beside the wire. */
const HALF_WEB_MM = 2.1;

const EDGES: Record<BoardKind, readonly EdgePoint[]> = { steel: steelEdges(), electronic: electronicEdges() };

function steelEdges(): EdgePoint[] {
  const edges: EdgePoint[] = [];
  for (let i = 0; i < 20; i++) {
    const single = i % 2 === 0 ? BLACK : CREAM;
    const ring = i % 2 === 0 ? RED : GREEN;
    const nextSingle = i % 2 === 0 ? CREAM : BLACK;
    const nextRing = i % 2 === 0 ? GREEN : RED;
    const mid = i * SEGMENT_ANGLE_DEG;
    for (const offset of [-5, 0, 5]) {
      const dir = polarToBoard(1, mid + offset);
      const add = (r: number, change: Rgb) => edges.push({ x: dir.x * r, y: dir.y * r, nx: dir.x, ny: dir.y, change, group: `ring ${r} ${i % 2}` });
      add(RADII.trebleInner, minus(ring, single));
      add(RADII.trebleOuter, minus(single, ring));
      add(RADII.doubleInner, minus(ring, single));
      add(RADII.doubleOuter, minus(BLACK, ring));
    }
    // The wire clockwise of segment i, crossed clockwise.
    const wire = mid + SEGMENT_ANGLE_DEG / 2;
    const n = polarToBoard(1, wire + 90);
    for (const r of [50, 65, 80, 92, 115, 130, 145, 157]) {
      edges.push({ ...polarToBoard(r, wire), nx: n.x, ny: n.y, change: minus(nextSingle, single), group: `field ${i % 2}` });
    }
    for (const r of [103, 166]) {
      edges.push({ ...polarToBoard(r, wire), nx: n.x, ny: n.y, change: minus(nextRing, ring), group: `in ring ${i % 2}` });
    }
  }
  return edges;
}

/**
 * Electronic boards come in many colours, often without red and green. What they share is
 * light and dark fields in turn, and rings that look dark because of the thick plastic
 * between the fields. Measured on a photo of a G-40C.
 */
function electronicEdges(): EdgePoint[] {
  const edges: EdgePoint[] = [];
  const [darker, lighter] = [minus(BLACK, CREAM), minus(CREAM, BLACK)];
  for (let i = 0; i < 20; i++) {
    const mid = i * SEGMENT_ANGLE_DEG;
    if (i % 2 === 1) {
      for (const offset of [-5, -2.5, 0, 2.5, 5]) {
        const dir = polarToBoard(1, mid + offset);
        for (const [r, change] of [[94.1, darker], [111.2, lighter], [156.9, darker]] as const) {
          edges.push({ x: dir.x * r, y: dir.y * r, nx: dir.x, ny: dir.y, change, group: `ring ${r}` });
        }
      }
    }
    const wire = mid + SEGMENT_ANGLE_DEG / 2;
    const n = polarToBoard(1, wire + 90);
    for (const r of [45, 55, 65, 75, 85, 120, 130, 140, 150]) {
      const p = polarToBoard(r, wire);
      const side = i % 2 === 0 ? HALF_WEB_MM : -HALF_WEB_MM;
      edges.push({ x: p.x + n.x * side, y: p.y + n.y * side, nx: n.x, ny: n.y, change: i % 2 === 0 ? lighter : darker, group: `field ${i % 2}` });
    }
  }
  return edges;
}

export interface Refined {
  h: Homography;
  /** Share of the board's edges found where they should be, 0–1. */
  quality: number;
}

/** Below this share of matched edges the result is not trusted. */
export const MIN_QUALITY = 0.65;

const STEP_MM = 0.5;
/** How far to look for an edge when judging the result, how far a group may be shifted, and an edge within it. */
const JUDGE_MM = 5;
const MAX_GROUP_MM = 3.2;
const GOOD_MM = 1.5;
/** From this search range on, the alignment is good enough to tell what is typical for the board. */
const EVEN_OUT_MM = 5;

/** Pulls `h` onto the board of this kind in `frame`. Returns null when the board isn't recognisable there. */
export function refineHomography(frame: Frame, h: Homography, kind: BoardKind, searchMm: readonly number[] = [10, 7, 5, 3, 3]): Refined | null {
  let result: { h: Homography } | null = { h };
  for (const range of searchMm) result = result && refineOnce(frame, EDGES[kind], result.h, range);
  if (!result) return null;
  const quality = matchShare(frame, EDGES[kind], result.h);
  return quality >= MIN_QUALITY ? { h: result.h, quality } : null;
}

/**
 * Share of the edges that are where they should be. No two makes of board are alike: thick
 * bright wires and rings painted wider than the wires shift all edges of one kind by the same
 * 1 to 3 mm. That is no error, so each edge is compared with the others of its group.
 */
function matchShare(frame: Frame, edges: readonly EdgePoint[], h: Homography): number {
  const groups = new Map<string, number[]>();
  for (const edge of edges) {
    const offsets = groups.get(edge.group) ?? [];
    groups.set(edge.group, offsets);
    const offset = findEdge(frame, h, edge, JUDGE_MM);
    if (offset !== null) offsets.push(offset);
  }
  let good = 0;
  for (const offsets of groups.values()) {
    const usual = median(offsets);
    if (Math.abs(usual) < MAX_GROUP_MM) good += offsets.filter((o) => Math.abs(o - usual) < GOOD_MM).length;
  }
  return good / edges.length;
}

/**
 * Takes out what is typical for this make of board (see `matchShare`), so that the edges agree
 * on one place. What rings, or wires, have in common stays: that is the size and the turn.
 */
function evenOut(found: { edge: EdgePoint; offset: number }[]): void {
  const usual = new Map<string, number>();
  for (const { group } of new Set(found.map((f) => f.edge))) {
    if (!usual.has(group)) usual.set(group, median(found.filter((f) => f.edge.group === group).map((f) => f.offset)));
  }
  const family = (group: string) => group.replace(/ [\d.]+.*/, '');
  for (const f of found) {
    const own = usual.get(f.edge.group) ?? 0;
    const relatives = [...usual].filter(([group]) => family(group) === family(f.edge.group)).map(([, v]) => v);
    f.offset -= own - relatives.reduce((a, b) => a + b, 0) / relatives.length;
  }
}

function refineOnce(frame: Frame, edges: readonly EdgePoint[], h: Homography, range: number): { h: Homography } | null {
  const found: { edge: EdgePoint; offset: number }[] = [];
  for (const edge of edges) {
    const offset = findEdge(frame, h, edge, range);
    if (offset !== null) found.push({ edge, offset });
  }
  if (found.length < edges.length * 0.3) return null;
  if (range <= EVEN_OUT_MM) evenOut(found);

  // Gauss-Newton on the eight free parameters, with board and pixels scaled to ~1.
  const bs = 170;
  const ps = 1000;
  const p = [h[0] * bs, h[1] * bs, h[2], h[3] * bs, h[4] * bs, h[5], h[6] * bs * ps, h[7] * bs * ps].map((v) => v / h[8] / ps);
  const ata = new Array<number>(64).fill(0);
  const atb = new Array<number>(8).fill(0);
  // Robust weighting: neighbours pull together, a mark mistaken for an edge doesn't.
  const spread = Math.max(0.6, median(found.map((f) => Math.abs(f.offset))) * 2);
  for (const { edge, offset } of found) {
    const at = project(h, edge.x, edge.y);
    const ahead = project(h, edge.x + edge.nx, edge.y + edge.ny);
    // Across the edge in the image: only this component is observable.
    const tangent = project(h, edge.x - edge.ny, edge.y + edge.nx);
    let nu = tangent.y - at.y;
    let nv = -(tangent.x - at.x);
    const len = Math.hypot(nu, nv);
    nu /= len;
    nv /= len;
    const target = ((ahead.x - at.x) * nu + (ahead.y - at.y) * nv) * offset;
    const x = edge.x / bs;
    const y = edge.y / bs;
    const u = at.x / ps;
    const v = at.y / ps;
    const w = (p[6] ?? 0) * x + (p[7] ?? 0) * y + 1;
    const k = nu * u + nv * v;
    const row = [nu * x, nu * y, nu, nv * x, nv * y, nv, -k * x, -k * y].map((c) => c / w);
    const weight = 1 / (1 + (offset / spread) ** 2);
    for (let r = 0; r < 8; r++) {
      const rowR = (row[r] ?? 0) * weight;
      atb[r] = (atb[r] ?? 0) + (rowR * target) / ps;
      for (let c = 0; c < 8; c++) ata[r * 8 + c] = (ata[r * 8 + c] ?? 0) + rowR * (row[c] ?? 0);
    }
  }
  for (let r = 0; r < 8; r++) ata[r * 9] = (ata[r * 9] ?? 0) * 1.0001 + 1e-9;
  const delta = solve(ata, atb);
  if (!delta) return null;
  const q = p.map((v, i) => v + (delta[i] ?? 0));
  const [q0 = 0, q1 = 0, q2 = 0, q3 = 0, q4 = 0, q5 = 0, q6 = 0, q7 = 0] = q;
  return {
    h: [(q0 * ps) / bs, (q1 * ps) / bs, q2 * ps, (q3 * ps) / bs, (q4 * ps) / bs, q5 * ps, q6 / bs, q7 / bs, 1],
  };
}

/** Signed distance (mm, along the normal) from where the edge should be to where it is. */
function findEdge(frame: Frame, h: Homography, edge: EdgePoint, range: number): number | null {
  const { change } = edge;
  const norm = Math.hypot(...change);
  // Compare the mean of a few samples on either side, wider than a wire.
  const half = 4;
  const n = Math.round(range / STEP_MM);
  const line: number[] = [];
  for (let i = -n - half; i <= n + half; i++) {
    const p = project(h, edge.x + edge.nx * i * STEP_MM, edge.y + edge.ny * i * STEP_MM);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return null;
    const o = (y * frame.width + x) * 4;
    line.push(
      ((frame.data[o] ?? 0) * change[0] + (frame.data[o + 1] ?? 0) * change[1] + (frame.data[o + 2] ?? 0) * change[2]) / norm,
    );
  }
  const response: number[] = [];
  let best = -1;
  for (let i = 0; i <= 2 * n; i++) {
    let sum = 0;
    for (let k = 1; k <= half; k++) sum += (line[i + half + k] ?? 0) - (line[i + half - k] ?? 0);
    response.push(sum / half);
    if (best < 0 || sum / half > (response[best] ?? 0)) best = i;
  }
  const peak = response[best] ?? 0;
  if (peak < 18) return null;
  // Centre of the peak: finer than one step.
  let weight = 0;
  let moment = 0;
  for (let i = Math.max(0, best - 3); i <= Math.min(2 * n, best + 3); i++) {
    const v = Math.max(0, (response[i] ?? 0) - peak * 0.5);
    weight += v;
    moment += v * i;
  }
  return (moment / weight - n) * STEP_MM;
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
}
