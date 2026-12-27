import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { removeCamera, useHostStore } from './hostStore.ts';
import { PairDialog } from './PairDialog.tsx';
import './link.scss';

/** The camera phones linked to this one, and the way to add another. */
export function CameraList() {
  const { t } = useTranslation();
  const cameras = useHostStore((s) => s.cameras);
  const [pairing, setPairing] = useState(false);
  return (
    <section className="camera-list">
      {cameras.map((c) => {
        const status = c.alive ? c.state : 'lost';
        return (
          <div key={c.id} className="camera-list-row">
            <span>{t('link.cameraN', { n: c.n })}</span>
            <span className={`camera-status is-${status}`}>{t(`link.state.${status}`)}</span>
            <button
              type="button"
              className="icon-button"
              aria-label={t('link.remove', { n: c.n })}
              onClick={() => {
                removeCamera(c.id);
              }}
            >
              ✕
            </button>
          </div>
        );
      })}
      <button type="button" onClick={() => { setPairing(true); }}>{t('link.add')}</button>
      {/* On top of the page: beside the live picture, the buttons after it would lie over the dialog. */}
      {pairing && createPortal(<PairDialog onClose={() => { setPairing(false); }} />, document.body)}
    </section>
  );
}
