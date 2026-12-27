import { useTranslation } from 'react-i18next';
import { isX01, type GameState } from '../game/games.ts';
import { threeDartAverage } from '../game/x01.ts';
import { formatAverage } from './format.ts';

export function WinOverlay({ game, winner, onRematch, onUndo, onQuit }: {
  game: GameState;
  winner: number;
  onRematch: () => void;
  onUndo: () => void;
  /** Missing on a display: a new game is set up on the controller or master camera. */
  onQuit?: () => void;
}) {
  const { t } = useTranslation();
  const player = game.players[winner];
  if (!player) return null;
  // Alone, there is nobody to win against.
  const title = !isX01(game) && game.players.length === 1 ? 'win.solo' : 'win.title';

  return (
    <div className="win-overlay" role="dialog" aria-modal="true" aria-labelledby="win-title">
      <div className="win-card">
        <h2 id="win-title">{t(title, { name: player.name })}</h2>
        <p><Stats game={game} winner={winner} /></p>
        <button type="button" className="primary" onClick={onRematch}>
          {t('win.rematch')}
        </button>
        {onQuit && (
          <button type="button" onClick={onQuit}>
            {t('win.newGame')}
          </button>
        )}
        <button type="button" onClick={onUndo}>
          {t('win.undo')}
        </button>
      </div>
    </div>
  );
}

function Stats({ game, winner }: { game: GameState; winner: number }) {
  const { t, i18n } = useTranslation();
  if (isX01(game)) {
    const player = game.players[winner];
    return player && t('win.stats', { count: player.dartsThrown, avg: formatAverage(threeDartAverage(player, game.config.startScore), i18n.language) });
  }
  const player = game.players[winner];
  if (!player) return null;
  const darts = t('win.darts', { count: player.dartsThrown });
  // Alone, nobody has a number left open, so Cricket has no points.
  const noPoints = game.config.game === 'clock' || (game.config.game === 'cricket' && game.players.length === 1);
  return noPoints ? darts : `${t('win.points', { count: player.score })} · ${darts}`;
}
