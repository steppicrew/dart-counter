import { useGameStore, type SetupDraft } from './gameStore.ts';
import { useHistoryStore } from './historyStore.ts';

/** Starts a game with the players and rules that are set up. `nameOf` names those who typed nothing. */
export function startGame(game: SetupDraft['game'], nameOf: (name: string, i: number) => string): void {
  const { setup, setSetup, start } = useGameStore.getState();
  const { startScore, inRule, outRule } = setup;
  const players = setup.players.map(nameOf);
  useHistoryStore.getState().savePlayers(setup.players);
  setSetup({ game });
  start(game === 'x01' ? { startScore, inRule, outRule, players } : { game, players });
}
