import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import type { Role } from '../../protocol/messages.ts';
import { namesOf, unlink, useHostStore } from './hostStore.ts';
import { PairDialog } from './PairDialog.tsx';
import './link.scss';

/** Stays until the device is back, is paired again, or the players go on without it. */
export function LostDevices() {
  const { t } = useTranslation();
  const state = useHostStore(useShallow(({ ownName, cameras, displays }) => ({ ownName, cameras, displays })));
  const [again, setAgain] = useState<{ id: string; role: Role } | null>(null);
  const names = namesOf(state, t('link.unnamed'));
  const lost = [
    ...state.cameras.filter((c) => !c.alive).map(({ id }) => ({ id, role: 'camera' as const })),
    ...state.displays.filter((d) => !d.alive).map(({ id }) => ({ id, role: 'display' as const })),
  ];
  return (
    <>
      {lost.map(({ id, role }) => (
        <div key={id} className="play-alert lost-device" role="alert">
          <span>{t(role === 'camera' ? 'link.lostCamera' : 'link.lostDisplay', { name: names[id] ?? '' })}</span>
          <button type="button" onClick={() => { setAgain({ id, role }); }}>{t('link.relink')}</button>
          <button type="button" onClick={() => { unlink(id); }}>{t('link.goOn')}</button>
        </div>
      ))}
      {again && createPortal(
        <PairDialog
          role={again.role}
          onConnected={() => { unlink(again.id); }}
          onClose={() => { setAgain(null); }}
        />,
        document.body,
      )}
    </>
  );
}
