import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Paywall } from './Paywall.tsx';

/** In place of the camera while it isn't unlocked. */
export function LockedCamera() {
  const { t } = useTranslation();
  const [offer, setOffer] = useState(false);
  return (
    <section className="camera is-off">
      <button type="button" className="primary" onClick={() => { setOffer(true); }}>{t('camera.start')}</button>
      {offer && createPortal(<Paywall onClose={() => { setOffer(false); }} />, document.body)}
    </section>
  );
}
