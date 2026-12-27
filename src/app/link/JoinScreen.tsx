import { clsx } from 'clsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepAwake } from '../../camera/camera.ts';
import { deviceId, readDeviceName, saveDeviceName } from '../../storage/device.ts';
import { compact, note } from '../../storage/diary.ts';
import { splitView, ViewJoiner, type CameraControl, type CameraView } from '../../protocol/control.ts';
import type { CameraState, CameraStatus, Role, SharedGame } from '../../protocol/messages.ts';
import { useSubscription } from '../../subscription/subscriptionStore.ts';
import { Peer } from '../../transport/peer.ts';
import type { Signal } from '../../transport/signal.ts';
import { useBack } from '../back.ts';
import { CameraPanel } from '../camera/CameraPanel.tsx';
import { EndButton } from '../EndButton.tsx';
import { DarkScreen } from '../DarkScreen.tsx';
import { DisplayScreen } from './DisplayScreen.tsx';
import { DeviceName } from './DeviceName.tsx';
import { QrCode } from './QrCode.tsx';
import { QrScanner } from './QrScanner.tsx';
import { Sheet } from '../Sheet.tsx';
import { ShareLog } from '../ShareLog.tsx';
import { useCameraStream } from './useCameraStream.ts';
import './link.scss';

type Step = 'start' | 'scan' | 'answer' | 'linked' | 'failed';

/**
 * This device as a camera or a second screen ("display") for the controller or master camera.
 * `offer` and `invitedAs` are set when it was opened by the host's QR code.
 */
