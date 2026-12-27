import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { suggestCheckout } from '../game/checkout.ts';
import { correctDart, isX01, replay, type GameConfig, type GameState } from '../game/games.ts';
import type { MiniGame } from '../game/minigames.ts';
import { DARTS_PER_TURN, type Dart, type InRule, type OutRule, type ThrownDart } from '../game/x01.ts';
import { note } from '../storage/diary.ts';
import { idbStorage } from '../storage/kv.ts';
import { useHistoryStore } from './historyStore.ts';
import { storageKey } from '../storage/name.ts';

export interface SetupDraft {
  game: 'x01' | MiniGame;
  /** As typed; an empty name is shown as "Player n". */
  players: string[];
  startScore: number;
  inRule: InRule;
  outRule: OutRule;
  /** How this device was used last, see WizardScreen. Missing before the first time. */
  mode?: PlayMode;
}

/**
 * The roles that keep a game. `simple`: no cameras, darts are entered by hand. `controller`: collects
 * what the cameras send and looks after them, but doesn't film. `master`: a camera that does the
 * collecting itself, because there is no controller. A plain camera only sends, see JoinScreen.
 */
export type PlayMode = 'simple' | 'controller' | 'master';

interface Persisted {
  config: GameConfig | null;
  darts: ThrownDart[];
  setup: SetupDraft;
  /** When the running game began. Identifies it among the past games. */
  startedAt: number;
}

interface GameStore extends Persisted {
  /** Derived from config + darts by replay(); never persisted. */
  game: GameState | null;
  /** Derived: a finishing route for the player at the oche, if there is one. */
  checkout: Dart[] | null;
  /** False until the saved game has been read from IndexedDB. */
  hydrated: boolean;
  setSetup: (patch: Partial<SetupDraft>) => void;
  start: (config: GameConfig) => void;
  throwDart: (dart: ThrownDart) => void;
  correct: (index: number, dart: ThrownDart) => void;
  undo: () => void;
  rematch: () => void;
  quit: () => void;
}

export const DEFAULT_SETUP: SetupDraft = {
  game: 'x01',
  players: ['', ''],
  startScore: 501,
  inRule: 'straight',
  outRule: 'double',
};

/** Everything on the screen that follows from the darts thrown. */
export function derive(config: GameConfig | null, darts: readonly ThrownDart[]): { game: GameState | null; checkout: Dart[] | null } {
  if (!config) return { game: null, checkout: null };
  const game = replay(config, darts);
  if (!isX01(game)) return { game, checkout: null };
  const player = game.players[game.current];
  const checkout =
    game.winner === null && player?.opened
      ? suggestCheckout(player.remaining, DARTS_PER_TURN - game.dartsInTurn, game.config.outRule)
      : null;
  return { game, checkout };
}

const isOver = (game: GameState | null) => game !== null && game.winner !== null;

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => {
      /** Keeps the current game among the past ones. */
      const archive = () => {
        const { config, darts, game, startedAt } = get();
        // Not a game that was only started by mistake.
        if (!config || (!isOver(game) && darts.length < DARTS_PER_TURN)) return;
        useHistoryStore.getState().saveGame({
          startedAt,
          endedAt: Date.now(),
          config,
          darts: darts.map(({ segment, multiplier }) => ({ segment, multiplier })),
        });
      };

      /** Every change to the dart list goes through here, so `game` never goes stale. */
      const setDarts = (darts: ThrownDart[]) => {
        const wasOver = isOver(get().game);
        set({ darts, ...derive(get().config, darts) });
        // Saved at once: many just close the app after the last dart.
        if (isOver(get().game)) archive();
        else if (wasOver) useHistoryStore.getState().dropGame(get().startedAt);
      };

      /** A game that is given up is kept too. One that was won has been saved already. */
      const leave = () => {
        if (!isOver(get().game)) archive();
      };

      return {
        config: null,
        darts: [],
        setup: DEFAULT_SETUP,
        startedAt: 0,
        game: null,
        checkout: null,
        hydrated: false,

        setSetup: (patch) => {
          set({ setup: { ...get().setup, ...patch } });
        },
        start: (config) => {
          // Without the names: the log is meant to be passed on.
          note('host', 'game', { ...config, players: config.players.length });
          leave();
          set({ config, darts: [], startedAt: Date.now(), ...derive(config, []) });
        },
        throwDart: (dart) => {
          const { game, darts } = get();
          if (!game || game.winner !== null) return;
          note('host', 'entered', { n: darts.length + 1, ...dart });
          setDarts([...darts, dart]);
        },
        correct: (index, dart) => {
          const { config, darts } = get();
          if (!config) return;
          note('host', 'corrected', { n: index + 1, from: darts[index], to: dart });
          setDarts(correctDart(config, darts, index, dart));
        },
        undo: () => {
          note('host', 'undone', { n: get().darts.length });
          setDarts(get().darts.slice(0, -1));
        },
        rematch: () => {
          const { config } = get();
          if (config) get().start(config);
        },
        quit: () => {
          leave();
          set({ config: null, darts: [], game: null, checkout: null });
        },
      };
    },
    {
      name: storageKey('game'),
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: ({ config, darts, setup, startedAt }): Persisted => ({ config, darts, setup, startedAt }),
      merge: (saved, current) => {
        const persisted = (saved ?? {}) as Partial<Persisted>;
        // A setup saved by an older version lacks what was added since.
        return { ...current, ...persisted, setup: { ...DEFAULT_SETUP, ...persisted.setup } };
      },
      onRehydrateStorage: () => () => {
        const { config, darts, startedAt } = useGameStore.getState();
        try {
          // A game from before past games were kept has no beginning.
          useGameStore.setState({ ...derive(config, darts), startedAt: startedAt || Date.now(), hydrated: true });
        } catch {
          // A saved game this version can't replay: drop it rather than crash on start.
          useGameStore.setState({ config: null, darts: [], game: null, checkout: null, hydrated: true });
        }
      },
    },
  ),
);
