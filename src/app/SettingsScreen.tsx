import { useTranslation } from 'react-i18next';
import { LanguagePicker } from './LanguagePicker.tsx';
import { useGameStore } from './gameStore.ts';
import { CameraList } from './link/CameraList.tsx';
import { RoleChoice } from './RoleChoice.tsx';
import { DeviceName } from './link/DeviceName.tsx';
import { renameOwn, useHostStore } from './link/hostStore.ts';
import { privacyUrl } from '../native/platform.ts';
import { ShareLog } from './ShareLog.tsx';
import { SubscriptionLine } from './subscription/SubscriptionLine.tsx';
import './link/link.scss';
import './setup.scss';

export function SettingsScreen() {
  const { t } = useTranslation();
  const mode = useGameStore((s) => s.setup.mode ?? 'simple');
  const ownName = useHostStore((s) => s.ownName);
  return (
    <main className="setup">
      <h1>{t('home.tabs.settings')}</h1>
      <LanguagePicker />
      <RoleChoice />
      {/* The list has the device's name too. */}
      {mode === 'simple' ? <DeviceName name={ownName} onRename={renameOwn} /> : <CameraList />}
      <ShareLog />
      <SubscriptionLine />
      <a className="setup-privacy" href={privacyUrl()} target="_blank" rel="noreferrer">{t('setup.privacy')}</a>
    </main>
  );
}
