import { useTranslation } from 'react-i18next';
import { useGameStore } from './gameStore.ts';
import { PlayerPicker } from './PlayerPicker.tsx';
import './setup.scss';

/** Who plays the next game, and the only place where names are forgotten. */
export function PlayersScreen() {
  const { t } = useTranslation();
  const players = useGameStore((s) => s.setup.players);
  const setSetup = useGameStore((s) => s.setSetup);
  return (
    <main className="setup">
      <h1>{t('setup.players')}</h1>
      <p className="setup-hint">{t('setup.pickHint')}</p>
      <PlayerPicker players={players} onChange={(next) => { setSetup({ players: next }); }} canForget />
    </main>
  );
}
