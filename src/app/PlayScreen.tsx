import { clsx } from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { completedTurns, leftNothing, missesOnTakeout, waitingForTakeout } from '../game/autoScore.ts';
import { scoreAt } from '../board/geometry.ts';
import { correctableTurn, DARTS_PER_TURN, threeDartAverage, type X01State } from '../game/x01.ts';
import type { FusionEvent } from '../fusion/fusion.ts';
import { useShallow } from 'zustand/react/shallow';
import { CameraPanel } from './camera/CameraPanel.tsx';
import { CameraList } from './link/CameraList.tsx';
import { clearBoard, listen, OWN_CAMERA, reportOwn, setOwnState, setWaiting, useHostStore } from './link/hostStore.ts';
import { Board, type Marker } from './board/Board.tsx';
import { formatAverage, formatDart } from './format.ts';
import { useGameStore, type ThrownDart } from './gameStore.ts';
import { note } from '../storage/diary.ts';
import { ShareLog } from './ShareLog.tsx';
import { WinOverlay } from './WinOverlay.tsx';
import './PlayScreen.scss';

const MISS: ThrownDart = { segment: 0, multiplier: 0 };

const logOwn = (what: string, data: object) => { note(OWN_CAMERA, what, data); };

export function PlayScreen({ game }: { game: X01State }) {
  const { t, i18n } = useTranslation();
  const darts = useGameStore((s) => s.darts);
  const checkout = useGameStore((s) => s.checkout);
  const { throwDart, correct, undo, quit } = useGameStore.getState();
  /** Index into the dart list of the dart being corrected, if any. */
  const [selected, setCorrecting] = useState<number | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [more, setMore] = useState(false);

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

  const onCamera = (event: FusionEvent) => {
    // Several events can arrive before the next render, so read the store.
    const now = useGameStore.getState().game;
    if (!now) return;
    if (event.type === 'takeout') {
      for (let n = missesOnTakeout(now, clearedAt, DARTS_PER_TURN); n > 0; n--) throwDart(MISS);
      const after = useGameStore.getState().game;
      if (after) setClearedAt(completedTurns(after));
    } else if (waitingForTakeout(now, clearedAt)) note('host', 'ignored, the turn is over');
    else if (event.type === 'miss') {
      throwDart({ ...MISS, unsure: true });
      const after = useGameStore.getState();
      // All three missed: there will be no takeout to wait for.
      if (after.game?.dartsInTurn === 0 && leftNothing(after.darts.slice(-DARTS_PER_TURN))) setClearedAt(completedTurns(after.game));
    } else {
      const { xMm, yMm } = event;
      const { segment, multiplier } = scoreAt(xMm, yMm);
      throwDart({ segment, multiplier, xMm, yMm, unsure: event.unsure });
    }
  };
  const onCameraRef = useRef(onCamera);
  useEffect(() => {
    onCameraRef.current = onCamera;
  });
  useEffect(() => listen((e) => { onCameraRef.current(e); }), []);

  const waiting = waitingForTakeout(game, clearedAt);
  useEffect(() => {
    setWaiting(waiting);
  }, [waiting]);
  const clears = useHostStore((s) => s.clears);
  const blind = useHostStore(useShallow((s) => s.cameras.filter((c) => c.alive && c.state === 'noBoard').map((c) => c.n)));
  const watched = useHostStore((s) => s.ownState !== 'off' || s.cameras.some((c) => c.alive));

  /** This phone's own camera is scoring: its picture and the buttons share the screen, without scrolling. */
  const watching = useHostStore((s) => s.ownState !== 'off' && s.ownState !== 'align');
  const showBoard = !watching || byHand || correcting !== null;

  const markers: Marker[] = turnDarts.flatMap((d, i) =>
    d.xMm !== undefined && d.yMm !== undefined
      ? [{ key: String(i), xMm: d.xMm, yMm: d.yMm, selected: turn?.firstDart !== undefined && turn.firstDart + i === correcting }]
      : [],
  );

  return (
    <main className={clsx('play', watching && 'is-watching', watching && !showBoard && 'is-live')}>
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
                : watched && !waiting && game.winner === null
                  ? t('play.missHint')
                  : ''}
        </p>
      </section>

      {blind.map((n) => <p key={n} className="play-alert" role="alert">{t('play.cameraBlind', { n })}</p>)}
      <CameraPanel waiting={waiting} clears={clears} tools={more} small={showBoard} onEvent={reportOwn} onState={setOwnState} onLog={logOwn} />
      {(!watching || more) && <CameraList />}
      {(watched || more) && (!watching || more) && <ShareLog />}

      {showBoard && <Board markers={markers} disabled={game.winner !== null && correcting === null} onDart={enter} />}

      <div className="play-actions">
        {/* Bounce-outs and misses leave nothing to pull out, so no camera can end this turn. */}
        {watched && !waiting && !(watching && showBoard) && game.winner === null && (
          <button
            type="button"
            className="is-wide"
            onClick={() => {
              for (let n = game.dartsInTurn; n < DARTS_PER_TURN; n++) throwDart(MISS);
              // With no dart in the board there will be no takeout to wait for.
              if (leftNothing(game.dartsInTurn === 0 ? [] : turnDarts)) setClearedAt(completedTurns(game) + 1);
            }}
          >
            {t('play.restMissed')}
          </button>
        )}
        {/* A way out when no takeout can be seen, for example after three darts entered by hand. */}
        {watched && waiting && !(watching && showBoard) && game.winner === null && (
          <button
            type="button"
            className="is-wide"
            onClick={() => {
              clearBoard();
              setClearedAt(completedTurns(game));
            }}
          >
            {t('play.boardCleared')}
          </button>
        )}
        {showBoard && (
          <button type="button" onClick={() => { enter(MISS); }} disabled={game.winner !== null && correcting === null}>
            {t('play.miss')}
          </button>
        )}
        {correcting !== null ? (
          <button type="button" onClick={() => { setCorrecting(null); }}>
            {t('play.cancel')}
          </button>
        ) : (
          <button type="button" onClick={undo} disabled={darts.length === 0}>
            {t('play.undo')}
          </button>
        )}
        {watching && correcting === null && (
          <button type="button" onClick={() => { setByHand(!byHand); }}>{t(byHand ? 'play.toCamera' : 'play.byHand')}</button>
        )}
        {watching && !showBoard && (
          <button type="button" aria-expanded={more} onClick={() => { setMore(!more); }}>{t(more ? 'play.less' : 'play.more')}</button>
        )}
        {(!watching || more) && (
          <button
            type="button"
            className={clsx(confirmEnd && 'danger', watching && 'is-wide')}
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
        )}
      </div>

      {game.winner !== null && correcting === null && <WinOverlay game={game} winner={game.winner} />}
    </main>
  );
}
