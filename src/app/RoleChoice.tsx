import { useTranslation } from 'react-i18next';
import { useGameStore, type PlayMode } from './gameStore.ts';
import { useHostStore } from './link/hostStore.ts';

const MODES: PlayMode[] = ['simple', 'controller', 'master'];

/** What this device is, to be changed during a game too. The game and the connected cameras stay. */
export function RoleChoice() {
  const { t } = useTranslation();
  const mode = useGameStore((s) => s.setup.mode ?? 'simple');
  const linked = useHostStore((s) => s.cameras.length > 0);
  return (
    <fieldset className="role-choice">
      <legend>{t('play.role')}</legend>
      <div className="choice-row">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            className="kind"
            aria-pressed={m === mode}
            // Cameras would go on scoring with nothing to show or remove them.
            disabled={m === 'simple' && linked && mode !== 'simple'}
            onClick={() => { useGameStore.getState().setSetup({ mode: m }); }}
          >
            {t(`wizard.${m}.title`)}
          </button>
        ))}
      </div>
      {linked && mode !== 'simple' && <p className="turn-hint">{t('play.roleLinked')}</p>}
    </fieldset>
  );
}
