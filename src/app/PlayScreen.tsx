import { clsx } from 'clsx';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { completedTurns, missesOnTakeout, waitingForTakeout } from '../game/autoScore.ts';
import { scoreAt } from '../board/geometry.ts';
import { isNearWire } from '../board/nearWire.ts';
import { correctableTurn, DARTS_PER_TURN, threeDartAverage, type X01State } from '../game/x01.ts';
import type { DetectorEvent } from '../vision/detector.ts';
import { CameraPanel } from './camera/CameraPanel.tsx';
import { Board, type Marker } from './board/Board.tsx';
import { formatAverage, formatDart } from './format.ts';
import { useGameStore, type ThrownDart } from './gameStore.ts';
import { WinOverlay } from './WinOverlay.tsx';
import './PlayScreen.scss';

const MISS: ThrownDart = { segment: 0, multiplier: 0 };
/** Typical error of a single camera. */
const UNSURE_MM = 2;

export function PlayScreen({ game }: { game: X01State }) {
  const { t, i18n } = useTranslation();
  const darts = useGameStore((s) => s.darts);
  const checkout = useGameStore((s) => s.checkout);
  const { throwDart, correct, undo, quit } = useGameStore.getState();
  /** Index into the dart list of the dart being corrected, if any. */
  const [selected, setCorrecting] = useState<number | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  /** Completed turns when the camera last saw an empty board. */
  const [clearedAt, setClearedAt] = useState(() => completedTurns(game));

  const turn = correctableTurn(game);
  // The camera may enter a dart, and so end the turn, while an older one is selected.
  const correcting = selected !== null && turn && selected >= turn.firstDart && selected < darts.length ? selected : null;
  // Undo and rematch take turns back.
  if (clearedAt > completedTurns(game)) setClearedAt(completedTurns(game));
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

  const onCamera = (event: DetectorEvent) => {
    // Several events can arrive before the next render, so read the store.
    const now = useGameStore.getState().game;
    if (!now) return;
    if (event.type === 'takeout') {
      for (let n = missesOnTakeout(now, clearedAt, DARTS_PER_TURN); n > 0; n--) throwDart(MISS);
      const after = useGameStore.getState().game;
      if (after) setClearedAt(completedTurns(after));
    } else if (!waitingForTakeout(now, clearedAt)) {
      const { xMm, yMm } = event;
      const { segment, multiplier } = scoreAt(xMm, yMm);
      throwDart({ segment, multiplier, xMm, yMm, unsure: event.confidence < 0.5 || isNearWire(xMm, yMm, UNSURE_MM) });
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
                : ' '}
        </p>
      </section>

      <CameraPanel waiting={waitingForTakeout(game, clearedAt)} onEvent={onCamera} />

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
