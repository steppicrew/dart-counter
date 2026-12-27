import { clsx } from 'clsx';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CameraError } from '../../camera/camera.ts';
import type { GameState } from '../../game/games.ts';
import type { ThrownDart } from '../../game/x01.ts';
import type { Command, SharedGame } from '../../protocol/messages.ts';
import { Board } from '../board/Board.tsx';
import { derive } from '../gameStore.ts';
import { Scoreboard, TurnView } from '../Score.tsx';
import { CameraBar } from './CameraBar.tsx';
import { useTurn } from '../useTurn.ts';
import { WinOverlay } from '../WinOverlay.tsx';
import './DisplayScreen.scss';

const MISS: ThrownDart = { segment: 0, multiplier: 0 };

interface Props {
  /** Null while no game is running, undefined until the host has said so. */
  shared: SharedGame | null | undefined;
  alive: boolean;
  error: CameraError | null;
  /** `n` is the number of darts shown when it was tapped. */
  onCommand: (n: number, command: Command) => void;
  onRelink: () => void;
  onLeave: () => void;
}

/**
 * A tablet as scoreboard for the main phone. It keeps no game of its own: every tap goes
 * to the main phone, and what is shown always comes from there.
 */
export function DisplayScreen({ shared, ...props }: Props) {
  const { t } = useTranslation();
  const derived = useMemo(() => (shared ? derive(shared.config, shared.darts) : null), [shared]);
  if (shared && derived?.game) return <DisplayGame {...props} shared={shared} game={derived.game} checkout={derived.checkout} />;
  return (
    <main className="display is-idle">
      {props.alive ? <p role="status">{shared === null && t('display.noGame')}</p> : <Lost {...props} />}
      <LeaveButton onLeave={props.onLeave} />
    </main>
  );
}

function DisplayGame({ shared, game, checkout, alive, error, onCommand, onRelink, onLeave }: Omit<Props, 'shared'> & {
  shared: SharedGame;
  game: GameState;
  checkout: ReturnType<typeof derive>['checkout'];
}) {
  const { t } = useTranslation();
  const { darts, waiting, watched, cameras } = shared;
  const { correcting, setCorrecting, markers } = useTurn(game, darts);
  const [byHand, setByHand] = useState(false);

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
    <main className="display">
      <div className="display-score">
        {!alive && <Lost error={error} onRelink={onRelink} />}
        {cameras.filter((c) => c.state !== 'ok').map(({ name, state }) => (
          <p key={name} className="play-alert" role="alert">{t(state === 'lost' ? 'link.lostCamera' : 'play.cameraBlind', { name })}</p>
        ))}
        <CameraBar cameras={cameras} />
        <Scoreboard game={game} />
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
          <LeaveButton onLeave={onLeave} />
        </div>
      </div>
      <Board markers={markers} disabled={false} locked={!entering} onDart={enter} />
      {over && alive && correcting === null && game.winner !== null && (
        <WinOverlay game={game} winner={game.winner} onRematch={() => { send({ do: 'rematch' }); }} onUndo={() => { send({ do: 'undo' }); }} />
      )}
    </main>
  );
}

function Lost({ error, onRelink }: Pick<Props, 'error' | 'onRelink'>) {
  const { t } = useTranslation();
  return (
    <div className="display-lost" role="alert">
      <p>{t('display.lost')}</p>
      {error && <p>{t(`camera.error.${error}`)}</p>}
      <button type="button" onClick={onRelink}>{t('display.relink')}</button>
    </div>
  );
}

/** Asks once more, because coming back means scanning both codes again. */
function LeaveButton({ onLeave }: Pick<Props, 'onLeave'>) {
  const { t } = useTranslation();
  const [sure, setSure] = useState(false);
  return (
    <button
      type="button"
      className={clsx(sure && 'danger')}
      onClick={() => {
        if (sure) onLeave();
        else setSure(true);
      }}
      onBlur={() => { setSure(false); }}
    >
      {t(sure ? 'play.confirmEnd' : 'display.leave')}
    </button>
  );
}
