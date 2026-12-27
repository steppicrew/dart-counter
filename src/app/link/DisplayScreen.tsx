import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CameraError } from '../../camera/camera.ts';
import type { CameraControl, CameraView } from '../../protocol/control.ts';
import type { CameraStatus, Command, SharedGame } from '../../protocol/messages.ts';
import { BoardView } from '../control/BoardView.tsx';
import { GameControl } from '../control/GameControl.tsx';
import { EndButton } from '../EndButton.tsx';
import { GameForm } from '../GameForm.tsx';
import { DEFAULT_SETUP, derive } from '../gameStore.ts';

interface Props {
  /** Null while no game is running, undefined until the host has said so. */
  shared: SharedGame | null | undefined;
  cameras: CameraStatus[];
  views: Record<number, CameraView>;
  alive: boolean;
  error: CameraError | null;
  /** `n` is the number of darts shown when it was tapped. */
  onCommand: (n: number, command: Command) => void;
  onControl: (camera: number, control: CameraControl) => void;
  onRelink: () => void;
  onLeave: () => void;
}

/**
 * A second screen for a controller or a master camera: score, corrections and all cameras. It keeps
 * no game of its own: every tap goes to the host, and what is shown always comes from there.
 */
export function DisplayScreen({ shared, ...props }: Props) {
  const { t } = useTranslation();
  const derived = useMemo(() => (shared ? derive(shared.config, shared.darts) : null), [shared]);
  if (shared && derived?.game) return (
    <GameControl
      shared={shared}
      game={derived.game}
      checkout={derived.checkout}
      cameras={props.cameras}
      views={props.views}
      alive={props.alive}
      alert={!props.alive && <Lost {...props} />}
      extra={<EndButton label={t('display.leave')} onEnd={props.onLeave} />}
      onCommand={props.onCommand}
      onControl={props.onControl}
    />
  );
  return <NewGame {...props} ready={shared === null} />;
}

function NewGame({ ready, cameras, views, alive, error, onCommand, onControl, onRelink, onLeave }: Omit<Props, 'shared'> & { ready: boolean }) {
  const { t } = useTranslation();
  const [setup, setSetup] = useState(DEFAULT_SETUP);
  return (
    <main className="setup">
      {!alive && <Lost error={error} onRelink={onRelink} />}
      <h1>{t('setup.title')}</h1>
      <GameForm
        setup={setup}
        disabled={!alive || !ready}
        onChange={(patch) => { setSetup((s) => ({ ...s, ...patch })); }}
        onStart={(config) => { onCommand(0, { do: 'start', config }); }}
      />
      {cameras.length > 0 && <h2>{t('control.cameras')}</h2>}
      <BoardView cameras={cameras} views={views} markers={[]} forceBoard={!alive} onControl={onControl}>
        {cameras.length > 0 && <p>{t('control.pick')}</p>}
      </BoardView>
      <EndButton label={t('display.leave')} onEnd={onLeave} />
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
