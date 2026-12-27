import { create } from 'zustand';
import { putGame, putNames, type PastGame } from '../game/history.ts';
import { changeHistory, keepStorage, loadHistory, type History } from '../storage/history.ts';

interface HistoryStore extends History {
  /** The list of past games is on the screen. */
  open: boolean;
  setOpen: (open: boolean) => void;
  load: () => Promise<void>;
  saveGame: (game: PastGame) => void;
  /** Takes back a game that turned out not to be over. */
  dropGame: (startedAt: number) => void;
  savePlayers: (names: readonly string[]) => void;
  forgetPlayer: (name: string) => void;
}

export const useHistoryStore = create<HistoryStore>()((set, get) => {
  const changeGames = (change: (old: PastGame[]) => PastGame[]) => {
    changeHistory('games', change)
      // Without storage the lists last until the app is closed.
      .catch(() => change(get().games))
      .then((games) => { set({ games }); }, () => undefined);
  };
  const changePlayers = (change: (old: string[]) => string[]) => {
    changeHistory('players', change)
      .catch(() => change(get().players))
      .then((players) => { set({ players }); }, () => undefined);
  };

  return {
    games: [],
    players: [],
    open: false,
    setOpen: (open) => { set({ open }); },
    load: async () => {
      try {
        set(await loadHistory());
      } catch {
        // Nothing to show; what is stored stays as it is.
      }
    },
    saveGame: (game) => { changeGames((old) => putGame(old, game)); },
    dropGame: (startedAt) => { changeGames((old) => old.filter((g) => g.startedAt !== startedAt)); },
    savePlayers: (names) => {
      keepStorage();
      changePlayers((old) => putNames(old, names));
    },
    forgetPlayer: (name) => { changePlayers((old) => old.filter((n) => n !== name)); },
  };
});
