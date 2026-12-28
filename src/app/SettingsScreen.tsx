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
import { ThemePicker } from './ThemePicker.tsx';
import './link/link.scss';
import './setup.scss';

/**
 * Everything about this device. With `onBack` it was opened from the wizard's first step, where the
 * role is still to be chosen; without, it is a tile of the start screen.
 */
export function SettingsScreen({ onBack }: { onBack?: () => void }) {
  const { t } = useTranslation();
  const mode = useGameStore((s) => s.setup.mode ?? 'simple');
  const ownName = useHostStore((s) => s.ownName);
  return (
    <main className="setup">
      <h1>{t('home.tabs.settings')}</h1>
      {!onBack && <RoleChoice />}
      {/* The list has the device's name too. */}
      {onBack || mode === 'simple' ? <DeviceName name={ownName} onRename={renameOwn} /> : <CameraList />}
      <LanguagePicker />
      <ThemePicker />
      <SubscriptionLine />
      <ShareLog />
      <a className="setup-privacy" href={privacyUrl()} target="_blank" rel="noreferrer">{t('setup.privacy')}</a>
      {onBack && <button type="button" onClick={onBack}>{t('wizard.back')}</button>}
    </main>
  );
}
