import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parsePeriod, yearlySaving, type Plan } from '../../subscription/entitlement.ts';
import { refreshSubscription, subscribe, useSubscription, type BuyResult } from '../../subscription/subscriptionStore.ts';
import { useBack } from '../back.ts';
import { isNative } from '../../native/platform.ts';
import { PassForm } from './PassForm.tsx';
import './subscription.scss';

/** The offer for camera scoring. Closes itself once it is unlocked. */
export function Paywall({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  useBack(onClose);
  const { plans, checked, busy, pending } = useSubscription();
  const [chosen, setChosen] = useState<string | null>(null);
  const [result, setResult] = useState<BuyResult | null>(null);

  const plan = plans.find((p) => p.id === chosen) ?? plans.find((p) => p.period === 'P1Y') ?? plans[0];
  const saving = yearlySaving(plans);

  const buy = async (id: string) => {
    setResult(null);
    const status = await subscribe(id);
    if (useSubscription.getState().unlocked) onClose();
    else setResult(status);
  };

  return (
    <div className="paywall" role="dialog" aria-modal="true" aria-label={t('subscription.title')}>
      <h2>{t('subscription.title')}</h2>
      <p>{t('subscription.intro')}</p>
      <ul>
        <li>{t('subscription.feature.camera')}</li>
        <li>{t('subscription.feature.several')}</li>
        <li>{t('subscription.feature.offline')}</li>
      </ul>
      <p className="paywall-free">{t('subscription.free')}</p>

      <p>{t('subscription.oneIsEnough')}</p>

      {isNative ? (
        <>
          {plan && (
            <>
              <fieldset>
                <legend>{t('subscription.choose')}</legend>
                {plans.map((p) => (
                  <label key={p.id} className="paywall-plan">
                    <input type="radio" name="plan" checked={p.id === plan.id} onChange={() => { setChosen(p.id); }} />
                    <span>
                      <PlanPrice plan={p} />
                      {p.period === 'P1Y' && saving !== null && <small>{t('subscription.saving', { percent: saving })}</small>}
                    </span>
                  </label>
                ))}
              </fieldset>
              <button type="button" className="primary" disabled={busy || pending} onClick={() => void buy(plan.id)}>
                {t(plan.trial ? 'subscription.startTrial' : 'subscription.subscribe')}
              </button>
              <PlanTerms plan={plan} />
            </>
          )}
          {!plan && <p role="status">{t(checked ? 'subscription.unavailable' : 'subscription.loading')}</p>}

          {pending && <p role="status">{t('subscription.pending')}</p>}
          {result === 'error' && <p className="paywall-error" role="alert">{t('subscription.failed')}</p>}

          <button type="button" disabled={busy} onClick={() => {
            void refreshSubscription().then(() => {
              if (useSubscription.getState().unlocked) onClose();
            });
          }}>
            {t('subscription.restore')}
          </button>
        </>
      ) : (
        <PassForm onDone={onClose} />
      )}
      <button type="button" onClick={onClose}>{t('subscription.close')}</button>
    </div>
  );
}

function usePeriod() {
  const { t } = useTranslation();
  return (iso: string) => {
    const period = parsePeriod(iso);
    return period ? t(`subscription.period.${period.unit}`, { count: period.count }) : iso;
  };
}

function PlanPrice({ plan }: { plan: Plan }) {
  const { t } = useTranslation();
  const period = usePeriod();
  return <strong>{t('subscription.price', { price: plan.price, period: period(plan.period) })}</strong>;
}

/** What is paid when, right below the button, as Play asks for. */
function PlanTerms({ plan }: { plan: Plan }) {
  const { t } = useTranslation();
  const period = usePeriod();
  const terms = { price: plan.price, period: period(plan.period) };
  return (
    <p className="paywall-terms">
      {plan.trial ? t('subscription.termsTrial', { ...terms, trial: period(plan.trial) }) : t('subscription.terms', terms)}
    </p>
  );
}
