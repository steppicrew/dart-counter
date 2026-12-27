import { clsx } from 'clsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { completedTurns, leftNothing, missesOnTakeout, waitingForTakeout } from '../game/autoScore.ts';
import { scoreAt } from '../board/geometry.ts';
import { correctableTurn, DARTS_PER_TURN, type ThrownDart } from '../game/x01.ts';
import type { GameState } from '../game/games.ts';
import type { FusionEvent } from '../fusion/fusion.ts';
import { useShallow } from 'zustand/react/shallow';
import { CameraPanel } from './camera/CameraPanel.tsx';
import { CameraBar } from './link/CameraBar.tsx';
import { CameraList } from './link/CameraList.tsx';
import { LostDevices } from './link/LostDevices.tsx';
import { camerasOf, clearBoard, listen, listenToDisplays, namesOf, OWN_CAMERA, reportOwn, setOwnState, setWaiting, showOnDisplays, useHostStore } from './link/hostStore.ts';
import { Board } from './board/Board.tsx';
import { useGameStore } from './gameStore.ts';
import { Scoreboard, TurnView } from './Score.tsx';
import { useTurn } from './useTurn.ts';
import type { Command } from '../protocol/messages.ts';
import { note } from '../storage/diary.ts';
import { useSubscription } from '../subscription/subscriptionStore.ts';
import { LockedCamera } from './subscription/LockedCamera.tsx';
import { ShareLog } from './ShareLog.tsx';
import { WinOverlay } from './WinOverlay.tsx';
import './PlayScreen.scss';

const MISS: ThrownDart = { segment: 0, multiplier: 0 };

const logOwn = (what: string, data: object) => { note(OWN_CAMERA, what, data); };

export function PlayScreen({ game }: { game: GameState }) {
  const { t } = useTranslation();
  const darts = useGameStore((s) => s.darts);
  const checkout = useGameStore((s) => s.checkout);
  const { throwDart, correct, undo, rematch, quit } = useGameStore.getState();
  const { turnDarts, correcting, setCorrecting, markers } = useTurn(game, darts);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [more, setMore] = useState(false);

  /** Completed turns when the camera last saw an empty board. */
  const [clearedAt, setClearedAt] = useState(() => completedTurns(game));

  // Undo and rematch take turns back.
  if (clearedAt > completedTurns(game)) setClearedAt(completedTurns(game));

  const enter = (dart: ThrownDart) => {
    if (correcting !== null) {
      correct(correcting, dart);
      setCorrecting(null);
    } else {
      throwDart(dart);
    }
  };

  const restMissed = () => {
    for (let n = game.dartsInTurn; n < DARTS_PER_TURN; n++) throwDart(MISS);
    // With no dart in the board there will be no takeout to wait for.
    if (leftNothing(game.dartsInTurn === 0 ? [] : turnDarts)) setClearedAt(completedTurns(game) + 1);
  };
  const boardCleared = () => {
    clearBoard();
    setClearedAt(completedTurns(game));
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
  // A tablet can do the same as this phone, except set up another game.
  const onDisplay = (command: Command, n: number) => {
    const now = useGameStore.getState();
    if (!now.game) return;
    if (command.do === 'correct') {
      const last = correctableTurn(now.game);
      // A turn may have begun since the display was touched.
      if (last && command.index >= last.firstDart && command.index < now.darts.length) correct(command.index, command.dart);
      return;
    }
    // Tapped twice, or while a camera or this phone entered a dart: it was meant for what the display showed before.
    if (n !== now.darts.length) return;
    if (command.do === 'throw') throwDart(command.dart);
    else if (command.do === 'undo') undo();
    else if (command.do === 'rematch') {
      if (now.game.winner !== null) rematch();
    } else if (now.game.winner !== null) return;
    else if (command.do === 'boardCleared') {
      if (waiting) boardCleared();
    } else if (!waiting) restMissed();
  };
  const onDisplayRef = useRef(onDisplay);
  useEffect(() => {
    onDisplayRef.current = onDisplay;
  });
  useEffect(() => listenToDisplays((command, n) => { onDisplayRef.current(command, n); }), []);

  const clears = useHostStore((s) => s.clears);
  const blind = useHostStore(useShallow((s) => s.cameras.filter((c) => c.alive && c.state === 'noBoard').map((c) => c.n)));
  const ownBlind = useHostStore((s) => s.ownState === 'noBoard');
  const linked = useHostStore(useShallow(({ ownName, ownState, cameras, displays }) => ({ ownName, ownState, cameras, displays })));
  const unnamed = t('link.unnamed');
  const cameras = useMemo(() => camerasOf(linked, unnamed), [linked, unnamed]);
  const watched = useHostStore((s) => s.ownState !== 'off' || s.cameras.some((c) => c.alive));

  useEffect(() => {
    // The older darts only matter for the score.
    const recent = darts.length - DARTS_PER_TURN;
    showOnDisplays({
      config: game.config,
      darts: darts.map((d, i) => (i < recent ? { segment: d.segment, multiplier: d.multiplier } : d)),
      waiting,
      watched,
      blind: ownBlind ? [0, ...blind] : blind,
      cameras,
    });
  }, [game.config, darts, waiting, watched, blind, ownBlind, cameras]);
  useEffect(() => () => { showOnDisplays(null); }, []);

  /** This phone's own camera is scoring: its picture and the buttons share the screen, without scrolling. */
  const cameraOff = useHostStore((s) => s.ownState === 'off');
  const watching = useHostStore((s) => s.ownState !== 'off' && s.ownState !== 'align');
  /** Checked only while the camera is off: a subscription that ends must not end a game. */
  const locked = useSubscription((s) => !s.unlocked) && cameraOff;
  const showBoard = !watching || byHand || correcting !== null;

  return (
    <main className={clsx('play', watching && 'is-watching', watching && !showBoard && 'is-live')}>
      <Scoreboard game={game} />
      <TurnView game={game} darts={darts} checkout={checkout} correcting={correcting} onSelect={setCorrecting} canMiss={watched && !waiting} />

      <LostDevices />
      {/* This phone's own camera has its warning in its picture. */}
      {linked.cameras.filter((c) => c.alive && c.state === 'noBoard').map(({ id }) => (
        <p key={id} className="play-alert" role="alert">{t('play.cameraBlind', { name: namesOf(linked, unnamed)[id] ?? '' })}</p>
      ))}
      {linked.cameras.length > 0 && <CameraBar cameras={cameras} />}
      {locked ? <LockedCamera /> : <CameraPanel waiting={waiting} clears={clears} tools={more} small={showBoard} onEvent={reportOwn} onState={setOwnState} onLog={logOwn} />}
      {(!watching || more) && <CameraList />}
      {(watched || more) && (!watching || more) && <ShareLog />}

      {showBoard && <Board markers={markers} disabled={game.winner !== null && correcting === null} onDart={enter} />}

      <div className="play-actions">
        {/* Bounce-outs and misses leave nothing to pull out, so no camera can end this turn. */}
        {watched && !waiting && !(watching && showBoard) && game.winner === null && (
          <button
            type="button"
            className="is-wide"
            onClick={restMissed}
          >
            {t('play.restMissed')}
          </button>
        )}
        {/* A way out when no takeout can be seen, for example after three darts entered by hand. */}
        {watched && waiting && !(watching && showBoard) && game.winner === null && (
          <button
            type="button"
            className="is-wide"
            onClick={boardCleared}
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

      {game.winner !== null && correcting === null && <WinOverlay game={game} winner={game.winner} onRematch={rematch} onUndo={undo} onQuit={quit} />}
    </main>
  );
}
