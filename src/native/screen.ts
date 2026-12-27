import { registerPlugin } from '@capacitor/core';

/** android/app/src/main/java/…/ScreenPlugin.kt. A WebView has no Wake Lock API. */
const Screen = registerPlugin<{ keepOn: (o: { on: boolean }) => Promise<void> }>('Screen');

let holders = 0;

/** Keeps the screen on until every caller has called the returned function. */
export function keepScreenOn(): () => void {
  if (++holders === 1) void Screen.keepOn({ on: true }).catch(() => undefined);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--holders === 0) void Screen.keepOn({ on: false }).catch(() => undefined);
  };
}
