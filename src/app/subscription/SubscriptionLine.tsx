import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { isNative } from '../../native/platform.ts';
import { manageSubscription, useSubscription } from '../../subscription/subscriptionStore.ts';
import { Paywall } from './Paywall.tsx';

/** On the setup screen of the Android app: the offer, or the way to cancel. */
export function SubscriptionLine() {
  const { t } = useTranslation();
  const unlocked = useSubscription((s) => s.unlocked);
  const [offer, setOffer] = useState(false);
  if (!isNative) return null;
  return (
    <>
      <button type="button" onClick={() => { if (unlocked) manageSubscription(); else setOffer(true); }}>
        {t(unlocked ? 'subscription.manage' : 'subscription.title')}
      </button>
      {offer && createPortal(<Paywall onClose={() => { setOffer(false); }} />, document.body)}
    </>
  );
}
