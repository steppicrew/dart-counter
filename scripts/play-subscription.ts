// Creates or updates the subscription in Google Play: the product "camera" with a yearly and a
// monthly base plan, each with a free trial for people who never had it. Prices and trial come
// from .env. Safe to run again.
//
//   pnpm play:subscription --dry-run
//   pnpm play:subscription
//
// Play wants two things first: a payments profile in the Play Console, and an uploaded bundle
// with the billing library (pnpm play:upload). The ids are permanent and must match PRODUCT in
// SubscriptionPlugin.kt. A new price is for new subscribers; those who have the subscription keep
// theirs until it is ended in the Play Console.

import { env } from './env.ts';
import { packageName, playApi } from './store/play.ts';

// Anything unknown must not end in a change at Play.
if (process.argv.slice(2).some((a) => a !== '--dry-run')) throw new Error('play-subscription.ts [--dry-run]');

const productId = 'camera';
const offerId = 'trial';
const PLANS = [
  { basePlanId: 'yearly', period: 'P1Y', price: Number(env('SUBSCRIPTION_PRICE_YEAR')) },
  { basePlanId: 'monthly', period: 'P1M', price: Number(env('SUBSCRIPTION_PRICE_MONTH')) },
];
const trialDays = Number(env('SUBSCRIPTION_TRIAL_DAYS'));
const vat = Number(env('SUBSCRIPTION_VAT')) / 100;
if (!PLANS.every((p) => p.price > 0) || !(trialDays >= 3) || !(vat >= 0)) throw new Error('The SUBSCRIPTION_* settings in .env are not usable');

const LISTINGS = [
  {
    languageCode: 'en-US', title: 'Camera scoring', description: 'Your phone watches the board and scores every dart.',
    benefits: ['Automatic scoring by camera', 'As many camera phones as you like', 'Works without internet'],
  },
  {
    languageCode: 'de-DE', title: 'Zählen per Kamera', description: 'Dein Handy schaut auf die Scheibe und zählt jeden Dart.',
    benefits: ['Automatisches Zählen per Kamera', 'Beliebig viele Kamera-Handys', 'Funktioniert ohne Internet'],
  },
];

for (const p of PLANS) console.log(`${productId}/${p.basePlanId}: ${p.price.toFixed(2)} EUR in Germany per ${p.period}, ${trialDays} days free`);
if (process.argv.includes('--dry-run')) process.exit(0);

/** Google's Money: whole units and billionths. */
const euros = (amount: number) => {
  const cents = Math.round(amount * 100);
  return { currencyCode: 'EUR', units: String(Math.floor(cents / 100)), nanos: (cents % 100) * 1e7 };
};

const play = playApi();
const { subscriptions } = play.monetization;

// Play converts net prices and adds each country's tax and rounding. Germany gets exactly ours.
const plans = await Promise.all(PLANS.map(async (plan) => {
  const { data } = await play.monetization.convertRegionPrices({ packageName, requestBody: { price: euros(plan.price / (1 + vat)) } });
  const regions = Object.entries(data.convertedRegionPrices ?? {}).map(([regionCode, r]) => ({
    regionCode, newSubscriberAvailability: true, price: regionCode === 'DE' ? euros(plan.price) : (r.price ?? {}),
  }));
  return { ...plan, regions, others: data.convertedOtherRegionsPrice, regionsVersion: data.regionVersion?.version ?? '' };
}));
const regionsVersion = { 'regionsVersion.version': plans[0]?.regionsVersion ?? '' };

await subscriptions.patch({
  packageName, productId, ...regionsVersion, allowMissing: true, updateMask: 'listings,basePlans',
  requestBody: {
    packageName, productId, listings: LISTINGS,
    basePlans: plans.map(({ basePlanId, period, regions, others }) => ({
      basePlanId,
      autoRenewingBasePlanType: {
        billingPeriodDuration: period, gracePeriodDuration: 'P7D', resubscribeState: 'RESUBSCRIBE_STATE_ACTIVE',
        prorationMode: 'SUBSCRIPTION_PRORATION_MODE_CHARGE_ON_NEXT_BILLING_DATE',
      },
      regionalConfigs: regions,
      otherRegionsConfig: { newSubscriberAvailability: true, usdPrice: others?.usdPrice ?? {}, eurPrice: others?.eurPrice ?? {} },
    })),
  },
});
for (const { basePlanId, regions } of plans) {
  const plan = { packageName, productId, basePlanId };
  await subscriptions.basePlans.activate({ ...plan, requestBody: {} });
  await subscriptions.basePlans.offers.patch({
    ...plan, offerId, ...regionsVersion, allowMissing: true, updateMask: 'phases,targeting,regionalConfigs,otherRegionsConfig',
    requestBody: {
      ...plan, offerId,
      phases: [{
        duration: `P${trialDays}D`, recurrenceCount: 1,
        regionalConfigs: regions.map(({ regionCode }) => ({ regionCode, free: {} })), otherRegionsConfig: { free: {} },
      }],
      // Once per person, whichever plan it was.
      targeting: { acquisitionRule: { scope: { anySubscriptionInApp: {} } } },
      regionalConfigs: regions.map(({ regionCode }) => ({ regionCode, newSubscriberAvailability: true })),
      otherRegionsConfig: { otherRegionsNewSubscriberAvailability: true },
    },
  });
  await subscriptions.basePlans.offers.activate({ ...plan, offerId, requestBody: {} });
}
const { data: result } = await subscriptions.get({ packageName, productId });
for (const p of result.basePlans ?? []) console.log(`${p.basePlanId ?? '?'}: ${p.state ?? '?'}, ${p.regionalConfigs?.length ?? 0} countries`);
