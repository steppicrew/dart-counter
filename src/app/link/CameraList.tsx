import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { DeviceName } from './DeviceName.tsx';
import { namesOf, renameOwn, unlink, useHostStore } from './hostStore.ts';
import type { Role } from '../../protocol/messages.ts';
import { LockNotice } from '../subscription/LockNotice.tsx';
import { PairDialog } from './PairDialog.tsx';
import './link.scss';

/** The cameras and second screens linked to this phone, and the way to add another. `screens`: also screens. */
export function CameraList({ screens = true }: { screens?: boolean }) {
  const { t } = useTranslation();
  const { ownName, cameras, displays } = useHostStore(useShallow((s) => ({ ownName: s.ownName, cameras: s.cameras, displays: s.displays })));
  const names = namesOf({ ownName, cameras, displays }, t('link.unnamed'));
  const [pairing, setPairing] = useState<Role | null>(null);
  return (
    <section className="camera-list">
      {/* Connecting is free: the device with the subscription may be the one that is connected. */}
      <LockNotice />
      <DeviceName name={ownName} onRename={renameOwn} />
      {cameras.map((c) => {
        const status = c.alive ? c.state : 'lost';
        return (
          <div key={c.id} className="camera-list-row">
            <span>{names[c.id]}</span>
            <span className={`camera-status is-${status}`}>{t(`link.state.${status}`)}</span>
            <button
              type="button"
              className="icon-button"
              aria-label={t('link.remove', { name: names[c.id] ?? '' })}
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
          <span>{names[d.id]}</span>
          <span className={d.alive ? 'camera-status' : 'camera-status is-lost'}>{t(d.alive ? 'link.displayOn' : 'link.state.lost')}</span>
          <button type="button" className="icon-button" aria-label={t('link.remove', { name: names[d.id] ?? '' })} onClick={() => { unlink(d.id); }}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => { setPairing('camera'); }}>{t('link.add')}</button>
      {screens && <button type="button" onClick={() => { setPairing('display'); }}>{t('link.addDisplay')}</button>}
      {/* On top of the page: beside the live picture, the buttons after it would lie over the dialog. */}
      {pairing && createPortal(
        <PairDialog role={pairing} onClose={() => { setPairing(null); }} />,
        document.body,
      )}
    </section>
  );
}
