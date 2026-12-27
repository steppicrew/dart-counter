import { create } from 'zustand';
import { useBack } from '../back.ts';
import { useHomeStore } from '../homeStore.ts';
import { useGameStore, type PlayMode } from '../gameStore.ts';

/** What to do → how to set it up → players and rules. */
export type Step = 'what' | 'phone' | 'devices' | 'game';

/** Outside React: after a game the next one begins with the players, not with all questions again. */
export const useWizard = create<{ step: Step }>()(() => ({ step: 'what' }));

export const FIRST_STEP: Record<PlayMode, Step> = { simple: 'game', controller: 'devices', master: 'phone' };

export function go(step: Step): void {
  useWizard.setState({ step });
  window.scrollTo(0, 0);
}

/** Back leads through the steps, also when the wizard begins with the last one. */
export function useWizardBack(active: boolean): void {
  const step = useWizard((s) => s.step);
  const first = useGameStore((s) => FIRST_STEP[s.setup.mode ?? 'simple']);
  useBack(() => { go('what'); }, active && step !== 'what');
  useBack(() => { go(first); }, active && step === 'game' && first !== 'game');
  const { tab, setTab } = useHomeStore();
  useBack(() => { setTab('play'); }, active && step === 'game' && tab !== 'play');
}
