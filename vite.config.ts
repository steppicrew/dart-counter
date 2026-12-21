import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// `pnpm dev:https` (mode "https") serves a self-signed certificate so phones on the
// LAN get a secure context for the camera. The owner's Android phone uses
// `adb reverse` + http://localhost instead and needs no certificate.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'https' ? [basicSsl()] : [])],
  test: {
    include: ['src/**/*.test.ts'],
  },
}));
