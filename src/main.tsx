import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import './i18n/i18n.ts';
import './app/global.scss';
import { openDiary } from './storage/diary.ts';

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing from index.html');

void openDiary();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
