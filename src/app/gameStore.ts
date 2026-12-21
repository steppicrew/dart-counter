import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { correctDart, replay, type Dart, type InRule, type OutRule, type X01Config, type X01State } from '../game/x01.ts';
import { idbStorage } from '../storage/kv.ts';

/** A dart as entered: the score plus, when tapped on the board, where it landed. */
export interface ThrownDart extends Dart {
  xMm?: number;
  yMm?: number;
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

function derive(config: X01Config | null, darts: ThrownDart[]): X01State | null {
  return config ? replay(config, darts) : null;
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => {
      /** Every change to the dart list goes through here, so `game` never goes stale. */
      const setDarts = (darts: ThrownDart[]) => {
        set({ darts, game: derive(get().config, darts) });
      };

      return {
        config: null,
        darts: [],
        setup: DEFAULT_SETUP,
        game: null,
        hydrated: false,

        setSetup: (patch) => {
          set({ setup: { ...get().setup, ...patch } });
        },
        start: (config) => {
          set({ config, darts: [], game: derive(config, []) });
        },
        throwDart: (dart) => {
          const { game, darts } = get();
          if (!game || game.winner !== null) return;
          setDarts([...darts, dart]);
        },
        correct: (index, dart) => {
          const { config, darts } = get();
          if (!config) return;
          setDarts(correctDart(config, darts, index, dart));
        },
        undo: () => {
          setDarts(get().darts.slice(0, -1));
        },
        rematch: () => {
          const { config } = get();
          if (config) get().start(config);
        },
        quit: () => {
          set({ config: null, darts: [], game: null });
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
          useGameStore.setState({ game: derive(config, darts), hydrated: true });
        } catch {
          // A saved game this version can't replay: drop it rather than crash on start.
          useGameStore.setState({ config: null, darts: [], game: null, hydrated: true });
        }
      },
    },
  ),
);
