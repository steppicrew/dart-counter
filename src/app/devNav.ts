import { useGameStore } from './gameStore.ts';
import { useHistoryStore } from './historyStore.ts';

// Dev-only screen shortcut for testing on the phone without taps:
//   http://localhost:5173/?screen=setup | play | win | history
// Production builds drop this: import.meta.env.DEV is a compile-time `false` there.

const DEMO = { players: ['Anna', 'Ben'], startScore: 501, inRule: 'straight', outRule: 'double' } as const;

export function applyDevScreen(): void {
  if (!import.meta.env.DEV) return;
  const screen = new URLSearchParams(location.search).get('screen');
  const store = useGameStore.getState();
  switch (screen) {
    case 'setup':
      store.quit();
      break;
    case 'history':
      store.quit();
      useHistoryStore.getState().setOpen(true);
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
