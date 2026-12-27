import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { isNative } from '../../native/platform.ts';
import { manageSubscription, useSubscription } from '../../subscription/subscriptionStore.ts';
import { Paywall } from './Paywall.tsx';

/** On the first screen: the offer, or what this device has and, in the Android app, the way to cancel. */
export function SubscriptionLine() {
  const { t, i18n } = useTranslation();
  const { own, pass } = useSubscription();
  const [offer, setOffer] = useState(false);
  if (pass) {
    // Noon, or the time zone may turn it into the day before.
    const until = pass.until && new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(`${pass.until}T12:00`));
    return <p className="setup-tagline">{until ? t('subscription.passUntil', { name: pass.name, until }) : t('subscription.passFor', { name: pass.name })}</p>;
  }
  if (own && !isNative) return null;
  return (
    <>
      <button type="button" onClick={() => { if (own) manageSubscription(); else setOffer(true); }}>
        {t(own ? 'subscription.manage' : 'subscription.title')}
      </button>
      {offer && createPortal(<Paywall onClose={() => { setOffer(false); }} />, document.body)}
    </>
  );
}
