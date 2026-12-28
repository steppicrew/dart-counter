import { useSyncExternalStore } from 'react';

/** Room for the score, the board and the cameras at once: a tablet or a computer, either way up. */
const wide = window.matchMedia('(min-width: 700px) and (min-height: 540px)');

const subscribe = (onChange: () => void) => {
  wide.addEventListener('change', onChange);
  return () => { wide.removeEventListener('change', onChange); };
};

export const useWide = (): boolean => useSyncExternalStore(subscribe, () => wide.matches);
