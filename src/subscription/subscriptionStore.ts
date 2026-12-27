// The subscription that unlocks camera scoring in the Android app. Google Play sells it, runs
// the free trial and knows who has it; android/…/SubscriptionPlugin.kt asks it on every start
// and return. There is no server. The PWA has no Play Billing: there everything is unlocked.

import { registerPlugin } from '@capacitor/core';
import { create } from 'zustand';
import { isNative } from '../native/platform.ts';
import { note } from '../storage/diary.ts';
import { readRemembered, stillActive, type Plan } from './entitlement.ts';
import { storageKey } from '../storage/name.ts';

export type BuyResult = 'purchased' | 'pending' | 'cancelled' | 'error';

interface SubscriptionPlugin {
  /** `answered`: Play said whether there is a subscription. `active` means nothing without it. */
  status: () => Promise<{ answered: boolean; active: boolean; pending: boolean; plans: Plan[] }>;
  buy: (o: { plan: string }) => Promise<{ status: BuyResult }>;
  /** Play's page for changing or cancelling it. */
  manage: () => Promise<void>;
}

const Subscription = registerPlugin<SubscriptionPlugin>('Subscription');

// localStorage: it must be known before the first render, or a subscriber sees the offer flash by.
const KEY = storageKey('subscription');

function remembered(): boolean {
  try {
    return stillActive(readRemembered(localStorage.getItem(KEY)), Date.now());
  } catch {
    return false;
  }
}

function remember(active: boolean): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ active, atMs: Date.now() }));
  } catch {
    // Not remembered: Play is asked again next time.
  }
}

interface SubscriptionStore {
  /** Camera scoring may be used. */
  unlocked: boolean;
  /** Paid in a way that Play confirms later. */
  pending: boolean;
  /** Empty while Play hasn't answered, or can't. */
  plans: Plan[];
  /** Play has answered, or turned out not to be there. */
  checked: boolean;
  busy: boolean;
}

export const useSubscription = create<SubscriptionStore>()(() => ({
  unlocked: !isNative || remembered(),
  pending: false,
  plans: [],
  checked: !isNative,
  busy: false,
}));

export async function refreshSubscription(): Promise<void> {
  if (!isNative) return;
  try {
    const { answered, active, pending, plans } = await Subscription.status();
    if (answered) remember(active);
    useSubscription.setState({ unlocked: answered ? active : remembered(), pending, plans, checked: true });
  } catch {
    useSubscription.setState({ checked: true });
  }
}

/** Runs Play's purchase dialog. */
export async function subscribe(plan: string): Promise<BuyResult> {
  useSubscription.setState({ busy: true });
  let status: BuyResult = 'error';
  try {
    ({ status } = await Subscription.buy({ plan }));
  } catch {
    // Stays an error.
  }
  note('own', 'subscribe', { plan, status });
  // Play decides what is unlocked, not the dialog's result.
  if (status !== 'cancelled') await refreshSubscription();
  useSubscription.setState({ busy: false });
  return status;
}

export function manageSubscription(): void {
  void Subscription.manage().catch(() => undefined);
}

/** Once at the start of the app. */
export function startSubscription(): void {
  if (!isNative) return;
  void refreshSubscription();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshSubscription();
  });
}
