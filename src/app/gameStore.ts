import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { suggestCheckout } from '../game/checkout.ts';
import { correctDart, DARTS_PER_TURN, replay, type Dart, type InRule, type OutRule, type X01Config, type X01State } from '../game/x01.ts';
import { note } from '../storage/diary.ts';
import { idbStorage } from '../storage/kv.ts';

/** A dart as entered: the score plus, when tapped on the board, where it landed. */
export interface ThrownDart extends Dart {
  xMm?: number;
  yMm?: number;
  /** Seen by a camera so close to a wire that the score may be wrong. */
  unsure?: boolean;
}

export interface SetupDraft {
  /** As typed; an empty name is shown as "Player n". */
  players: string[];
  startScore: number;
  inRule: InRule;
  outRule: OutRule;
}

interface Persisted {
  config: X01Config | null;
  darts: ThrownDart[];
  setup: SetupDraft;
}

interface GameStore extends Persisted {
  /** Derived from config + darts by replay(); never persisted. */
  game: X01State | null;
  /** Derived: a finishing route for the player at the oche, if there is one. */
  checkout: Dart[] | null;
  /** False until the saved game has been read from IndexedDB. */
  hydrated: boolean;
  setSetup: (patch: Partial<SetupDraft>) => void;
  start: (config: X01Config) => void;
  throwDart: (dart: ThrownDart) => void;
  correct: (index: number, dart: ThrownDart) => void;
  undo: () => void;
  rematch: () => void;
  quit: () => void;
}

export const DEFAULT_SETUP: SetupDraft = {
  players: ['', ''],
  startScore: 501,
  inRule: 'straight',
  outRule: 'double',
};

function derive(config: X01Config | null, darts: ThrownDart[]): { game: X01State | null; checkout: Dart[] | null } {
  if (!config) return { game: null, checkout: null };
  const game = replay(config, darts);
  const player = game.players[game.current];
  const checkout =
    game.winner === null && player?.opened
      ? suggestCheckout(player.remaining, DARTS_PER_TURN - game.dartsInTurn, config.outRule)
      : null;
  return { game, checkout };
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => {
      /** Every change to the dart list goes through here, so `game` never goes stale. */
      const setDarts = (darts: ThrownDart[]) => {
        set({ darts, ...derive(get().config, darts) });
      };

      return {
        config: null,
        darts: [],
        setup: DEFAULT_SETUP,
        game: null,
        checkout: null,
        hydrated: false,

        setSetup: (patch) => {
          set({ setup: { ...get().setup, ...patch } });
        },
        start: (config) => {
          // Without the names: the log is meant to be passed on.
          note('host', 'game', { ...config, players: config.players.length });
          set({ config, darts: [], ...derive(config, []) });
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
          set({ config: null, darts: [], game: null, checkout: null });
        },
      };
    },
    {
      name: 'doublecheck.game',
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: ({ config, darts, setup }): Persisted => ({ config, darts, setup }),
      onRehydrateStorage: () => () => {
        const { config, darts } = useGameStore.getState();
        try {
          useGameStore.setState({ ...derive(config, darts), hydrated: true });
        } catch {
          // A saved game this version can't replay: drop it rather than crash on start.
          useGameStore.setState({ config: null, darts: [], game: null, checkout: null, hydrated: true });
        }
      },
    },
  ),
);
