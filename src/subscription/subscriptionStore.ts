// Who may score by camera. One device of the group is enough, whichever role it has: it tells
// the host (`unlock` message), and nobody checks further. There is no server.
//
// In the Android app Google Play sells the subscription, runs the free trial and knows who has it;
// android/…/SubscriptionPlugin.kt asks it on every start and return. On the web nothing is sold,
// but there are passes for people we trust (pass.ts).

import { registerPlugin } from '@capacitor/core';
import { create } from 'zustand';
import { isNative } from '../native/platform.ts';
import { note } from '../storage/diary.ts';
import { codeIn, PASS_LINK, passHolds, readPass, type Pass } from './pass.ts';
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
  /**
   * Camera scoring may be used, thanks to this device or a connected one. Stays true until the app
   * is started again: a subscription that ends, or a phone that leaves, must not end a game.
   */
  unlocked: boolean;
  /** This device itself has a subscription or a pass, which it shares with those it is connected to. */
  own: boolean;
  pass: Pass | null;
  /** Paid in a way that Play confirms later. */
  pending: boolean;
  /** Empty while Play hasn't answered, or can't. */
  plans: Plan[];
  /** Play has answered, or turned out not to be there. */
  checked: boolean;
  busy: boolean;
}

/** `pnpm dev` is unlocked, `?locked` shows what others see. Production builds drop this. */
const developer = import.meta.env.DEV && !new URLSearchParams(location.search).has('locked');
const atStart = developer || (isNative && remembered());

export const useSubscription = create<SubscriptionStore>()(() => ({
  unlocked: atStart,
  own: atStart,
  pass: null,
  pending: false,
  plans: [],
  checked: !isNative,
  busy: false,
}));

function setOwn(own: boolean): void {
  useSubscription.setState((s) => ({ own, unlocked: s.unlocked || own }));
}

/** A connected device has a subscription or a pass. */
export function unlockByGroup(): void {
  useSubscription.setState({ unlocked: true });
}

const PASS_KEY = storageKey('pass');

/** Takes a pass, as a code or a link with it. False if it isn't one or has ended. */
export async function enterPass(text: string): Promise<boolean> {
  const code = codeIn(text);
  const pass = await readPass(code);
  if (!passHolds(pass, new Date())) return false;
  try {
    localStorage.setItem(PASS_KEY, code);
  } catch {
    // Good until the app is closed.
  }
  useSubscription.setState({ pass });
  setOwn(true);
  return true;
}

export async function refreshSubscription(): Promise<void> {
  if (!isNative) return;
  try {
    const { answered, active, pending, plans } = await Subscription.status();
    if (answered) remember(active);
    useSubscription.setState({ pending, plans, checked: true });
    setOwn(answered ? active : remembered());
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
  if (!isNative) {
    // Now, because the app clears the address.
    const link = location.hash.includes(PASS_LINK) ? location.hash : null;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(PASS_KEY);
    } catch {
      // Then there is none.
    }
    void (async () => {
      if (link && (await enterPass(link))) return;
      if (saved) await enterPass(saved);
    })();
    return;
  }
  void refreshSubscription();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshSubscription();
  });
}
