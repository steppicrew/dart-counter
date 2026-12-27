import { useTranslation } from 'react-i18next';
import { LanguagePicker } from './LanguagePicker.tsx';
import { DeviceName } from './link/DeviceName.tsx';
import { renameOwn, useHostStore } from './link/hostStore.ts';
import { ShareLog } from './ShareLog.tsx';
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
    </main>
  );
}
