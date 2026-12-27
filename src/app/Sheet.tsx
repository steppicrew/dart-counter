import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useBack } from './back.ts';
import './Sheet.scss';

/** What is rarely needed, on top of the page until it is closed. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  useBack(onClose);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); };
  }, []);
  return createPortal(
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="sheet-behind" aria-label={t('play.close')} tabIndex={-1} onClick={onClose} />
      <div className="sheet-body">
        <header>
          <h2>{title}</h2>
          <button ref={closeRef} type="button" className="icon-button" aria-label={t('play.close')} onClick={onClose}>✕</button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
