import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// `pnpm dev:https` (mode "https") serves a self-signed certificate so phones on the
// LAN get a secure context for the camera. The owner's Android phone uses
// `adb reverse` + http://localhost instead and needs no certificate.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    ...(mode === 'https' ? [basicSsl()] : []),
    VitePWA({
      // 'prompt', not 'autoUpdate': an automatic reload mid-game would lose the score.
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'favicon-32x32.png', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Doublecheck',
        short_name: 'Doublecheck',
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
  define: { 'import.meta.env.VITE_BUILT_AT': JSON.stringify(new Date().toISOString()) },
  test: {
    include: ['src/**/*.test.ts'],
    // The vision tests take seconds of pure computing, and much longer on a busy machine.
    testTimeout: 30_000,
  },
}));
