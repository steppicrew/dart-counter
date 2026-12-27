import { clsx } from 'clsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepAwake } from '../../camera/camera.ts';
import { compact, note } from '../../storage/diary.ts';
import type { CameraState } from '../../protocol/messages.ts';
import { Peer } from '../../transport/peer.ts';
import type { Signal } from '../../transport/signal.ts';
import { CameraPanel } from '../camera/CameraPanel.tsx';
import { QrCode } from './QrCode.tsx';
import { QrScanner } from './QrScanner.tsx';
import { ShareLog } from '../ShareLog.tsx';
import { useCameraStream } from './useCameraStream.ts';
import './link.scss';

type Step = 'start' | 'scan' | 'answer' | 'linked' | 'failed';

/** This phone as a camera for another one. `offer` is set when it was opened by the host's QR code. */
export function JoinScreen({ offer, onLeave }: { offer: Signal | null; onLeave: () => void }) {
  const { t } = useTranslation();
  const { stream, error, open, close } = useCameraStream();
  const [step, setStep] = useState<Step>('start');
  const [code, setCode] = useState('');
  const [alive, setAlive] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [clears, setClears] = useState(0);
  /** The camera is running: its picture fills the screen. */
  const [live, setLive] = useState(false);
  const [more, setMore] = useState(false);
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

  const join = async (signal: Signal) => {
    if (joining.current || signal.kind !== 'offer') return;
    joining.current = true;
    try {
      peerRef.current?.close();
      const { peer, code: answer } = await Peer.join(signal, {
        onMessage: (msg) => {
          if (msg.type === 'turn') setWaiting(msg.waiting);
          else if (msg.type === 'cleared') setClears((n) => n + 1);
        },
        onTrace: (what, data) => {
          note('own', what, data);
        },
        onAlive: (now) => {
          setAlive(now);
          note('own', now ? 'connected to host' : 'lost host');
          if (!now) return;
          // The host may have missed changes while the connection was down.
          peer.send({ v: 1, type: 'state', state: stateRef.current });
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

  const start = async (signal: Signal | null) => {
    // Before joining: see Peer for why the camera must be on.
    if (!stream && !(await open())) return;
    if (signal) await join(signal);
    else setStep('scan');
  };

  /** Into this phone's log and the host's, so that either tells what this camera saw. */
  const onLog = useCallback((what: string, data: object) => {
    note('own', what, data);
    peerRef.current?.send({ v: 1, type: 'log', what, data: compact(data) });
  }, []);
  const onState = useCallback((state: CameraState) => {
    note('own', 'state', { state });
    setLive(state !== 'off' && state !== 'align');
    stateRef.current = state;
    peerRef.current?.send({ v: 1, type: 'state', state });
  }, []);

  return (
    <main className={clsx('join', live && 'is-live')}>
      {!live && <h1>{t('join.title')}</h1>}
      {step === 'start' && (
        <>
          <p>{t('join.intro')}</p>
          <button type="button" className="primary" onClick={() => void start(offer)}>
            {t(offer ? 'join.allow' : 'join.scan')}
          </button>
        </>
      )}
      {step === 'scan' && stream && (
        <>
          <p>{t('join.scanHint')}</p>
          <QrScanner stream={stream} onSignal={(s) => void join(s)} />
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
            tools={more || !live}
            onState={onState}
            onLog={onLog}
            onEvent={(event) => {
              note('own', 'report', event);
              peerRef.current?.send({ v: 1, type: 'event', event });
            }}
          />
          {(more || !live) && <ShareLog />}
        </>
      )}
      {(step === 'failed' || (step === 'linked' && !alive)) && (
        <>
          {step === 'failed' && <p className="camera-error" role="alert">{t('link.noNetwork')}</p>}
          <button type="button" className="primary" onClick={() => void start(null)}>{t('join.scan')}</button>
        </>
      )}
      {error && <p className="camera-error" role="alert">{t(`camera.error.${error}`)}</p>}
      <div className="join-actions">
        {live && (
          <button type="button" aria-expanded={more} onClick={() => { setMore(!more); }}>{t(more ? 'play.less' : 'play.more')}</button>
        )}
        <button type="button" onClick={onLeave}>{t('join.leave')}</button>
      </div>
    </main>
  );
}
