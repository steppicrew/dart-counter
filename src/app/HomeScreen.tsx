import { useLayoutEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HistoryScreen } from './HistoryScreen.tsx';
import { HOME_TABS, useHomeStore, type HomeTab } from './homeStore.ts';
import { ModesScreen } from './ModesScreen.tsx';
import { PlayersScreen } from './PlayersScreen.tsx';
import { SettingsScreen } from './SettingsScreen.tsx';
import { SetupScreen } from './SetupScreen.tsx';
import './HomeScreen.scss';

/** The next game and all around it, the last step of the wizard: one screen per tile of the bar at the bottom. */
export function HomeScreen({ onRole }: { onRole: () => void }) {
  const tab = useHomeStore((s) => s.tab);
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [tab]);
  return (
    <>
      {tab === 'play' && <SetupScreen onRole={onRole} />}
      {tab === 'modes' && <ModesScreen />}
      {tab === 'history' && <HistoryScreen />}
      {tab === 'players' && <PlayersScreen />}
      {tab === 'settings' && <SettingsScreen />}
      <TabBar />
    </>
  );
}

function TabBar() {
  const { t } = useTranslation();
  const { tab, setTab } = useHomeStore();
  return (
    <nav className="tab-bar" aria-label={t('home.menu')}>
      {HOME_TABS.map((name) => (
        <button key={name} type="button" aria-current={tab === name ? 'page' : undefined} onClick={() => { setTab(name); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>
          <span>{t(`home.tabs.${name}`)}</span>
        </button>
      ))}
    </nav>
  );
}

const ICONS: Record<HomeTab, ReactNode> = {
  // A board
  play: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  // Four tiles
  modes: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>,
  // A clock
  history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  // Two people
  players: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.1.9 3.5 2.8 3.5 5.4" /></>,
  // Sliders
  settings: <><path d="M3 7h9M18 7h3M3 17h3M12 17h9" /><circle cx="15" cy="7" r="3" /><circle cx="9" cy="17" r="3" /></>,
};
