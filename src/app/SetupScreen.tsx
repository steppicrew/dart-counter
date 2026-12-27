import { useTranslation } from 'react-i18next';
import { MINI_GAMES } from '../game/minigames.ts';
import type { InRule, OutRule } from '../game/x01.ts';
import { useGameStore } from './gameStore.ts';
import { useHistoryStore } from './historyStore.ts';
import { LanguagePicker } from './LanguagePicker.tsx';
import { SavedPlayers } from './SavedPlayers.tsx';
import { APP_NAME } from '../i18n/i18n.ts';
import './SetupScreen.scss';

const START_SCORES = [301, 501, 701] as const;
const IN_RULES: InRule[] = ['straight', 'double'];
const OUT_RULES: OutRule[] = ['double', 'straight', 'master'];
const GAMES = ['x01', ...MINI_GAMES] as const;
const MAX_PLAYERS = 8;

export function SetupScreen({ onJoin }: { onJoin: () => void }) {
  const { t } = useTranslation();
  const setup = useGameStore((s) => s.setup);
  const setSetup = useGameStore((s) => s.setSetup);
  const start = useGameStore((s) => s.start);
  const { savePlayers, setOpen } = useHistoryStore.getState();

  const playerName = (name: string, i: number) => name.trim() || t('setup.playerN', { n: i + 1 });

  const setPlayer = (i: number, name: string) => {
    setSetup({ players: setup.players.map((p, j) => (j === i ? name : p)) });
  };

  return (
    <main className="setup">
      <header className="setup-header">
        <h1>{APP_NAME}</h1>
        <LanguagePicker />
      </header>
      <p className="setup-tagline">{t('app.tagline')}</p>

      <h2>{t('setup.title')}</h2>

      <fieldset>
        <legend>{t('setup.players')}</legend>
        {setup.players.map((name, i) => (
          <div className="setup-player" key={i}>
            <input
              value={name}
              placeholder={t('setup.playerN', { n: i + 1 })}
              enterKeyHint="next"
              autoComplete="off"
              onChange={(e) => {
                setPlayer(i, e.target.value);
              }}
            />
            {setup.players.length > 1 && (
              <button
                type="button"
                className="icon-button"
                aria-label={t('setup.removePlayer', { name: playerName(name, i) })}
                onClick={() => {
                  setSetup({ players: setup.players.filter((_, j) => j !== i) });
                }}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {setup.players.length < MAX_PLAYERS && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setSetup({ players: [...setup.players, ''] });
            }}
          >
            {t('setup.addPlayer')}
          </button>
        )}
        <SavedPlayers players={setup.players} max={MAX_PLAYERS} onChange={(players) => { setSetup({ players }); }} />
      </fieldset>

      <fieldset>
        <legend>{t('setup.game')}</legend>
        <div className="choice-row">
          {GAMES.map((game) => (
            <Choice key={game} name="game" checked={setup.game === game} onChange={() => { setSetup({ game }); }}>
              {t(`games.${game}`)}
            </Choice>
          ))}
        </div>
        <p className="setup-rules" aria-live="polite">{t(`setup.rules.${setup.game}`)}</p>
      </fieldset>

      {setup.game === 'x01' && <X01Options />}

      <button
        type="button"
        className="primary"
        onClick={() => {
          savePlayers(setup.players);
          const { game, startScore, inRule, outRule } = setup;
          const players = setup.players.map(playerName);
          start(game === 'x01' ? { startScore, inRule, outRule, players } : { game, players });
        }}
      >
        {t('setup.start')}
      </button>
      <button type="button" onClick={() => { setOpen(true); }}>
        {t('history.title')}
      </button>
      <button type="button" onClick={onJoin}>
        {t('setup.join')}
      </button>
    </main>
  );
}

function X01Options() {
  const { t } = useTranslation();
  const setup = useGameStore((s) => s.setup);
  const setSetup = useGameStore((s) => s.setSetup);
  return (
    <>
        <fieldset>
          <legend>{t('setup.startScore')}</legend>
          <div className="choice-row">
            {START_SCORES.map((score) => (
              <Choice key={score} name="start" checked={setup.startScore === score} onChange={() => { setSetup({ startScore: score }); }}>
                {score}
              </Choice>
            ))}
          </div>
        </fieldset>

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
