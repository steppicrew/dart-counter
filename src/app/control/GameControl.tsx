import { clsx } from 'clsx';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { GameState } from '../../game/games.ts';
import type { Dart, ThrownDart } from '../../game/x01.ts';
import type { CameraControl, CameraView } from '../../protocol/control.ts';
import type { Command, SharedGame } from '../../protocol/messages.ts';
import { useBack } from '../back.ts';
import { Board } from '../board/Board.tsx';
import { EndButton } from '../EndButton.tsx';
import { Scoreboard, TurnView } from '../Score.tsx';
import { SettingsButton } from '../SettingsButton.tsx';
import { Sheet } from '../Sheet.tsx';
import { useTurn } from '../useTurn.ts';
import { useWide } from '../useWide.ts';
import { WinOverlay } from '../WinOverlay.tsx';
import { BoardView } from './BoardView.tsx';
import type { ControlledCamera } from './look.ts';
import './GameControl.scss';

/** With more players there is only room for their scores. */
const TURNS_SHOWN_FOR = 3;

const MISS: ThrownDart = { segment: 0, multiplier: 0 };

/**
 * A running game on a device that isn't at the board: the score in large, corrections, and the
 * drawn board or what the cameras see. For the controller and for second screens.
 */
export function GameControl({ shared, game, checkout, cameras, views, alive = true, isHost = false, alert, extra, onCommand, onControl }: {
  shared: SharedGame;
  game: GameState;
  checkout: Dart[] | null;
  cameras: ControlledCamera[];
  views: Record<number, CameraView>;
  /** Connected to the device that keeps the game. */
  alive?: boolean;
  /** This device keeps the game. */
  isHost?: boolean;
  /** Above the score. */
  alert?: ReactNode;
  /** More for the settings. */
  extra?: ReactNode;
  /** `n` is the number of darts shown when it was tapped. */
  onCommand: (n: number, command: Command) => void;
  onControl: (camera: number, control: CameraControl) => void;
}) {
  const { t } = useTranslation();
  const { darts, waiting, watched } = shared;
  const { correcting, setCorrecting, markers } = useTurn(game, darts);
  const wide = useWide();
  const [byHand, setByHand] = useState(false);
  const [settings, setSettings] = useState(false);

  // Leaving the page would cut the connections.
  useBack(() => { setSettings(true); });

  const over = game.winner !== null;
  const send = (command: Command) => { onCommand(darts.length, command); };
  const enter = (dart: ThrownDart) => {
    if (correcting === null) send({ do: 'throw', dart });
    else {
      send({ do: 'correct', index: correcting, dart });
      setCorrecting(null);
    }
  };
  // While cameras score, a touch on the board must not add a dart by accident.
  const entering = alive && (correcting !== null || (!over && (!watched || byHand)));

  return (
    <main className={clsx('display', wide && 'is-wide', wide && cameras.length > 0 && 'has-cameras')}>
      <div className="display-score">
        {alert}
        {/* Lost ones too: `alert` offers more about them, but only on the host. */}
        {shared.cameras.filter((c) => c.state === 'blind' || (c.state === 'lost' && !isHost)).map(({ name, state }) => (
          <p key={name} className="play-alert" role="alert">{t(state === 'lost' ? 'link.lostCamera' : 'play.cameraBlind', { name })}</p>
        ))}
        <Scoreboard game={game} history={wide && game.players.length <= TURNS_SHOWN_FOR} />
        <div className="display-turn">
        <TurnView
          game={game}
          darts={darts}
          checkout={checkout}
          correcting={correcting}
          onSelect={setCorrecting}
          canMiss={watched && !waiting}
          disabled={!alive}
        />
        {watched && waiting && !over && <p className="display-takeout" role="status">{t('display.takeout')}</p>}
        <div className="play-actions">
          {watched && !over && (
            <button type="button" className="is-wide" disabled={!alive} onClick={() => { send({ do: waiting ? 'boardCleared' : 'restMissed' }); }}>
              {t(waiting ? 'play.boardCleared' : 'play.restMissed')}
            </button>
          )}
          {entering && <button type="button" onClick={() => { enter(MISS); }}>{t('play.miss')}</button>}
          {correcting !== null ? (
            <button type="button" onClick={() => { setCorrecting(null); }}>{t('play.cancel')}</button>
          ) : (
            <button type="button" disabled={!alive || darts.length === 0} onClick={() => { send({ do: 'undo' }); }}>{t('play.undo')}</button>
          )}
          {watched && correcting === null && !over && (
            <button type="button" className={clsx(byHand && 'is-on')} aria-pressed={byHand} disabled={!alive} onClick={() => { setByHand(!byHand); }}>
              {t('play.byHand')}
            </button>
          )}
          <SettingsButton onClick={() => { setSettings(true); }} />
        </div>
        </div>
      </div>
      <BoardView cameras={cameras} views={views} markers={markers} forceBoard={!alive || byHand || correcting !== null} darts={darts.length} tiles={wide} onControl={onControl}>
        <Board markers={markers} disabled={false} locked={!entering} onDart={enter} />
      </BoardView>
      {settings && (
        <Sheet title={t('play.settings')} onClose={() => { setSettings(false); }}>
          {extra}
          <EndButton disabled={!alive} onEnd={() => { send({ do: 'quit' }); }} />
        </Sheet>
      )}
      {over && alive && correcting === null && game.winner !== null && (
        <WinOverlay
          game={game}
          winner={game.winner}
          onRematch={() => { send({ do: 'rematch' }); }}
          onUndo={() => { send({ do: 'undo' }); }}
          onQuit={() => { send({ do: 'quit' }); }}
        />
      )}
    </main>
  );
}
