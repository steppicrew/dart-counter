// Past games and saved players, on this phone only.

import { get, update } from 'idb-keyval';
import type { PastGame } from '../game/history.ts';
import { storageKey } from './name.ts';

const KEYS = { games: storageKey('history'), players: storageKey('players') } as const;

export interface History {
  games: PastGame[];
  players: string[];
}

export async function loadHistory(): Promise<History> {
  const [games, players] = await Promise.all([get<PastGame[]>(KEYS.games), get<string[]>(KEYS.players)]);
  return { games: games ?? [], players: players ?? [] };
}

/**
 * Changes one of the lists and gives back the new one. It starts from what is stored, not
 * from what is on the screen, so a list that could not be read is never overwritten.
 */
export async function changeHistory<K extends keyof History>(which: K, change: (old: History[K]) => History[K]): Promise<History[K]> {
  let changed = [] as unknown as History[K];
  await update<History[K]>(KEYS[which], (old) => (changed = change(old ?? [])));
  return changed;
}

/** Asks the browser not to clear this app's data when space runs short. */
export function keepStorage(): void {
  // Older Safari has no storage manager, nor does a page without HTTPS.
  const storage = navigator.storage as StorageManager | undefined;
  void storage?.persist().catch(() => undefined);
}