export function JoinScreen({ offer, invitedAs, onLeave }: { offer: Signal | null; invitedAs: Role | null; onLeave: () => void }) {
  const { t } = useTranslation();
  const { stream, error, open, close } = useCameraStream();
  /** Null until a code says it. */
  const [role, setRole] = useState(invitedAs);
  /** For a display: undefined until the host has sent it. */
  const [game, setGame] = useState<SharedGame | null | undefined>();
  const [step, setStep] = useState<Step>('start');
  const [code, setCode] = useState('');
  const [alive, setAlive] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [clears, setClears] = useState(0);
  /** The camera is running: its picture fills the screen. */
  const [live, setLive] = useState(false);
  const [name, setName] = useState(readDeviceName);
  /** The camera sees the board and somebody else looks after it: the screen may go dark. */
  const [controlled, setControlled] = useState(false);
  const [blind, setBlind] = useState(false);
  const [settings, setSettings] = useState(false);
  const [tools, setTools] = useState<HTMLElement | null>(null);
  /** For a display: the cameras it can look after, and what they saw last. */
  const [cameras, setCameras] = useState<CameraStatus[]>([]);
  const [views, setViews] = useState<Record<number, CameraView>>({});
  const controlRef = useRef<((c: CameraControl) => void) | null>(null);
  const viewId = useRef(0);
  const peerRef = useRef<Peer | null>(null);
  const stateRef = useRef<CameraState>('off');
  const joining = useRef(false);

  useEffect(() => {
    const letSleep = keepAwake();
    return () => {
      letSleep();
      peerRef.current?.close();
    };
  }, []);

  const join = async (signal: Signal, as: Role) => {
    if (joining.current || signal.kind !== 'offer') return;
    joining.current = true;
    setRole(as);
    const joiners = new Map<number, ViewJoiner>();
    try {
      peerRef.current?.close();
      const { peer, code: answer } = await Peer.join(signal, {
        onMessage: (msg) => {
          if (msg.type === 'turn') setWaiting(msg.waiting);
          else if (msg.type === 'controlled') setControlled(msg.on);
          else if (msg.type === 'cleared') setClears((n) => n + 1);
          else if (msg.type === 'game') setGame(msg.game);
          else if (msg.type === 'control') controlRef.current?.(msg.control);
          else if (msg.type === 'cameras') setCameras(msg.cameras);
          else if (msg.type === 'view') {
            const { camera } = msg;
            const joiner = joiners.get(camera) ?? new ViewJoiner();
            joiners.set(camera, joiner);
            const view = joiner.add(msg);
            if (view) setViews((all) => ({ ...all, [camera]: view }));
          }
        },
        onTrace: (what, data) => {
          note('own', what, data);
        },
        onAlive: (now) => {
          setAlive(now);
          note('own', now ? 'connected to host' : 'lost host');
          if (!now) return;
          peer.send({ v: 1, type: 'device', id: deviceId(), name: readDeviceName() });
          // The host may have missed changes while the connection was down.
          if (as === 'camera') peer.send({ v: 1, type: 'state', state: stateRef.current });
          close();
          setStep('linked');
        },
      });
      peerRef.current = peer;
      setCode(answer);
      setStep('answer');
    } catch {
      setStep('failed');
    } finally {
      joining.current = false;
    }
  };

  // One subscription is enough for all devices, wherever it is.
  const unlocks = useSubscription((s) => s.own);
  useEffect(() => {
    if (alive && unlocks) peerRef.current?.send({ v: 1, type: 'unlock' });
  }, [alive, unlocks]);

  const start = async (signal: Signal | null) => {
    // Before joining: see Peer for why the camera must be on.
    // A display can do without: a laptop may have none, and often it works all the same.
    if (!stream && !(await open()) && !(signal && role === 'display')) return;
    if (signal) await join(signal, role ?? 'camera');
    else setStep('scan');
  };

  /** Into this phone's log and the host's, so that either tells what this camera saw. */
  const onLog = useCallback((what: string, data: object) => {
    note('own', what, data);
    peerRef.current?.send({ v: 1, type: 'log', what, data: compact(data) });
  }, []);
  const onState = useCallback((state: CameraState) => {
    note('own', 'state', { state });
    setBlind(state === 'noBoard');
    setLive(state !== 'off' && state !== 'align');
    stateRef.current = state;
    peerRef.current?.send({ v: 1, type: 'state', state });
  }, []);

  const rename = (text: string) => {
    const now = saveDeviceName(text);
    setName(now);
    peerRef.current?.send({ v: 1, type: 'device', id: deviceId(), name: now });
  };
  const listen = useCallback((onControl: (c: CameraControl) => void) => {
    controlRef.current = onControl;
    return () => { controlRef.current = null; };
  }, []);
  const onView = useCallback((view: CameraView) => {
    // The host knows which camera this is.
    for (const part of splitView(view, ++viewId.current)) peerRef.current?.send({ v: 1, type: 'view', camera: 0, ...part });
  }, []);

  const display = role === 'display';
  // Once connected, leaving means scanning both codes again: only from the settings, which ask first.
  useBack(() => { if (step === 'linked') setSettings(true); else onLeave(); }, !(display && step === 'linked'));
  if (display && step === 'linked') {
    return (
      <DisplayScreen
        shared={game}
        cameras={cameras}
        views={views}
        onControl={(camera, control) => peerRef.current?.send({ v: 1, type: 'control', camera, control })}
        alive={alive}
        error={error}
        onCommand={(n, command) => peerRef.current?.send({ v: 1, type: 'command', n, command })}
        onRelink={() => void start(null)}
        onLeave={onLeave}
      />
    );
  }

  return (
    <main className={clsx('join', live && 'is-live')}>
      {!live && <h1>{t(display ? 'join.displayTitle' : 'join.title')}</h1>}
      {step === 'start' && (
        <>
          <p>{t(display ? 'join.displayIntro' : 'join.intro')}</p>
          <p>{t('link.network')}</p>
          {!offer && <p>{t('join.where')}</p>}
          <DeviceName name={name} onRename={rename} />
          <button type="button" className="primary" onClick={() => void start(offer)}>
            {t(offer ? 'join.allow' : 'join.scan')}
          </button>
        </>
      )}
      {step === 'scan' && stream && (
        <>
          <p>{t('join.scanHint')}</p>
          <QrScanner stream={stream} onSignal={(s, as) => void join(s, as ?? 'camera')} />
        </>
      )}
      {step === 'answer' && (
        <>
          <p>{t('join.showAnswer')}</p>
          <QrCode text={code} label={t('link.qr')} />
          <p>{t('join.again')}</p>
          <button type="button" onClick={() => { setStep('scan'); }}>{t('join.scanNew')}</button>
        </>
      )}
      {step === 'linked' && (
        <>
          <p role="status" className={alive ? 'link-ok' : 'camera-error'}>{t(alive ? 'join.connected' : 'join.lost')}</p>
          <CameraPanel
            autoStart
            waiting={waiting}
            clears={clears}
            tools={tools}
            listen={listen}
            onView={onView}
            onState={onState}
            onLog={onLog}
            onEvent={(event) => {
              note('own', 'report', event);
              peerRef.current?.send({ v: 1, type: 'event', event });
            }}
          />
        </>
      )}
      {(step === 'failed' || (step === 'linked' && !alive)) && (
        <>
          {step === 'failed' && <p className="camera-error" role="alert">{t('link.noNetwork')}</p>}
          <button type="button" className="primary" onClick={() => void start(null)}>{t('join.scan')}</button>
        </>
      )}
      {error && !(display && step === 'answer') && <p className="camera-error" role="alert">{t(`camera.error.${error}`)}</p>}
      <div className="join-actions">
        {live && (
          <button type="button" aria-haspopup="dialog" onClick={() => { setSettings(true); }}>{t('play.settings')}</button>
        )}
        {!live && <button type="button" onClick={onLeave}>{t('join.leave')}</button>}
      </div>
      <DarkScreen allowed={live && alive && controlled && !blind && !settings} />
      {settings && (
        <Sheet title={t('play.settings')} onClose={() => { setSettings(false); }}>
          <div ref={setTools} className="sheet-tools" />
          <DeviceName name={name} onRename={rename} />
          <ShareLog />
          <EndButton label={t('join.leave')} onEnd={onLeave} />
        </Sheet>
      )}
    </main>
  );
}
