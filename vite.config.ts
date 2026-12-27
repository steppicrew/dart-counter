import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { env } from './scripts/env.ts';

// `pnpm dev:https` (mode "https") serves a self-signed certificate so phones on the
// LAN get a secure context for the camera. The owner's Android phone uses
// `adb reverse` + http://localhost instead and needs no certificate.
//
// Mode "next" builds the test version, see .github/workflows/pages.yml.
//
// Modes "android" and "android-debug" build the web part of the Android app (`pnpm android:*`)
// into dist-android/. "android-debug" also has the screen shortcuts of src/app/devNav.ts.
export default defineConfig(({ mode }) => ({
  ...(mode.startsWith('android') && { build: { outDir: 'dist-android' } }),
  plugins: [
    react(),
    ...(mode === 'https' ? [basicSsl()] : []),
    VitePWA({
      // The Android app has its files with it; a service worker would serve old ones after an update.
      disable: mode.startsWith('android'),
      // 'prompt', not 'autoUpdate': an automatic reload mid-game would lose the score.
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'favicon-32x32.png', 'apple-touch-icon-180x180.png'],
      manifest: {
        // The test version can be installed next to the real one.
        name: mode === 'next' ? 'Doublecheck Next' : 'Doublecheck',
        short_name: mode === 'next' ? 'DC Next' : 'Doublecheck',
        description: 'Scores steel-tip darts with phone cameras. Works offline.',
        theme_color: '#111418',
        background_color: '#111418',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The test version lives below this one, but is an app of its own.
        navigateFallbackDenylist: [/\/next\//],
        // Everything the app needs offline, including WASM and models added later.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,onnx}'],
      },
    }),
  ],
  // Tells which version wrote a log.
  define: {
    'import.meta.env.VITE_BUILT_AT': JSON.stringify(new Date().toISOString()),
    // The web version finds its own address; only the Android app must be told.
    ...(mode.startsWith('android') && {
      'import.meta.env.VITE_WEBSITE_URL': JSON.stringify(env('WEBSITE_URL')),
      'import.meta.env.VITE_PRIVACY_URL': JSON.stringify(env('PRIVACY_URL')),
    }),
  },
  test: {
    include: ['src/**/*.test.ts'],
    // The vision tests take seconds of pure computing, and much longer on a busy machine.
    testTimeout: 30_000,
  },
}));
