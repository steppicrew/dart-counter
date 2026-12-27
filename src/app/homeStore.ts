import { create } from 'zustand';

export const HOME_TABS = ['play', 'history', 'modes', 'players', 'settings'] as const;
export type HomeTab = (typeof HOME_TABS)[number];

/** Which part of the start screen is open. Not in React, so that it is still open after a game. */
export const useHomeStore = create<{ tab: HomeTab; setTab: (tab: HomeTab) => void }>()((set) => ({
  tab: 'play',
  setTab: (tab) => { set({ tab }); },
}));
