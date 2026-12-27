import { useTranslation } from 'react-i18next';
import { PlayerPicker } from './PlayerPicker.tsx';
import './SetupScreen.scss';

/** Who plays the next game, and the only place where names are forgotten. */
export function PlayersScreen() {
  const { t } = useTranslation();
  return (
    <main className="setup">
      <h1>{t('setup.players')}</h1>
      <p className="setup-hint">{t('setup.pickHint')}</p>
      <PlayerPicker canForget />
    </main>
  );
}
