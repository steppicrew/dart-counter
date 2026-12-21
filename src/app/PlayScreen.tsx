import { clsx } from 'clsx';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { correctableTurn, DARTS_PER_TURN, threeDartAverage, type X01State } from '../game/x01.ts';
import { Board, type Marker } from './board/Board.tsx';
import { formatAverage, formatDart } from './format.ts';
import { useGameStore, type ThrownDart } from './gameStore.ts';
import { WinOverlay } from './WinOverlay.tsx';
import './PlayScreen.scss';

const MISS: ThrownDart = { segment: 0, multiplier: 0 };

export function PlayScreen({ game }: { game: X01State }) {
  const { t, i18n } = useTranslation();
  const darts = useGameStore((s) => s.darts);
  const checkout = useGameStore((s) => s.checkout);
  const { throwDart, correct, undo, quit } = useGameStore.getState();
  /** Index into the dart list of the dart being corrected, if any. */
  const [correcting, setCorrecting] = useState<number | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const turn = correctableTurn(game);
  const turnDarts = turn ? darts.slice(turn.firstDart, turn.firstDart + turn.darts.length) : [];
  const turnPlayer = game.players[turn?.player ?? game.current];
  const current = game.players[game.current];

  const enter = (dart: ThrownDart) => {
    if (correcting !== null) {
      correct(correcting, dart);
      setCorrecting(null);
    } else {
      throwDart(dart);
    }
  };

  const markers: Marker[] = turnDarts.flatMap((d, i) =>
    d.xMm !== undefined && d.yMm !== undefined
      ? [{ key: String(i), xMm: d.xMm, yMm: d.yMm, selected: turn?.firstDart !== undefined && turn.firstDart + i === correcting }]
      : [],
  );

  return (
    <main className="play">
      <ol className="scoreboard">
        {game.players.map((p, i) => (
          <li key={i} className={clsx('scoreboard-row', i === game.current && game.winner === null && 'is-current')}>
            <span className="scoreboard-name">{p.name}</span>
            <span className="scoreboard-avg">
              {t('play.average', { avg: formatAverage(threeDartAverage(p, game.config.startScore), i18n.language) })}
            </span>
            <span className="scoreboard-remaining">{p.remaining}</span>
          </li>
        ))}
      </ol>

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
                aria-label={t('play.correctDart', { n: i + 1 })}
                aria-pressed={correcting === index}
                onClick={() => {
                  setCorrecting(correcting === index ? null : index);
                }}
              >
                {formatDart(dart, t)}
              </button>
            ) : (
              <span key={i} className="turn-dart is-empty" />
            );
          })}
        </div>
        <p className="turn-hint">
          {correcting !== null
            ? t('play.correctHint', { n: correcting - (turn?.firstDart ?? 0) + 1 })
            : checkout
              ? t('play.checkoutRoute', { name: current?.name ?? '', route: checkout.map((d) => formatDart(d, t)).join(' ') })
              : game.dartsInTurn === 0 && game.winner === null && current
                ? t('play.upNext', { name: current.name })
                : ' '}
        </p>
      </section>

      <Board markers={markers} disabled={game.winner !== null && correcting === null} onDart={enter} />

      <div className="play-actions">
        <button type="button" onClick={() => { enter(MISS); }} disabled={game.winner !== null && correcting === null}>
          {t('play.miss')}
        </button>
        {correcting !== null ? (
          <button type="button" onClick={() => { setCorrecting(null); }}>
            {t('play.cancel')}
          </button>
        ) : (
          <button type="button" onClick={undo} disabled={darts.length === 0}>
            {t('play.undo')}
          </button>
        )}
        <button
          type="button"
          className={clsx(confirmEnd && 'danger')}
          onClick={() => {
            if (confirmEnd) quit();
            else setConfirmEnd(true);
          }}
          onBlur={() => {
            setConfirmEnd(false);
          }}
        >
          {confirmEnd ? t('play.confirmEnd') : t('play.endGame')}
        </button>
      </div>

      {game.winner !== null && correcting === null && <WinOverlay game={game} winner={game.winner} />}
    </main>
  );
}
