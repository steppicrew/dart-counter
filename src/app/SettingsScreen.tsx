import { useTranslation } from 'react-i18next';
import { LanguagePicker } from './LanguagePicker.tsx';
import { DeviceName } from './link/DeviceName.tsx';
import { renameOwn, useHostStore } from './link/hostStore.ts';
import { privacyUrl } from '../native/platform.ts';
import { ShareLog } from './ShareLog.tsx';
import { SubscriptionLine } from './subscription/SubscriptionLine.tsx';
import './link/link.scss';
import './SetupScreen.scss';

export function SettingsScreen() {
  const { t } = useTranslation();
  const ownName = useHostStore((s) => s.ownName);
  return (
    <main className="setup">
      <h1>{t('home.tabs.settings')}</h1>
      <LanguagePicker />
      <DeviceName name={ownName} onRename={renameOwn} />
      <ShareLog />
      <SubscriptionLine />
      <a className="setup-privacy" href={privacyUrl()} target="_blank" rel="noreferrer">{t('setup.privacy')}</a>
    </main>
  );
}
