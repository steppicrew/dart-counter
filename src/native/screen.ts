import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { isNative } from './platform.ts';

/** android/app/src/main/java/…/ScreenPlugin.kt. A WebView has no Wake Lock API. */
const Screen = registerPlugin<{ keepOn: (o: { on: boolean }) => Promise<void>; dim: (o: { on: boolean }) => Promise<void>; background: (o: { color: string }) => Promise<void> }>('Screen');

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

/** The lowest brightness, until the returned function is called. A web page can't do that. */
export function dimScreen(): () => void {
  if (!isNative) return () => undefined;
  void Screen.dim({ on: true }).catch(() => undefined);
  return () => void Screen.dim({ on: false }).catch(() => undefined);
}

/** What is behind the phone's bars, and icons on them that can be seen there. */
export function colourBars(background: string, light: boolean): void {
  if (!isNative) return;
  void Screen.background({ color: background }).catch(() => undefined);
  void SystemBars.setStyle({ style: light ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => undefined);
}
