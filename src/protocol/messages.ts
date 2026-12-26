// Messages between the host phone and the camera phones. Pure.

import type { DetectorEvent } from '../vision/detector.ts';

/** What a camera reports: besides darts and takeouts, a throw that left no dart in the board. */
export type CameraEvent = DetectorEvent | { type: 'miss' };

export const PROTOCOL_VERSION = 1;

/** What a camera phone is doing, for the host's display. */
export const CAMERA_STATES = ['off', 'align', 'paused', 'moving', 'ready', 'blocked', 'noBoard'] as const;
export type CameraState = (typeof CAMERA_STATES)[number];

export type ProtocolMessage =
  /** Keeps the connection's state known on both sides. */
  | { v: 1; type: 'ping' }
  /** Camera → host. */
  | { v: 1; type: 'state'; state: CameraState }
  | { v: 1; type: 'event'; event: CameraEvent }
  /** A line for the host's log. */
  | { v: 1; type: 'log'; what: string; data: string }
  /** Host → camera: the turn is over, the darts have to come out. */
  | { v: 1; type: 'turn'; waiting: boolean }
  /** Host → camera: the darts are out. A camera that didn't notice starts afresh. */
  | { v: 1; type: 'cleared' };

/** Longest `what` and `data` of a log line. */
const MAX_WHAT = 40;
const MAX_LOG_DATA = 1000;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNumber = (v: unknown, max: number): v is number => typeof v === 'number' && Math.abs(v) <= max;

/** Checks a message from another phone; null if it isn't one we know. */
export function parseMessage(text: string): ProtocolMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(m) || m['v'] !== PROTOCOL_VERSION) return null;
  switch (m['type']) {
    case 'ping':
      return { v: 1, type: 'ping' };
    case 'cleared':
      return { v: 1, type: 'cleared' };
    case 'state': {
      const state = CAMERA_STATES.find((s) => s === m['state']);
      return state ? { v: 1, type: 'state', state } : null;
    }
    case 'turn':
      return typeof m['waiting'] === 'boolean' ? { v: 1, type: 'turn', waiting: m['waiting'] } : null;
    case 'event': {
      const event = parseEvent(m['event']);
      return event && { v: 1, type: 'event', event };
    }
    case 'log': {
      const { what, data } = m;
      if (typeof what !== 'string' || typeof data !== 'string') return null;
      return what.length <= MAX_WHAT && data.length <= MAX_LOG_DATA ? { v: 1, type: 'log', what, data } : null;
    }
    default:
      return null;
  }
}

function parseEvent(e: unknown): CameraEvent | null {
  if (!isObject(e)) return null;
  if (e['type'] === 'takeout') return { type: 'takeout' };
  if (e['type'] === 'miss') return { type: 'miss' };
  const { xMm, yMm, axisX, axisY, confidence } = e;
  if (e['type'] !== 'dart' || !isNumber(xMm, 1000) || !isNumber(yMm, 1000)) return null;
  if (!isNumber(axisX, 1.01) || !isNumber(axisY, 1.01) || !isNumber(confidence, 1) || confidence < 0) return null;
  // Fusion divides by the axis, so it has to be a direction.
  if (Math.abs(Math.hypot(axisX, axisY) - 1) > 0.01) return null;
  return { type: 'dart', xMm, yMm, axisX, axisY, confidence };
}
