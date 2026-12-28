// Light or dark, as chosen in the settings. In localStorage like the language, because it must be
// known before the first render.

import { storageKey } from './name.ts';

export const THEMES = ['dark', 'light', 'auto'] as const;
/** `auto`: as the phone or browser has it. */
export type Theme = (typeof THEMES)[number];

const KEY = storageKey('theme');

export function isTheme(value: unknown): value is Theme {
  return THEMES.some((theme) => theme === value);
}

/** Dark until somebody chooses: camera pictures and phones at the board are easier on the eyes that way. */
export function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(KEY);
    return isTheme(stored) ? stored : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Good for this session only.
  }
}
