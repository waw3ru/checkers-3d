import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      // 'prompt' avoids reloading mid-game when a new version is deployed;
      // the UI shows a banner so the player chooses when to update.
      registerType: 'prompt',
      manifest: {
        name: '3D Checkers — Vue Edition',
        short_name: '3D Checkers',
        description:
          'Offline-capable 3D Checkers with local Human vs. Human play and optional Gemini/OpenAI AI.',
        theme_color: '#0b0f16',
        background_color: '#0b0f16',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // Precache the entire app shell (JS/CSS/HTML/icons) so Human vs. Human
        // works with zero network access after the first visit. No runtime
        // routes are registered for cross-origin AI API calls.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
