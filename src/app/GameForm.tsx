import { useTranslation } from 'react-i18next';
import type { GameConfig } from '../game/games.ts';
import { MINI_GAMES } from '../game/minigames.ts';
import type { InRule, OutRule } from '../game/x01.ts';
import type { SetupDraft } from './gameStore.ts';
import { useHistoryStore } from './historyStore.ts';
import { PlayerPicker } from './PlayerPicker.tsx';
import './setup.scss';

const START_SCORES = [301, 501, 701] as const;
const IN_RULES: InRule[] = ['straight', 'double'];
const OUT_RULES: OutRule[] = ['double', 'straight', 'master'];
const GAMES = ['x01', ...MINI_GAMES] as const;

/** Players and rules, on the device that keeps the game and on a second screen. */
export function GameForm({ setup, disabled = false, onChange, onStart }: {
  setup: SetupDraft;
  disabled?: boolean;
  onChange: (patch: Partial<SetupDraft>) => void;
  onStart: (config: GameConfig) => void;
}) {
  const { t } = useTranslation();
  const { game, players, startScore, inRule, outRule } = setup;
  const playerName = (name: string, i: number) => name.trim() || t('setup.playerN', { n: i + 1 });

  return (
    <>
      <fieldset>
        <legend>{t('setup.players')}</legend>
        <PlayerPicker players={players} onChange={(chosen) => { onChange({ players: chosen }); }} />
      </fieldset>

      <fieldset>
        <legend>{t('setup.game')}</legend>
        <div className="choice-row">
          {GAMES.map((name) => (
            <Choice key={name} name="game" checked={game === name} onChange={() => { onChange({ game: name }); }}>
              {t(`games.${name}`)}
            </Choice>
          ))}
        </div>
        <p className="setup-hint" aria-live="polite">{t(`setup.rules.${game}`)}</p>
      </fieldset>

      {game === 'x01' && (
        <>
          <fieldset>
            <legend>{t('setup.startScore')}</legend>
            <div className="choice-row">
              {START_SCORES.map((score) => (
                <Choice key={score} name="start" checked={startScore === score} onChange={() => { onChange({ startScore: score }); }}>
                  {score}
                </Choice>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>{t('setup.inRule')}</legend>
            <div className="choice-row">
              {IN_RULES.map((rule) => (
                <Choice key={rule} name="in" checked={inRule === rule} onChange={() => { onChange({ inRule: rule }); }}>
                  {t(`setup.in.${rule}`)}
                </Choice>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>{t('setup.outRule')}</legend>
            <div className="choice-row">
              {OUT_RULES.map((rule) => (
                <Choice key={rule} name="out" checked={outRule === rule} onChange={() => { onChange({ outRule: rule }); }}>
                  {t(`setup.out.${rule}`)}
                </Choice>
              ))}
            </div>
          </fieldset>
        </>
      )}

      <button
        type="button"
        className="primary"
        disabled={disabled}
        onClick={() => {
          useHistoryStore.getState().savePlayers(players);
          const names = players.map(playerName);
          onStart(game === 'x01' ? { startScore, inRule, outRule, players: names } : { game, players: names });
        }}
      >
        {t('setup.start')}
      </button>
    </>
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
