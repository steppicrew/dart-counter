// Synthetic camera frames with exact ground truth, for the vision tests.
// A pinhole camera looks at a board drawn from geometry.ts; darts are simple 3D
// shapes that also cast a shadow. Not part of the app bundle.

import { RADII, scoreAt, SEGMENTS } from '../../board/geometry.ts';
import type { Frame } from '../calibration.ts';
import { invert, project, type Homography } from '../homography.ts';

type Vec = readonly [number, number, number];

export interface CameraSetup {
  width: number;
  height: number;
  /** Focal length in pixels. */
  focal: number;
  /** Camera position in mm, board coordinates; z points out of the board. */
  position: Vec;
  /** An electronic board in greys instead of a bristle board. */
  grey?: boolean;
  /** Like a Winmau Masters Pro: thick bright wires, and rings painted wider than they count. */
  bold?: boolean;
}

export interface DartPose {
  x: number;
  y: number;
  /** Lean of the flight end away from the board normal, in mm over the dart's length. */
  leanX: number;
  leanY: number;
  body: Vec;
  flight: Vec;
  roll: number;
}

export interface FrameOptions {
  gain?: number;
  noise?: number;
  seed?: number;
  /** A big flat thing in front of the board: a hand or an arm. */
  arm?: boolean;
}

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roughly Gaussian, standard deviation 1. Drawn once; frames start at different places. */
const NOISE = (() => {
  const rnd = random(7);
  return Float32Array.from({ length: 400_009 }, () => (rnd() + rnd() + rnd() - 1.5) * 2);
})();

const LIGHT: Vec = unit([-0.35, 0.8, 1]);
const DART_MM = 150;

export class Scene {
  readonly homography: Homography;
  private readonly cam: CameraSetup;
  private readonly axes: { right: Vec; down: Vec; forward: Vec };
  private readonly base: Uint8ClampedArray;

  constructor(cam: CameraSetup) {
    this.cam = cam;
    const forward = unit(sub([0, 0, 0], cam.position));
    const right = unit(cross(forward, [0, 1, 0]));
    const down = cross(forward, right);
    this.axes = { right, down, forward };
    const { focal: f, position: c, width, height } = cam;
    const row = (axis: Vec, centre: number): Vec => [
      f * axis[0] + centre * forward[0],
      f * axis[1] + centre * forward[1],
      -f * dot(axis, c) - centre * dot(forward, c),
    ];
    const u = row(right, width / 2);
    const v = row(down, height / 2);
    const w = -dot(forward, c);
    this.homography = [u[0] / w, u[1] / w, u[2] / w, v[0] / w, v[1] / w, v[2] / w, forward[0] / w, forward[1] / w, 1];
    this.base = this.drawBoard();
  }

  render(darts: readonly DartPose[], { gain = 1, noise = 3, seed = 1, arm = false }: FrameOptions = {}): Frame {
    const data = new Uint8ClampedArray(this.base);
    for (const dart of darts) this.drawDart(data, dart, true);
    for (const dart of darts) this.drawDart(data, dart, false);
    if (arm) this.capsule(data, [60, -400, 120], [20, 60, 90], 48, [190, 140, 115]);
    let at = Math.floor(random(seed)() * NOISE.length);
    for (let i = 0; i < data.length; i += 4) {
      const n = (NOISE[at] ?? 0) * noise;
      if (++at === NOISE.length) at = 0;
      for (let c = 0; c < 3; c++) data[i + c] = (data[i + c] ?? 0) * gain + n;
    }
    return { data, width: this.cam.width, height: this.cam.height };
  }

