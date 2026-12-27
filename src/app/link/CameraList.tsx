import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { unlink, useHostStore } from './hostStore.ts';
import type { Role } from '../../protocol/messages.ts';
import { PairDialog } from './PairDialog.tsx';
import './link.scss';

/** The cameras and displays linked to this phone, and the way to add another. */
export function CameraList() {
  const { t } = useTranslation();
  const cameras = useHostStore((s) => s.cameras);
  const displays = useHostStore((s) => s.displays);
  const [pairing, setPairing] = useState<Role | null>(null);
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
                unlink(c.id);
              }}
            >
              ✕
            </button>
          </div>
        );
      })}
      {displays.map((d) => (
        <div key={d.id} className="camera-list-row">
          <span>{t('link.displayN', { n: d.n })}</span>
          <span className={d.alive ? 'camera-status' : 'camera-status is-lost'}>{t(d.alive ? 'link.displayOn' : 'link.state.lost')}</span>
          <button type="button" className="icon-button" aria-label={t('link.removeDisplay', { n: d.n })} onClick={() => { unlink(d.id); }}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => { setPairing('camera'); }}>{t('link.add')}</button>
      <button type="button" onClick={() => { setPairing('display'); }}>{t('link.addDisplay')}</button>
      {/* On top of the page: beside the live picture, the buttons after it would lie over the dialog. */}
      {pairing && createPortal(<PairDialog role={pairing} onClose={() => { setPairing(null); }} />, document.body)}
    </section>
  );
}
