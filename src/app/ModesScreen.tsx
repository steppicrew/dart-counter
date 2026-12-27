import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MINI_GAMES, type MiniGame } from '../game/minigames.ts';
import { useGameStore } from './gameStore.ts';
import { NextPlayers } from './NextPlayers.tsx';
import { startGame } from './startGame.ts';
import { usePlayerName } from './usePlayerName.ts';
import './SetupScreen.scss';

/** The games besides X01. A tap on one shows its rules and the button to start it. */
export function ModesScreen() {
  const { t } = useTranslation();
  const last = useGameStore((s) => s.setup.game);
  const [picked, setPicked] = useState<MiniGame | null>(last === 'x01' ? null : last);
  const nameOf = usePlayerName();
  return (
    <main className="setup">
      <h1>{t('home.tabs.modes')}</h1>
      <NextPlayers />
      {MINI_GAMES.map((game) => (
        <section key={game} className="mode">
          <button type="button" className="mode-name" aria-expanded={picked === game} onClick={() => { setPicked(picked === game ? null : game); }}>
            {t(`games.${game}`)}
          </button>
          {picked === game && (
            <div className="mode-body">
              <p className="setup-hint">{t(`setup.rules.${game}`)}</p>
              <button type="button" className="primary" onClick={() => { startGame(game, nameOf); }}>{t('setup.start')}</button>
            </div>
          )}
        </section>
      ))}
    </main>
  );
}
