import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useSubscription } from '../../subscription/subscriptionStore.ts';
import { Paywall } from './Paywall.tsx';
import './subscription.scss';

/** While no device of the group may score by camera: says so and leads to the ways to change it. */
export function LockNotice() {
  const { t } = useTranslation();
  const unlocked = useSubscription((s) => s.unlocked);
  const [offer, setOffer] = useState(false);
  if (unlocked) return null;
  return (
    <div className="lock-notice">
      <p>{t('subscription.locked')}</p>
      <button type="button" className="primary" onClick={() => { setOffer(true); }}>{t('subscription.unlock')}</button>
      {offer && createPortal(<Paywall onClose={() => { setOffer(false); }} />, document.body)}
    </div>
  );
}
