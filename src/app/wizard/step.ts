import { create } from 'zustand';

/** What to do → how to set it up → players and rules. */
export type Step = 'what' | 'phone' | 'devices' | 'game';

/** Outside React: after a game the next one begins with the players, not with all questions again. */
export const useWizard = create<{ step: Step }>()(() => ({ step: 'what' }));

export function go(step: Step): void {
  useWizard.setState({ step });
  window.scrollTo(0, 0);
}
