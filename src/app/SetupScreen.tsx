import { useTranslation } from 'react-i18next';
import type { InRule, OutRule } from '../game/x01.ts';
import { APP_NAME } from '../i18n/i18n.ts';
import { useGameStore } from './gameStore.ts';
import { NextPlayers } from './NextPlayers.tsx';
import { startGame } from './startGame.ts';
import { usePlayerName } from './usePlayerName.ts';
import './setup.scss';

const START_SCORES = [301, 501, 701] as const;
const IN_RULES: InRule[] = ['straight', 'double'];
const OUT_RULES: OutRule[] = ['double', 'straight', 'master'];

/** The start screen: X01, the game most people play, ready to begin. */
export function SetupScreen({ onRole }: { onRole: () => void }) {
  const { t } = useTranslation();
  const setup = useGameStore((s) => s.setup);
  const setSetup = useGameStore((s) => s.setSetup);
  const nameOf = usePlayerName();

  return (
    <main className="setup">
      <h1>{APP_NAME}</h1>
      <p className="setup-tagline">{t('app.tagline')}</p>

      <fieldset className="setup-scores">
        <legend>{t('games.x01')}</legend>
        {START_SCORES.map((score) => (
          <Choice key={score} name="start" checked={setup.startScore === score} onChange={() => { setSetup({ startScore: score }); }}>
            {score}
          </Choice>
        ))}
      </fieldset>

      <details className="setup-details">
        <summary>
          <span>{t(`setup.in.${setup.inRule}`)} · {t(`setup.out.${setup.outRule}`)}</span>
          <span className="setup-details-change">{t('setup.change')}</span>
        </summary>
        <fieldset>
          <legend>{t('setup.inRule')}</legend>
          <div className="choice-row">
            {IN_RULES.map((rule) => (
              <Choice key={rule} name="in" checked={setup.inRule === rule} onChange={() => { setSetup({ inRule: rule }); }}>
                {t(`setup.in.${rule}`)}
              </Choice>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>{t('setup.outRule')}</legend>
          <div className="choice-row">
            {OUT_RULES.map((rule) => (
              <Choice key={rule} name="out" checked={setup.outRule === rule} onChange={() => { setSetup({ outRule: rule }); }}>
                {t(`setup.out.${rule}`)}
              </Choice>
            ))}
          </div>
        </fieldset>
      </details>

      <NextPlayers />

      <button type="button" className="primary setup-start" onClick={() => { startGame('x01', nameOf); }}>
        {t('setup.start')}
      </button>
      <button type="button" className="setup-role" onClick={onRole}>
        {t('setup.role', { role: t(`wizard.${setup.mode ?? 'simple'}.title`) })}
      </button>
    </main>
  );
}

function Choice({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="choice">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  );
}
