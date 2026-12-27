import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Role } from '../../protocol/messages.ts';
import { appUrl } from '../../native/platform.ts';
import { joinUrl, type Networks, type Signal } from '../../transport/signal.ts';
import { useBack } from '../back.ts';
import { acceptAnswer, cancelInvite, invite, pendingNetworks } from './hostStore.ts';
import { QrCode } from './QrCode.tsx';
import { QrScanner } from './QrScanner.tsx';
import { useCameraStream } from './useCameraStream.ts';
import './link.scss';

type Step = 'intro' | 'show' | 'scan' | 'connecting' | 'failed';

/** After the answer was scanned, a connection on the same network takes a second or two. */
const CONNECT_MS = 20_000;

/** Host side: show the invitation, then scan the other device's answer. */
export function PairDialog({ role, onConnected, onClose }: { role: Role; onConnected?: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  useBack(onClose);
  const title = t(role === 'display' ? 'link.addDisplay' : 'link.add');
  const { stream, error, open } = useCameraStream();
  const [step, setStep] = useState<Step>('intro');
  const [code, setCode] = useState('');
  const [networks, setNetworks] = useState<Networks | 'none'>('unknown');
  const busy = useRef(false);

  useEffect(() => cancelInvite, []);

  useEffect(() => {
    if (step !== 'connecting') return;
    const timer = window.setTimeout(() => {
      setStep('failed');
    }, CONNECT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [step]);

  const start = async () => {
    // Before the invitation: see Peer for why the camera must be on.
    if (!stream && !(await open())) return;
    setNetworks('unknown');
    try {
      setCode(await invite(role, () => {
        onConnected?.();
        onClose();
      }));
      setStep('show');
    } catch {
      setNetworks('none');
      setStep('failed');
    }
  };

  const onSignal = async (signal: Signal) => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (await acceptAnswer(signal)) {
        // The camera stays on until the phones are connected: Safari may hide the phone's
        // addresses again without it.
        setNetworks(pendingNetworks());
        setStep('connecting');
      }
    } catch {
      setStep('failed');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className="link-dialog" role="dialog" aria-modal="true" aria-label={title}>
      <h2>{title}</h2>
      {step === 'intro' && (
        <>
          <p>{t('link.network')}</p>
          <p>{t(role === 'display' ? 'link.displayIntro' : 'link.placement')}</p>
          <button type="button" className="primary" onClick={() => void start()}>{t('link.next')}</button>
        </>
      )}
      {step === 'show' && (
        <>
          <p>{t('link.showOffer')}</p>
          <QrCode text={joinUrl(appUrl(), code, role)} label={t('link.qr')} />
          <button type="button" className="primary" onClick={() => { setStep('scan'); }}>{t('link.scanAnswer')}</button>
        </>
      )}
      {step === 'scan' && stream && (
        <>
          <p>{t('link.scanHint')}</p>
          <QrScanner stream={stream} onSignal={(s) => void onSignal(s)} />
          <button type="button" onClick={() => { setStep('show'); }}>{t('link.back')}</button>
        </>
      )}
      {step === 'connecting' && <p role="status">{t('link.connecting')}</p>}
      {step === 'failed' && (
        <>
          <p className="camera-error" role="alert">{t(networks === 'none' ? 'link.noNetwork' : networks === 'different' ? 'link.differentNetworks' : 'link.failed')}</p>
          <p>{t('link.tryHotspot')}</p>
          <button type="button" className="primary" onClick={() => void start()}>{t('link.retry')}</button>
        </>
      )}
      {error && <p className="camera-error" role="alert">{t(`camera.error.${error}`)}</p>}
      <button type="button" onClick={onClose}>{t('play.cancel')}</button>
    </div>
  );
}
