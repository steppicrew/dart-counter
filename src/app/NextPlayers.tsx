import { useTranslation } from 'react-i18next';
import { useGameStore } from './gameStore.ts';
import { useHomeStore } from './homeStore.ts';
import { usePlayerName } from './usePlayerName.ts';

/** Who plays the next game. A tap leads to where that is changed. */
export function NextPlayers() {
  const { t } = useTranslation();
  const players = useGameStore((s) => s.setup.players);
  const nameOf = usePlayerName();
  return (
    <button type="button" className="next-players" onClick={() => { useHomeStore.getState().setTab('players'); }}>
      <span className="next-players-label">{t('setup.players')}</span>
      <span className="next-players-names">{players.map(nameOf).join(' · ')}</span>
      <span className="next-players-change">{t('setup.change')}</span>
    </button>
  );
}