  private drawBoard(): Uint8ClampedArray {
    const { width, height } = this.cam;
    const inv = invert(this.homography);
    const out = new Uint8ClampedArray(width * height * 4);
    const sub = [0.25, 0.75];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const sum = [0, 0, 0];
        for (const dy of sub) {
          for (const dx of sub) {
            const p = project(inv, x + dx - 0.5, y + dy - 0.5);
            const c = (this.cam.grey ? greyColour : this.cam.bold ? boldColour : boardColour)(p.x, p.y);
            for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (c[k] ?? 0) / 4;
          }
        }
        const o = (y * width + x) * 4;
        out.set([sum[0] ?? 0, sum[1] ?? 0, sum[2] ?? 0, 255], o);
      }
    }
    return out;
  }

  private drawDart(data: Uint8ClampedArray, d: DartPose, shadow: boolean): void {
    const tip: Vec = [d.x, d.y, 0];
    const axis = unit([d.leanX, d.leanY, DART_MM]);
    const at = (mm: number): Vec => [tip[0] + axis[0] * mm, tip[1] + axis[1] * mm, axis[2] * mm];
    const place = (p: Vec): Vec =>
      shadow ? [p[0] - (LIGHT[0] / LIGHT[2]) * p[2], p[1] - (LIGHT[1] / LIGHT[2]) * p[2], 0] : p;
    const side = unit(cross(axis, [Math.cos(d.roll), Math.sin(d.roll), 0.01]));
    const other = cross(axis, side);
    // Overlapping parts of one dart cast one shadow, not a darker one.
    const cover = shadow ? new Map<number, number>() : null;
    for (const s of [side, other]) {
      const w = 19;
      const corner = (mm: number, k: number): Vec => {
        const p = at(mm);
        return place([p[0] + s[0] * k, p[1] + s[1] * k, p[2] + s[2] * k]);
      };
      this.polygon(data, [corner(112, -2), corner(122, -w), corner(150, -w), corner(150, w), corner(122, w), corner(112, 2)], d.flight, cover);
    }
    this.capsule(data, place(at(80)), place(at(115)), 2.5, [70, 70, 75], cover);
    this.capsule(data, place(at(this.cam.grey ? 15 : 30)), place(at(80)), 3.4, d.body, cover);
    // Steel point, or the black plastic one of a soft-tip dart.
    if (this.cam.grey) this.capsule(data, place(at(0)), place(at(15)), 1.3, [22, 22, 24], cover);
    else this.capsule(data, place(at(0)), place(at(30)), 1.15, [135, 135, 140], cover);
    for (const [o, a] of cover ?? []) for (let c = 0; c < 3; c++) data[o + c] = (data[o + c] ?? 0) * (1 - 0.4 * a);
  }

  private toImage(p: Vec): { x: number; y: number; scale: number } {
    const r = sub(p, this.cam.position);
    const z = dot(r, this.axes.forward);
    return {
      x: (this.cam.focal * dot(r, this.axes.right)) / z + this.cam.width / 2,
      y: (this.cam.focal * dot(r, this.axes.down)) / z + this.cam.height / 2,
      scale: this.cam.focal / z,
    };
  }

  private capsule(data: Uint8ClampedArray, a: Vec, b: Vec, radius: number, colour: Vec, cover: Map<number, number> | null = null): void {
    const parts = 6;
    for (let i = 0; i < parts; i++) {
      const p = this.toImage(lerp(a, b, i / parts));
      const q = this.toImage(lerp(a, b, (i + 1) / parts));
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const r = Math.min(radius * p.scale, 1e4);
      const nx = len > 0.01 ? (-(q.y - p.y) / len) * r : r;
      const ny = len > 0.01 ? ((q.x - p.x) / len) * r : 0;
      this.fill(data, [[p.x + nx, p.y + ny], [q.x + nx, q.y + ny], [q.x - nx, q.y - ny], [p.x - nx, p.y - ny]], colour, cover);
    }
  }

  private polygon(data: Uint8ClampedArray, points: Vec[], colour: Vec, cover: Map<number, number> | null): void {
    this.fill(data, points.map((p) => {
      const q = this.toImage(p);
      return [q.x, q.y] as const;
    }), colour, cover);
  }

  /** Anti-aliased polygon fill; with `cover`, only notes how much of each pixel is covered. */
  private fill(data: Uint8ClampedArray, pts: readonly (readonly [number, number])[], colour: Vec, cover: Map<number, number> | null): void {
    const { width, height } = this.cam;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let hits = 0;
        for (const dy of [-0.33, 0, 0.33]) for (const dx of [-0.33, 0, 0.33]) if (inside(pts, x + dx, y + dy)) hits++;
        if (hits === 0) continue;
        const a = hits / 9;
        const o = (y * width + x) * 4;
        if (cover) cover.set(o, Math.max(cover.get(o) ?? 0, a));
        else for (let c = 0; c < 3; c++) data[o + c] = (data[o + c] ?? 0) * (1 - a) + (colour[c] ?? 0) * a;
      }
    }
  }
}

function inside(pts: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let odd = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i] ?? [0, 0];
    const [xj, yj] = pts[j] ?? [0, 0];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}

