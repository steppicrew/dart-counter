import { MINI_GAMES } from '../game/minigames.ts';
import { useGameStore } from './gameStore.ts';
import { HOME_TABS, useHomeStore } from './homeStore.ts';

// Dev-only screen shortcut for testing on the phone without taps:
//   http://localhost:5173/?screen=setup | play | win | clock | cricket | shanghai | highscore | modes | history | players | settings
// Production builds drop this: import.meta.env.DEV is a compile-time `false` there.

const DEMO = { players: ['Anna', 'Ben'], startScore: 501, inRule: 'straight', outRule: 'double' } as const;

export function applyDevScreen(): void {
  if (!import.meta.env.DEV) return;
  const screen = new URLSearchParams(location.search).get('screen');
  const store = useGameStore.getState();
  const mini = MINI_GAMES.find((game) => game === screen);
  if (mini) {
    store.start({ game: mini, players: [...DEMO.players] });
    for (const segment of [1, 20, 2, 19, 25, 18, 20] as const) store.throwDart({ segment, multiplier: 2 });
  }
  // `play` is the running game here; the first tab is `setup`.
  const tab = screen === 'setup' ? 'play' : HOME_TABS.find((name) => name !== 'play' && name === screen);
  if (tab) {
    store.quit();
    useHomeStore.getState().setTab(tab);
  }
  switch (screen) {
    case 'play':
      store.start({ ...DEMO, players: [...DEMO.players] });
      for (const segment of [20, 1, 5] as const) store.throwDart({ segment, multiplier: 3 });
      break;
    case 'win':
      store.start({ ...DEMO, players: [...DEMO.players], startScore: 40 });
      store.throwDart({ segment: 20, multiplier: 2, xMm: 0, yMm: 166 });
      break;
  }
}
