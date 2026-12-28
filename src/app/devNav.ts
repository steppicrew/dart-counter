import { MINI_GAMES } from '../game/minigames.ts';
import { useGameStore } from './gameStore.ts';
import { HOME_TABS, useHomeStore } from './homeStore.ts';
import { go } from './wizard/step.ts';

// Screen shortcut for testing without taps, only in `pnpm dev` and the Android debug build
// (there: am start -e screen play, see DevRoute.kt in android/app/src/debug):
//   http://localhost:5173/?screen=setup | options | camera | phone | devices | game | play | win | clock | cricket | shanghai | highscore | modes | history | players | settings
// Production builds drop this: both conditions are a compile-time `false` there.

const DEMO = { players: ['Anna', 'Ben'], startScore: 501, inRule: 'straight', outRule: 'double' } as const;

export function applyDevScreen(): void {
  if (!import.meta.env.DEV && import.meta.env.MODE !== 'android-debug') return;
  const screen = new URLSearchParams(location.search).get('screen');
  const store = useGameStore.getState();
  const mini = MINI_GAMES.find((game) => game === screen);
  if (mini) {
    store.start({ game: mini, players: [...DEMO.players] });
    for (const segment of [1, 20, 2, 19, 25, 18, 20] as const) store.throwDart({ segment, multiplier: 2 });
  }
  // `play` is the running game here; the first tab is `game`.
  const tab = HOME_TABS.find((name) => name !== 'play' && name === screen);
  if (tab) {
    store.quit();
    go('game');
    useHomeStore.getState().setTab(tab);
  }
  switch (screen) {
    case 'setup':
      store.quit();
      break;
    case 'options':
      store.quit();
      go('settings');
      break;
    case 'camera':
    case 'phone':
    case 'devices':
    case 'game':
      store.quit();
      go(screen);
      break;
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
