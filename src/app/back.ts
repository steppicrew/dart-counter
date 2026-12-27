// The Back button of the phone or browser, and the swipe on an iPhone: whatever can be left (a
// wizard step, a dialog, the settings) has an entry of its own in the browser's history.

import { useEffect, useRef } from 'react';

interface Level {
  leave: () => void;
}

/** What can be left now, the innermost last. The history is brought in line with it. */
const levels: Level[] = [];
/** Going back in the history takes a moment. Until then nothing may be added to it. */
let travelling = false;
let timer = 0;

const depth = (): number => {
  const state = history.state as { depth?: unknown } | null;
  return typeof state?.depth === 'number' ? state.depth : 0;
};

function sync(): void {
  if (travelling) return;
  const there = depth();
  if (there > levels.length) {
    travelling = true;
    history.go(levels.length - there);
  }
  for (let d = there + 1; d <= levels.length; d++) history.pushState({ depth: d }, '');
}

/** Later, because one step often ends as the next begins, and then the entry can stay. */
function syncSoon(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(sync);
}

window.addEventListener('popstate', () => {
  if (travelling) travelling = false;
  else while (levels.length > depth()) levels.pop()?.leave();
  // Also after Forward, which leads to something that is no longer there.
  syncSoon();
});

/** While `active`, Back calls `onBack`. If that doesn't end `active`, the next Back calls it again. */
export function useBack(onBack: () => void, active = true): void {
  const ref = useRef(onBack);
  useEffect(() => {
    ref.current = onBack;
  });
  useEffect(() => {
    if (!active) return;
    let left = false;
    const level: Level = {
      leave: () => {
        ref.current();
        // Still there after the next render: Back only opened something, so it needs an entry again,
        // below what it opened.
        const at = levels.length;
        window.setTimeout(() => {
          if (left) return;
          levels.splice(at, 0, level);
          syncSoon();
        });
      },
    };
    levels.push(level);
    syncSoon();
    return () => {
      left = true;
      const at = levels.indexOf(level);
      if (at >= 0) levels.splice(at, 1);
      syncSoon();
    };
  }, [active]);
}
