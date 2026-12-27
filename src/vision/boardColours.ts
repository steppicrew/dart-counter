// What the colours of a bristle board tell: where its rings really are, and whether a change
// uncovered the board or covered it. Pure. Works on the top view of the detector.

import type { BoardRadii } from '../board/electronic.ts';
import { polarToBoard, RADII, SEGMENT_ANGLE_DEG, segmentAt, SEGMENTS } from '../board/geometry.ts';

/** A square RGB picture of the board from the front. */
export interface TopView {
  rgb: Uint8Array;
  /** Side in pixels, and millimetres per pixel. */
  size: number;
  mm: number;
}

const STEP_MM = 0.4;
/** A measurement further from the standard than this is a mistake. */
const MAX_OFF_MM = 4;
/** The segments must agree this well, half of them at least. */
const MAX_SPREAD_MM = 1;
const MIN_SEGMENTS = 5;

function sample({ rgb, size, mm }: TopView, x: number, y: number, c: number): number {
  const col = Math.round(x / mm + (size - 1) / 2);
  const row = Math.round((size - 1) / 2 - y / mm);
  return col < 0 || row < 0 || col >= size || row >= size ? 0 : (rgb[(row * size + col) * 3 + c] ?? 0);
}

/** Where a value first passes `level`, going from `from` to `to`. */
function crossing(value: (r: number) => number, from: number, to: number, level: number): number | null {
  const step = to > from ? STEP_MM : -STEP_MM;
  let before = value(from);
  for (let r = from + step; Math.abs(r - from) <= Math.abs(to - from); r += step) {
    const now = value(r);
    if ((before < level) !== (now < level)) return r - step * ((now - level) / (now - before));
    before = now;
  }
  return null;
}

/**
 * Measures the borders of this board. A border is the middle of its wire: thick wires and
 * generous paint make a double or a bull up to 3 mm larger than the standard says. Only the
 * dark segments are used, because a wire can't be told from a light field.
 * What can't be measured now, a dart in the way for example, stays as it was `before`.
 */
export function measureRadii(view: TopView, before: BoardRadii = RADII): BoardRadii {
  const found: Record<keyof BoardRadii, number[]> = { innerBull: [], outerBull: [], trebleInner: [], trebleOuter: [], doubleInner: [], doubleOuter: [] };
  for (let i = 0; i < SEGMENTS.length; i += 2) {
    const profile = (value: (r: number, g: number, b: number) => number) => (r: number) => {
      let total = 0;
      let n = 0;
      for (let deg = -5; deg <= 5; deg++) {
        const p = polarToBoard(r, i * SEGMENT_ANGLE_DEG + deg);
        total += value(sample(view, p.x, p.y, 0), sample(view, p.x, p.y, 1), sample(view, p.x, p.y, 2));
        n++;
      }
      return total / n;
    };
    const red = profile((r, g) => r - g);
    const green = profile((r, g) => g - r);
    const light = profile((r, g, b) => (r + g + b) / 3);
    /** The border between a coloured ring at `inside` and the black at `outside`: halfway between the end of one and the end of the other. */
    const border = (name: keyof BoardRadii, colour: (r: number) => number, inside: number, outside: number) => {
      const full = colour(inside);
      const [black, ring] = [light(outside), light(inside)];
      if (full < 25 || ring - black < 15) return;
      const paint = crossing(colour, inside, outside, full / 2);
      const wire = crossing(light, outside, inside, black + (ring - black) / 2);
      if (paint !== null && wire !== null) found[name].push((paint + wire) / 2);
    };
    border('trebleInner', red, 103, 92);
    border('trebleOuter', red, 103, 114);
    border('doubleInner', red, 166, 155);
    border('doubleOuter', red, 166, 176);
    border('outerBull', green, 11.5, 26);
    const middle = crossing(red, 2, 11, 0);
    if (middle !== null) found.innerBull.push(middle);
  }
  const radii = { ...before };
  for (const name of Object.keys(found) as (keyof BoardRadii)[]) {
    const values = found[name].toSorted((a, b) => a - b);
    const usual = values[values.length >> 1] ?? 0;
    const agree = values.filter((v) => Math.abs(v - usual) <= MAX_SPREAD_MM).length;
    if (agree >= MIN_SEGMENTS && Math.abs(usual - RADII[name]) <= MAX_OFF_MM) radii[name] = usual;
  }
  return radii;
}

/** Fields with one colour each: dark and light single fields, dark and light ring fields. */
const FIELDS = 4;
const MARGIN_MM = 3;

/** Which field colour belongs at (x, y), or null close to a wire and outside the double ring. */
function fieldAt(x: number, y: number): number | null {
  const r = Math.hypot(x, y);
  if (r < RADII.outerBull + MARGIN_MM + 3 || r > RADII.doubleOuter - 2) return null;
  const deg = ((Math.atan2(x, y) * 180) / Math.PI + 369) % SEGMENT_ANGLE_DEG;
  if (Math.min(deg, SEGMENT_ANGLE_DEG - deg) * (Math.PI / 180) * r < MARGIN_MM) return null;
  const light = SEGMENTS.indexOf(segmentAt(x, y)) % 2;
  if ((r > RADII.trebleInner + 2 && r < RADII.trebleOuter - 2) || r > RADII.doubleInner + 2) return 2 + light;
  const single = r < RADII.trebleInner - MARGIN_MM || (r > RADII.trebleOuter + MARGIN_MM && r < RADII.doubleInner - MARGIN_MM);
  return single ? light : null;
}

/** How much nearer to its field's colour a pixel must be to count. */
const CLEARER = 20;
const MIN_CLEAR_MM2 = 40;

/**
 * True if the board shows in `now` where something covered it `before`: what changed is a dart
 * that was pulled out, not a new one. Happens when the view taken for the empty board wasn't.
 */
export function isUncovered(before: TopView, now: TopView, pixels: readonly number[]): boolean {
  const { size, mm } = now;
  const at = (i: number) => fieldAt(((i % size) - (size - 1) / 2) * mm, ((size - 1) / 2 - Math.floor(i / size)) * mm);
  const colours = Array.from({ length: FIELDS }, () => [[], [], []] as number[][]);
  for (let i = 0; i < size * size; i += 7) {
    const field = at(i);
    if (field !== null) for (let c = 0; c < 3; c++) colours[field]?.[c]?.push(now.rgb[i * 3 + c] ?? 0);
  }
  const usual = colours.map((channels) => channels.map((values) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0));
  const off = ({ rgb }: TopView, i: number, field: number) => Math.max(...[0, 1, 2].map((c) => Math.abs((rgb[i * 3 + c] ?? 0) - (usual[field]?.[c] ?? 0))));
  let uncovered = 0;
  let covered = 0;
  for (const i of pixels) {
    const field = at(i);
    if (field === null) continue;
    const [was, is] = [off(before, i, field), off(now, i, field)];
    if (was > is + CLEARER) uncovered++;
    else if (is > was + CLEARER) covered++;
  }
  return uncovered * mm * mm >= MIN_CLEAR_MM2 && uncovered > covered * 3;
}
