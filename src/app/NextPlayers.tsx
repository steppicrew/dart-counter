import { useTranslation } from 'react-i18next';
import { useGameStore } from './gameStore.ts';
import { PlayerPicker } from './PlayerPicker.tsx';
import { usePlayerName } from './usePlayerName.ts';

/** Who plays the next game. A tap unfolds the list to change that on the spot. */
export function NextPlayers() {
  const { t } = useTranslation();
  const players = useGameStore((s) => s.setup.players);
  const setSetup = useGameStore((s) => s.setSetup);
  const nameOf = usePlayerName();
  return (
    <details className="setup-details next-players">
      <summary>
        <span>
          <span className="next-players-label">{t('setup.players')}</span>
          <span className="next-players-names">{players.map(nameOf).join(' · ')}</span>
        </span>
        <span className="setup-details-change">{t('setup.change')}</span>
      </summary>
      <PlayerPicker players={players} onChange={(next) => { setSetup({ players: next }); }} />
    </details>
  );
}
