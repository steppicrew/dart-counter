import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import './i18n/i18n.ts';
import './app/global.scss';
import { openDiary } from './storage/diary.ts';
import { useHistoryStore } from './app/historyStore.ts';
import { startTheme } from './app/themeStore.ts';
import { startSubscription } from './subscription/subscriptionStore.ts';

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing from index.html');

void openDiary();
void useHistoryStore.getState().load();
startSubscription();
startTheme();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
