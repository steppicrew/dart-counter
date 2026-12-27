import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { APP_NAME } from '../../i18n/i18n.ts';
import { privacyUrl } from '../../native/platform.ts';
import { useSubscription } from '../../subscription/subscriptionStore.ts';
import { useGameStore, type PlayMode } from '../gameStore.ts';
import { HomeScreen } from '../HomeScreen.tsx';
import { LanguagePicker } from '../LanguagePicker.tsx';
import { CameraList } from '../link/CameraList.tsx';
import { BoardView } from '../control/BoardView.tsx';
import { cameraStatus, controlCamera, listenToDisplays, useHostStore } from '../link/hostStore.ts';
import { Paywall } from '../subscription/Paywall.tsx';
import { SubscriptionLine } from '../subscription/SubscriptionLine.tsx';
import { go, useWizard, type Step } from './step.ts';
import '../setup.scss';
import './wizard.scss';

const FIRST_STEP: Record<PlayMode, Step> = { simple: 'game', controller: 'devices', master: 'phone' };
const MODES: PlayMode[] = ['simple', 'controller', 'master'];

export function WizardScreen({ onJoin }: { onJoin: () => void }) {
  const { t } = useTranslation();
  const step = useWizard((s) => s.step);
  const setup = useGameStore((s) => s.setup);
  const { setSetup } = useGameStore.getState();
  const locked = useSubscription((s) => !s.unlocked);
  /** Where the user was heading when the subscription came up. */
  const [offer, setOffer] = useState<PlayMode | null>(null);
  const views = useHostStore((h) => h.views);
  const devices = useHostStore(useShallow(({ ownName, ownState, ownReady, cameras, displays }) => ({ ownName, ownState, ownReady, cameras, displays })));
  const linked = cameraStatus(devices);

  // A second screen may begin the game, whatever this screen shows.
  useEffect(() => listenToDisplays((command) => {
    if (command.do === 'start') useGameStore.getState().start(command.config);
  }), []);

  const choose = (chosen: PlayMode) => {
    setSetup({ mode: chosen });
    go(FIRST_STEP[chosen]);
  };

  if (step === 'phone') {
    return (
      <Page title={t('wizard.phone.title')} onBack={() => { go('what'); }} onNext={() => { go('game'); }}>
        <ol className="wizard-steps">
          <li>{t('wizard.phone.place')}</li>
          <li>{t('wizard.phone.light')}</li>
          <li>{t('wizard.phone.auto')}</li>
        </ol>
        <h2>{t('wizard.phone.more')}</h2>
        <p className="setup-tagline">{t('wizard.phone.moreText')}</p>
        <CameraList screens={false} />
      </Page>
    );
  }
  if (step === 'devices') {
    return (
      <Page title={t('wizard.devices.title')} onBack={() => { go('what'); }} onNext={() => { go('game'); }}>
        <ol className="wizard-steps">
          <li>{t('link.network')}</li>
          <li>{t('wizard.devices.open')}</li>
          <li>{t('wizard.devices.order')}</li>
          <li>{t('link.placement')}</li>
        </ol>
        <CameraList screens={false} />
        <BoardView cameras={linked} views={views} markers={[]} forceBoard={false} onControl={controlCamera}>
          {linked.length > 0 && <p>{t('control.pick')}</p>}
        </BoardView>
      </Page>
    );
  }
  if (step === 'game') return <HomeScreen onRole={() => { go('what'); }} />;
  return (
    <main className="setup">
      <header className="setup-header">
        <h1>{APP_NAME}</h1>
        <LanguagePicker />
      </header>
      <p className="setup-tagline">{t('app.tagline')}</p>

      <h2>{t('wizard.question')}</h2>
      {MODES.map((m) => (
        <Card
          key={m}
          title={t(`wizard.${m}.title`)}
          text={t(`wizard.${m}.text`)}
          last={setup.mode === m}
          onClick={() => {
            // A controller asks for the subscription once a camera is connected to it.
            if (m === 'master' && locked) setOffer(m);
            else choose(m);
          }}
        />
      ))}
      <Card title={t('wizard.camera.title')} text={t('wizard.camera.text')} onClick={onJoin} />

      <SubscriptionLine />
      <a className="setup-privacy" href={privacyUrl()} target="_blank" rel="noreferrer">{t('setup.privacy')}</a>
      {offer && <Paywall onClose={() => {
        setOffer(null);
        if (useSubscription.getState().unlocked) choose(offer);
      }} />}
    </main>
  );
}

function Card({ title, text, last = false, onClick }: { title: string; text: string; last?: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="wizard-card" onClick={onClick}>
      <strong>{title}</strong>
      {last && <em>{t('wizard.last')}</em>}
      <span>{text}</span>
    </button>
  );
}

function Page({ title, onBack, onNext, children }: { title: string; onBack: () => void; onNext?: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main className="setup">
      <h1>{title}</h1>
      {children}
      {onNext && <button type="button" className="primary" onClick={onNext}>{t('link.next')}</button>}
      <button type="button" onClick={onBack}>{t('wizard.back')}</button>
    </main>
  );
}
