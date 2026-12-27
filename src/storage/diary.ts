// A running log of what the cameras saw and what was made of it, to find out afterwards
// why a dart was counted wrongly. Text only, no pictures and no player names, and it stays
// on the phone until the user shares it.

import { get, set } from 'idb-keyval';
import { storageKey } from './name.ts';

const KEY = storageKey('diary');
/** A long evening. Older lines are dropped. */
const MAX_LINES = 3000;
const SAVE_AFTER_MS = 5000;

let lines: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** For example "2026-12-25 19:24:30.120 camera-1 report {…}", in local time. */
export function formatLine(at: Date, from: string, what: string, data: string): string {
  const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}.${pad(at.getMilliseconds(), 3)}`;
  // One entry is one line, whatever another phone sends.
  return `${day} ${time} ${from} ${what} ${data}`.replaceAll(/[\r\n]+/g, ' ').trimEnd();
}

/** Numbers with more digits than anybody needs would be most of the text. */
export const compact = (data: unknown): string =>
  JSON.stringify(data, (_, v: unknown) => (typeof v === 'number' ? Number(v.toPrecision(6)) : v));

/** Adds a line. `from` is who says so: "host", "own" for this phone's camera, or a camera's id. */
export function note(from: string, what: string, data?: object | string): void {
  lines.push(formatLine(new Date(), from, what, data === undefined ? '' : typeof data === 'string' ? data : compact(data)));
  if (lines.length > MAX_LINES) lines = lines.slice(-MAX_LINES);
  timer ??= setTimeout(save, SAVE_AFTER_MS);
}

export function diaryText(): string {
  return `${lines.join('\n')}\n`;
}

function save(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  // Without storage the log only lasts until the app is closed.
  set(KEY, lines).catch(() => undefined);
}

/** Continues the log of the last visit. Call once at the start. */
export async function openDiary(): Promise<void> {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer) save();
  });
  try {
    lines = [...((await get<string[]>(KEY)) ?? []), ...lines].slice(-MAX_LINES);
  } catch {
    // Start a new one.
  }
}
