import { useTranslation } from 'react-i18next';
import { useGameStore } from './gameStore.ts';
import { SavedPlayers } from './SavedPlayers.tsx';
import { usePlayerName } from './usePlayerName.ts';
import './SetupScreen.scss';

const MAX_PLAYERS = 8;

/** Who plays the next game, and the people who played before. */
export function PlayersScreen() {
  const { t } = useTranslation();
  const players = useGameStore((s) => s.setup.players);
  const setSetup = useGameStore((s) => s.setSetup);
  const nameOf = usePlayerName();
  const setPlayers = (next: string[]) => { setSetup({ players: next }); };

  return (
    <main className="setup">
      <h1>{t('setup.players')}</h1>
      <fieldset>
        <legend>{t('setup.nextGame')}</legend>
        {players.map((name, i) => (
          <div className="setup-player" key={i}>
            <input
              value={name}
              placeholder={t('setup.playerN', { n: i + 1 })}
              aria-label={t('setup.playerN', { n: i + 1 })}
              enterKeyHint="next"
              autoComplete="off"
              onChange={(e) => { setPlayers(players.map((p, j) => (j === i ? e.target.value : p))); }}
            />
            {players.length > 1 && (
              <button
                type="button"
                className="icon-button"
                aria-label={t('setup.removePlayer', { name: nameOf(name, i) })}
                onClick={() => { setPlayers(players.filter((_, j) => j !== i)); }}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {players.length < MAX_PLAYERS && (
          <button type="button" className="secondary" onClick={() => { setPlayers([...players, '']); }}>
            {t('setup.addPlayer')}
          </button>
        )}
      </fieldset>
      <SavedPlayers players={players} max={MAX_PLAYERS} onChange={setPlayers} />
    </main>
  );
}
