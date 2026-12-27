import { useTranslation } from 'react-i18next';
import { threeDartAverage, type X01State } from '../game/x01.ts';
import { formatAverage } from './format.ts';

export function WinOverlay({ game, winner, onRematch, onUndo, onQuit }: {
  game: X01State;
  winner: number;
  onRematch: () => void;
  onUndo: () => void;
  /** Missing on a display: a new game is set up on the main phone. */
  onQuit?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const player = game.players[winner];
  if (!player) return null;

  return (
    <div className="win-overlay" role="dialog" aria-modal="true" aria-labelledby="win-title">
      <div className="win-card">
        <h2 id="win-title">{t('win.title', { name: player.name })}</h2>
        <p>
          {t('win.stats', {
            count: player.dartsThrown,
            avg: formatAverage(threeDartAverage(player, game.config.startScore), i18n.language),
          })}
        </p>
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
