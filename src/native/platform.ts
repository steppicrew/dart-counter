import { Capacitor } from '@capacitor/core';

/** In the Android app, not the PWA in a browser. */
export const isNative = Capacitor.isNativePlatform();

/**
 * The address for links to other devices, which may not have the Android app. The app's own
 * address, https://localhost, means nothing to them. Set in .env, see vite.config.ts.
 */
export const appUrl = (): string => (isNative ? (import.meta.env.VITE_WEBSITE_URL as string) : location.origin + import.meta.env.BASE_URL);

export const privacyUrl = (): string => (isNative ? (import.meta.env.VITE_PRIVACY_URL as string) : `${import.meta.env.BASE_URL}privacy/`);
