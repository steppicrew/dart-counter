// Messages between the host phone and the devices linked to it: cameras and displays. Pure.

import { isX01Config, replay, type GameConfig } from '../game/games.ts';
import { MINI_GAMES } from '../game/minigames.ts';
import type { InRule, OutRule, ThrownDart } from '../game/x01.ts';
import type { DetectorEvent } from '../vision/detector.ts';
import { parseControl, parseViewPart, type CameraControl, type ViewPart } from './control.ts';

/** What a camera reports: besides darts and takeouts, a throw that left no dart in the board. */
export type CameraEvent = DetectorEvent | { type: 'miss' };

/** What a linked device is for. */
export type Role = 'camera' | 'display';

/** How a camera is doing, as far as the players need to know. */
export const SEEN_STATES = ['ok', 'blind', 'lost'] as const;

export interface SharedCamera {
  name: string;
  state: (typeof SEEN_STATES)[number];
}

/** All a display needs to show the game: it replays the darts itself. */
export interface SharedGame {
  config: GameConfig;
  /** Only the last few have a position. */
  darts: ThrownDart[];
  /** The turn is over, but its darts are still in the board. */
  waiting: boolean;
  /** At least one camera is scoring. */
  watched: boolean;
  /** Numbers of the cameras that can't see the board; only for displays that don't know `cameras` yet. */
  blind: number[];
  /** All that belong to the game, also those that were lost. */
  cameras: SharedCamera[];
}

/** What somebody tapped on a display. */
export type Command =
  | { do: 'throw'; dart: ThrownDart }
  | { do: 'correct'; index: number; dart: ThrownDart }
  | { do: 'undo' | 'restMissed' | 'boardCleared' | 'rematch' | 'quit' }
  /** Only while no game is running. */
  | { do: 'start'; config: GameConfig };

export const PROTOCOL_VERSION = 1;

/** What a camera phone is doing, for the host's display. */
export const CAMERA_STATES = ['off', 'align', 'paused', 'moving', 'ready', 'blocked', 'noBoard'] as const;
export type CameraState = (typeof CAMERA_STATES)[number];

export type ProtocolMessage =
  /** Keeps the connection's state known on both sides. */
  | { v: 1; type: 'ping' }
  /** Camera or display → host: what it is called. The id stays the same when it is paired again. */
  | { v: 1; type: 'device'; id: string; name: string }
  /** Camera or display → host: it has a subscription or a pass, which counts for all. */
  | { v: 1; type: 'unlock' }
  /** Camera → host. */
  | { v: 1; type: 'state'; state: CameraState }
  | { v: 1; type: 'event'; event: CameraEvent }
  /** A line for the host's log. */
  | { v: 1; type: 'log'; what: string; data: string }
  /** Host → camera: the turn is over, the darts have to come out. */
  | { v: 1; type: 'turn'; waiting: boolean }
  /** Host → camera: the darts are out. A camera that didn't notice starts afresh. */
  | { v: 1; type: 'cleared' }
  /** Host → camera: a controller or second screen shows everything, so the camera's own screen may go dark. */
  | { v: 1; type: 'controlled'; on: boolean }
  /** Host → display, after every change. Null while no game is running. */
  | { v: 1; type: 'game'; game: SharedGame | null }
  /** Display → host. `n` is how many darts the display knew of, to spot a tap that came too late. */
  | { v: 1; type: 'command'; n: number; command: Command }
  /** Host → display: the cameras it can look after. 0 is the host's own. */
  | { v: 1; type: 'cameras'; cameras: CameraStatus[] }
  /** Display → host → camera. The camera itself ignores the number. */
  | { v: 1; type: 'control'; camera: number; control: CameraControl }
  /** Camera → host → display, only when asked for with `look`. */
  | ({ v: 1; type: 'view'; camera: number } & ViewPart);

export interface CameraStatus {
  n: number;
  name: string;
  state: CameraState | 'lost';
}

/** Longest `what` and `data` of a log line. */
const MAX_WHAT = 40;
const MAX_LOG_DATA = 1000;