/** Not the nominal colours calibration.ts expects: a real board never matches those either. */
function boardColour(x: number, y: number): Vec {
  const r = Math.hypot(x, y);
  if (r > RADII.board) return [120, 112, 105];
  const deg = ((Math.atan2(x, y) * 180) / Math.PI + 369) % 18;
  const wireMm = Math.min(deg, 18 - deg) * (Math.PI / 180) * r;
  const onRing = [RADII.innerBull, RADII.outerBull, RADII.trebleInner, RADII.trebleOuter, RADII.doubleInner, RADII.doubleOuter].some(
    (ring) => Math.abs(r - ring) < 0.6,
  );
  if (onRing || (r > RADII.outerBull && r < RADII.doubleOuter && wireMm < 0.6)) return [150, 150, 152];
  const hit = scoreAt(x, y);
  if (hit.ring === 'innerBull') return [170, 35, 45];
  if (hit.ring === 'outerBull') return [30, 105, 65];
  if (hit.ring === 'miss') return r > 180 && r < 200 && deg > 5 && deg < 13 ? [190, 190, 190] : [28, 28, 30];
  const even = SEGMENTS.indexOf(hit.segment as (typeof SEGMENTS)[number]) % 2 === 0;
  if (hit.multiplier === 1) return even ? [38, 36, 35] : [205, 185, 145];
  return even ? [170, 35, 45] : [30, 105, 65];
}

/** Measured on a video of a Masters Pro: a ring with its wires begins about 2.5 mm early and ends 1.5 mm late. */
function boldColour(x: number, y: number): Vec {
  const r = Math.hypot(x, y);
  const deg = ((Math.atan2(x, y) * 180) / Math.PI + 369) % 18;
  const wireMm = Math.min(deg, 18 - deg) * (Math.PI / 180) * r;
  if (r > RADII.outerBull && r < RADII.doubleOuter && wireMm < 1) return [205, 205, 210];
  for (const [inner, outer] of [[RADII.trebleInner, RADII.trebleOuter], [RADII.doubleInner, RADII.doubleOuter]] as const) {
    if (r < inner - 2.5 || r > outer + 1.5) continue;
    if (r < inner - 1.5 || r > outer + 0.5) return [205, 205, 210];
    const middle = (inner + outer) / 2 / r;
    return boardColour(x * middle, y * middle);
  }
  return boardColour(x, y);
}

/** Like a G-40C: light fields, dark ones in two shades, dark rings, thick black plastic. */
function greyColour(x: number, y: number): Vec {
  const r = Math.hypot(x, y);
  if (r > RADII.board) return [185, 170, 150];
  const deg = ((Math.atan2(x, y) * 180) / Math.PI + 369) % 18;
  if (r < 9.5) return [35, 33, 32];
  if (r < 18.5) return [120, 116, 112];
  const wireMm = Math.min(deg, 18 - deg) * (Math.PI / 180) * r;
  const field = (r > 24 && r < 94.1) || (r > 111.2 && r < 156.9);
  const band = (r > 98 && r < 106) || (r > 161.5 && r < 169);
  if (!(field || band) || wireMm < 2.1) return r > 180 && r < 200 && deg > 5 && deg < 13 ? [190, 190, 190] : [32, 30, 28];
  // Small holes for the tips.
  if (Math.hypot(((x % 4) + 4) % 4 - 2, ((y % 4) + 4) % 4 - 2) < 0.8) return [90, 82, 75];
  const i = SEGMENTS.indexOf(scoreAt(x, y).segment as (typeof SEGMENTS)[number]);
  if (band) return i % 4 === 0 ? [168, 152, 134] : [94, 88, 82];
  if (i % 2 === 1) return [168, 152, 134];
  return i % 4 === 0 ? [45, 42, 40] : [94, 88, 82];
}

/** A plausible dart at (x, y): flight end a bit high, random colours and roll. */
export function randomDart(x: number, y: number, rnd: () => number): DartPose {
  const bodies: Vec[] = [[60, 60, 65], [150, 150, 155], [175, 150, 90]];
  const flights: Vec[] = [[30, 60, 180], [220, 220, 220], [200, 40, 40], [25, 25, 28], [240, 200, 30]];
  return {
    x,
    y,
    leanX: (rnd() - 0.5) * 30,
    leanY: 5 + rnd() * 25,
    body: bodies[Math.floor(rnd() * bodies.length)] ?? [60, 60, 65],
    flight: flights[Math.floor(rnd() * flights.length)] ?? [30, 60, 180],
    roll: rnd() * Math.PI,
  };
}
