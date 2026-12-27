import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { dimScreen } from '../native/screen.ts';
import './DarkScreen.scss';

const IDLE_MS = 20_000;

/**
 * Black instead of the camera's picture, while a controller or second screen shows everything: it saves a lot of
 * energy on most phones. The screen can't be switched off, because then the camera would stop too.
 */
export function DarkScreen({ allowed }: { allowed: boolean }) {
  const { t } = useTranslation();
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let timer = window.setTimeout(() => { setIdle(true); }, IDLE_MS);
    const touched = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { setIdle(true); }, IDLE_MS);
    };
    window.addEventListener('pointerdown', touched);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', touched);
      setIdle(false);
    };
  }, [allowed]);

  const dark = allowed && idle;
  useEffect(() => (dark ? dimScreen() : undefined), [dark]);

  if (!dark) return null;
  // Outside the live screen, whose styles would put it among the other buttons.
  return createPortal(
    <button type="button" className="dark-screen" onClick={() => { setIdle(false); }}>
      <span>{t('camera.dark')}</span>
    </button>,
    document.body,
  );
}
