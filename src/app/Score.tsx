import { clsx } from 'clsx';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { correctableTurn, DARTS_PER_TURN, threeDartAverage, type Dart, type ThrownDart, type X01State } from '../game/x01.ts';
import { formatAverage, formatDart } from './format.ts';
import './Score.scss';

// What the main phone and a display show alike.

export function Scoreboard({ game }: { game: X01State }) {
  const { t, i18n } = useTranslation();
  return (
    <ol className="scoreboard" style={{ '--players': game.players.length } as CSSProperties}>
      {game.players.map((p, i) => {
        const isCurrent = i === game.current && game.winner === null;
        return (
          <li key={i} className={clsx('scoreboard-row', isCurrent && 'is-current')} aria-current={isCurrent || undefined}>
            <span className="scoreboard-name">{p.name}</span>
            <span className="scoreboard-avg">
              {t('play.average', { avg: formatAverage(threeDartAverage(p, game.config.startScore), i18n.language) })}
            </span>
            <span className="scoreboard-remaining">{p.remaining}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function TurnView({ game, darts, checkout, correcting, onSelect, canMiss, disabled = false }: {
  game: X01State;
  darts: readonly ThrownDart[];
  checkout: Dart[] | null;
  correcting: number | null;
  onSelect: (index: number | null) => void;
  /** Cameras are waiting for the next dart, which may miss the board. */
  canMiss: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const turn = correctableTurn(game);
  const turnDarts = turn ? darts.slice(turn.firstDart, turn.firstDart + turn.darts.length) : [];
  const turnPlayer = game.players[turn?.player ?? game.current];
  const current = game.players[game.current];
  return (
    <section className="turn" aria-live="polite">
      <div className="turn-header">
        <span>{turnPlayer?.name}</span>
        {turn?.bust && <strong className="turn-bust">{t('play.bust')}</strong>}
        {turn?.checkout && <strong className="turn-checkout">{t('play.checkout')}</strong>}
        {turn && !turn.bust && !turn.checkout && <span>{t('play.turnScore', { points: turn.scored })}</span>}
      </div>
      <div className="turn-darts">
        {Array.from({ length: DARTS_PER_TURN }, (_, i) => {
          const dart = turnDarts[i];
          const index = (turn?.firstDart ?? 0) + i;
          return dart ? (
            <button
              key={i}
              type="button"
              className={clsx('turn-dart', correcting === index && 'is-selected')}
              aria-label={`${formatDart(dart, t)}, ${t('play.correctDart', { n: i + 1 })}`}
              aria-pressed={correcting === index}
              disabled={disabled}
              onClick={() => {
                onSelect(correcting === index ? null : index);
              }}
            >
              {formatDart(dart, t)}
              {dart.unsure && ' ?'}
            </button>
          ) : (
            <span key={i} className="turn-dart is-empty" />
          );
        })}
      </div>
      {correcting === null && turnDarts.some((d) => d.unsure) && <p className="turn-hint">{t('play.unsureHint')}</p>}
      <p className="turn-hint">
        {correcting !== null
          ? t('play.correctHint', { n: correcting - (turn?.firstDart ?? 0) + 1 })
          : checkout
            ? t('play.checkoutRoute', { name: current?.name ?? '', route: checkout.map((d) => formatDart(d, t)).join(' ') })
            : game.dartsInTurn === 0 && game.winner === null && current
              ? t('play.upNext', { name: current.name })
              : canMiss && game.winner === null
                ? t('play.missHint')
                : ''}
      </p>
    </section>
  );
}
