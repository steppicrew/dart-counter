// Looking after a camera from another device: what it sees, and what it should do. Pure.

import type { BoardKind } from '../board/electronic.ts';
import type { Point } from '../vision/homography.ts';

/** How many points mark the board, see HANDLE_POINTS. */
const HANDLES = 5;
/** Base64 characters. A camera sends some 60,000. */
const MAX_IMAGE = 600_000;
/** Small enough for one message in every browser. */
const PART_SIZE = 12_000;
const MAX_PARTS = Math.ceil((MAX_IMAGE + 5000) / PART_SIZE);

export interface CameraZoom {
  min: number;
  max: number;
  step: number;
  value: number;
}

/** One picture of a camera, and where it believes the board to be. */
export interface CameraView {
  /** Of the camera's picture; `image` may be smaller. The handles are in these pixels. */
  width: number;
  height: number;
  handles: Point[];
  kind: BoardKind;
  zoom: CameraZoom | null;
  /** JPEG as base64. */
  image: string;
}

export type CameraControl =
  /** Send one picture. */
  | { do: 'look' }
  | { do: 'on' }
  | { do: 'off' }
  /** Look for the board afresh, and go on by itself once it is found. */
  | { do: 'find'; kind?: BoardKind }
  /** The board is here. */
  | { do: 'place'; handles: Point[]; kind: BoardKind }
  | { do: 'zoom'; value: number }
  /** There are no darts in the board. */
  | { do: 'empty' };

/** Part of a CameraView: a whole one is too long for one message. */
export interface ViewPart {
  /** The same for all parts of one view. */
  id: number;
  part: number;
  parts: number;
  data: string;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const inRange = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const kindOf = (v: unknown): BoardKind | null => (v === 'steel' || v === 'electronic' ? v : null);

function parseHandles(v: unknown): Point[] | null {
  if (!Array.isArray(v) || v.length !== HANDLES) return null;
  const points = v.map((p: unknown) => (isObject(p) && inRange(p['x'], -1e5, 1e5) && inRange(p['y'], -1e5, 1e5) ? { x: p['x'], y: p['y'] } : null));
  return points.every((p) => p !== null) ? points : null;
}

export function parseControl(c: unknown): CameraControl | null {
  if (!isObject(c)) return null;
  const kind = kindOf(c['kind']);
  switch (c['do']) {
    case 'look':
    case 'on':
    case 'off':
    case 'empty':
      return { do: c['do'] };
    case 'find':
      return { do: 'find', ...(kind && { kind }) };
    case 'place': {
      const handles = parseHandles(c['handles']);
      return handles && kind ? { do: 'place', handles, kind } : null;
    }
    case 'zoom':
      return inRange(c['value'], 0.01, 1000) ? { do: 'zoom', value: c['value'] } : null;
    default:
      return null;
  }
}

export function parseViewPart(m: Record<string, unknown>): ViewPart | null {
  const { id, part, parts, data } = m;
  if (!Number.isInteger(id) || !Number.isInteger(part) || !Number.isInteger(parts)) return null;
  if (!inRange(id, 0, Number.MAX_SAFE_INTEGER) || !inRange(parts, 1, MAX_PARTS) || !inRange(part, 0, parts - 1)) return null;
  return typeof data === 'string' && data.length <= PART_SIZE ? { id, part, parts, data } : null;
}

export function splitView(view: CameraView, id: number): ViewPart[] {
  const text = JSON.stringify(view);
  const parts = Math.ceil(text.length / PART_SIZE);
  return Array.from({ length: parts }, (_, part) => ({ id, part, parts, data: text.slice(part * PART_SIZE, (part + 1) * PART_SIZE) }));
}

/** Puts the parts from one camera together again. A newer view replaces an unfinished one. */
export class ViewJoiner {
  private id = -1;
  private data: string[] = [];

  add({ id, part, parts, data }: ViewPart): CameraView | null {
    if (id !== this.id) this.data = [];
    this.id = id;
    // The channel keeps the order, so anything else is a view that began before we listened.
    if (part !== this.data.length) return null;
    this.data.push(data);
    if (this.data.length < parts) return null;
    const text = this.data.join('');
    this.data = [];
    return parseView(text);
  }
}

function parseView(text: string): CameraView | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  const { width, height, image, zoom } = v;
  const handles = parseHandles(v['handles']);
  const kind = kindOf(v['kind']);
  if (!handles || !kind || !inRange(width, 1, 20_000) || !inRange(height, 1, 20_000)) return null;
  // It ends up in a data: address.
  if (typeof image !== 'string' || image.length > MAX_IMAGE || !/^[A-Za-z0-9+/]+=*$/.test(image)) return null;
  return { width, height, handles, kind, zoom: parseZoom(zoom), image };
}

function parseZoom(z: unknown): CameraZoom | null {
  if (!isObject(z)) return null;
  const { min, max, step, value } = z;
  if (!inRange(min, 0.01, 1000) || !inRange(max, min, 1000) || !inRange(step, 0.0001, 1000) || !inRange(value, min, max)) return null;
  return { min, max, step, value };
}
