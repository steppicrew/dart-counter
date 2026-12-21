import { useTranslation } from 'react-i18next';
import { threeDartAverage, type X01State } from '../game/x01.ts';
import { formatAverage } from './format.ts';
import { useGameStore } from './gameStore.ts';

export function WinOverlay({ game, winner }: { game: X01State; winner: number }) {
  const { t, i18n } = useTranslation();
  const { rematch, quit, undo } = useGameStore.getState();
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
        <button type="button" className="primary" onClick={rematch}>
          {t('win.rematch')}
        </button>
        <button type="button" onClick={quit}>
          {t('win.newGame')}
        </button>
        <button type="button" onClick={undo}>
          {t('win.undo')}
        </button>
      </div>
    </div>
  );
}
