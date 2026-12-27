import { clsx } from 'clsx';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { isX01Config, type GameConfig } from '../game/games.ts';
import { standings, type PastGame, type Standing } from '../game/history.ts';
import { CLOCK_TARGETS } from '../game/minigames.ts';
import { formatAverage } from './format.ts';
import { derive } from './gameStore.ts';
import { useHistoryStore } from './historyStore.ts';
import './HistoryScreen.scss';

export function HistoryScreen() {
  const { t } = useTranslation();
  const games = useHistoryStore((s) => s.games);
  const setOpen = useHistoryStore((s) => s.setOpen);
  return (
    <main className="history">
      <header className="history-header">
        <h1>{t('history.title')}</h1>
        <button type="button" onClick={() => { setOpen(false); }}>{t('history.back')}</button>
      </header>
      {games.length === 0 && <p className="history-note">{t('history.empty')}</p>}
      <ol className="history-list">
        {games.map((game) => <HistoryEntry key={game.startedAt} past={game} />)}
      </ol>
    </main>
  );
}

function HistoryEntry({ past }: { past: PastGame }) {
  const { t, i18n } = useTranslation();
  const game = useMemo(() => {
    try {
      return derive(past.config, past.darts).game;
    } catch {
      return null; // saved by a version with other rules
    }
  }, [past]);
  if (!game) return null;

  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(past.startedAt);
  return (
    <li className="history-game">
      <div className="history-head">
        <time dateTime={new Date(past.startedAt).toISOString()}>{date}</time>
        <span><Rules config={past.config} /></span>
      </div>
      {game.winner === null && <p className="history-note">{t('history.unfinished')}</p>}
      <ol className="history-players">
        {standings(game).map((p, i) => (
          <li key={i} className={clsx(p.won && 'is-winner')}>
            <span className="history-name">{p.name}</span>
            <span className="history-result"><Result config={past.config} standing={p} /></span>
            <span className="history-stats">
              {isX01Config(past.config) ? t('win.stats', { count: p.dartsThrown, avg: formatAverage(p.average, i18n.language) }) : t('win.darts', { count: p.dartsThrown })}
              {past.config.game !== 'clock' && ` · ${t('history.bestTurn', { points: p.bestTurn })}`}
            </span>
          </li>
        ))}
      </ol>
    </li>
  );
}

/** The game, for X01 with its rules. */
function Rules({ config }: { config: GameConfig }) {
  const { t } = useTranslation();
  if (!isX01Config(config)) return t(`games.${config.game}`);
  const { startScore, inRule, outRule } = config;
  return [String(startScore), ...(inRule === 'straight' ? [] : [t(`setup.in.${inRule}`)]), t(`setup.out.${outRule}`)].join(' · ');
}

function Result({ config, standing: { won, score } }: { config: GameConfig; standing: Standing }) {
  const { t } = useTranslation();
  if (isX01Config(config)) return won ? t('history.won') : t('history.left', { points: score });
  const result = config.game === 'clock' ? t('play.targetsDone', { done: score, all: CLOCK_TARGETS }) : t('win.points', { count: score });
  if (!won) return result;
  // Alone, there was nobody to win against.
  return `${t(config.players.length === 1 ? 'play.done' : 'history.won')} · ${result}`;
}