const MAX_PLAYERS = 20;
const MAX_NAME = 60;
const MAX_DARTS = 5000;
const IN_RULES: readonly InRule[] = ['straight', 'double'];
const OUT_RULES: readonly OutRule[] = ['straight', 'double', 'master'];
const SIMPLE_COMMANDS = ['undo', 'restMissed', 'boardCleared', 'rematch', 'quit'] as const;
const MAX_CAMERAS = 100;
const MAX_CAMERA_N = 1e6;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isCount = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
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
    case 'unlock':
      return { v: 1, type: 'unlock' };
    case 'device': {
      const { id, name } = m;
      if (typeof id !== 'string' || typeof name !== 'string' || !name || id.length > MAX_NAME) return null;
      return { v: 1, type: 'device', id, name: name.slice(0, MAX_NAME) };
    }
    case 'state': {
      const state = CAMERA_STATES.find((s) => s === m['state']);
      return state ? { v: 1, type: 'state', state } : null;
    }
    case 'turn':
      return typeof m['waiting'] === 'boolean' ? { v: 1, type: 'turn', waiting: m['waiting'] } : null;
    case 'controlled':
      return typeof m['on'] === 'boolean' ? { v: 1, type: 'controlled', on: m['on'] } : null;
    case 'event': {
      const event = parseEvent(m['event']);
      return event && { v: 1, type: 'event', event };
    }
    case 'log': {
      const { what, data } = m;
      if (typeof what !== 'string' || typeof data !== 'string') return null;
      return what.length <= MAX_WHAT && data.length <= MAX_LOG_DATA ? { v: 1, type: 'log', what, data } : null;
    }
    case 'game': {
      if (m['game'] === null) return { v: 1, type: 'game', game: null };
      const game = parseGame(m['game']);
      return game && { v: 1, type: 'game', game };
    }
    case 'command': {
      const command = parseCommand(m['command']);
      const { n } = m;
      return command && isCount(n, MAX_DARTS) ? { v: 1, type: 'command', n, command } : null;
    }
    case 'cameras': {
      const { cameras } = m;
      if (!Array.isArray(cameras) || cameras.length > MAX_CAMERAS) return null;
      const parsed = cameras.map(parseCamera);
      return parsed.every((c) => c !== null) ? { v: 1, type: 'cameras', cameras: parsed } : null;
    }
    case 'control': {
      const control = parseControl(m['control']);
      const { camera } = m;
      return control && isCount(camera, MAX_CAMERA_N) ? { v: 1, type: 'control', camera, control } : null;
    }
    case 'view': {
      const part = parseViewPart(m);
      const { camera } = m;
      return part && isCount(camera, MAX_CAMERA_N) ? { v: 1, type: 'view', camera, ...part } : null;
    }
    default:
      return null;
  }
}

function parseCamera(c: unknown): CameraStatus | null {
  if (!isObject(c) || !isCount(c['n'], MAX_CAMERA_N)) return null;
  const state = c['state'] === 'lost' ? 'lost' : CAMERA_STATES.find((s) => s === c['state']);
  return state && typeof c['name'] === 'string' ? { n: c['n'], name: c['name'].slice(0, MAX_NAME), state } : null;
}

function parseGame(g: unknown): SharedGame | null {
  if (!isObject(g)) return null;
  const { darts, waiting, watched, blind } = g;
  const config = parseConfig(g['config']);
  if (!config) return null;
  if (!Array.isArray(darts) || darts.length > MAX_DARTS) return null;
  if (typeof waiting !== 'boolean' || typeof watched !== 'boolean') return null;
  if (!Array.isArray(blind) || blind.length > 100 || !blind.every((n) => isCount(n, 1e6))) return null;
  const cameras = parseCameras(g['cameras']);
  if (!cameras) return null;
  const parsed = darts.map(parseDart);
  if (!parsed.every((d) => d !== null)) return null;
  const game: SharedGame = {
    config,
    darts: parsed,
    waiting,
    watched,
    blind,
    cameras,
  };
  try {
    // Darts that don't make a game would crash the display.
    replay(game.config, game.darts);
  } catch {
    return null;
  }
  return game;
}

function parseConfig(c: unknown): GameConfig | null {
  if (!isObject(c)) return null;
  const { startScore, players } = c;
  if (!Array.isArray(players) || players.length > MAX_PLAYERS || !players.every((p) => typeof p === 'string')) return null;
  const names = players.map((p) => p.slice(0, MAX_NAME));
  if (c['game'] !== undefined && c['game'] !== 'x01') {
    const game = MINI_GAMES.find((name) => name === c['game']);
    return game ? { game, players: names } : null;
  }
  const inRule = IN_RULES.find((r) => r === c['inRule']);
  const outRule = OUT_RULES.find((r) => r === c['outRule']);
  return inRule && outRule && isCount(startScore, 100_000) ? { startScore, inRule, outRule, players: names } : null;
}

function parseCameras(list: unknown): SharedCamera[] | null {
  // A host from before they had names doesn't send them.
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > 100) return null;
  const cameras = list.map((c: unknown) => {
    const state = isObject(c) && SEEN_STATES.find((s) => s === c['state']);
    return state && typeof c['name'] === 'string' ? { name: c['name'].slice(0, MAX_NAME), state } : null;
  });
  return cameras.every((c) => c !== null) ? cameras : null;
}

function parseCommand(c: unknown): Command | null {
  if (!isObject(c)) return null;
  const simple = SIMPLE_COMMANDS.find((name) => name === c['do']);
  if (simple) return { do: simple };
  if (c['do'] === 'start') {
    const config = parseConfig(c['config']);
    return config && config.players.length > 0 && (!isX01Config(config) || config.startScore > 0) ? { do: 'start', config } : null;
  }
  const dart = parseDart(c['dart']);
  if (!dart) return null;
  if (c['do'] === 'throw') return { do: 'throw', dart };
  const { index } = c;
  return c['do'] === 'correct' && isCount(index, MAX_DARTS) ? { do: 'correct', index, dart } : null;
}

function parseDart(d: unknown): ThrownDart | null {
  if (!isObject(d)) return null;
  const { segment, multiplier, xMm, yMm } = d;
  if (!isCount(segment, 25)) return null;
  const fits =
    segment === 0 ? multiplier === 0 : segment === 25 ? multiplier === 1 || multiplier === 2 : segment <= 20 && (multiplier === 1 || multiplier === 2 || multiplier === 3);
  if (!fits) return null;
  const dart = { segment, multiplier, ...(d['unsure'] === true && { unsure: true }) } as ThrownDart;
  return isNumber(xMm, 1000) && isNumber(yMm, 1000) ? { ...dart, xMm, yMm } : dart;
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
