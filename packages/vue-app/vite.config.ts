import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';

function staleHtmlProxyGuard(): Plugin {
  return {
    name: 'stale-html-proxy-guard',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req as { url?: string }).url;
        if (!url || !/[?&]html-proxy\b/.test(url)) return next();
        const match = /[?&]html-proxy=?(?:&(?:inline-css|style-attr))?&index=(\d+)\.(js|css)/.exec(url);
        if (!match) return next();

        const known = await server.environments.client.moduleGraph.getModuleByUrl(url);
        if (known) return next();
        res.statusCode = 200;
        res.setHeader('Content-Type', match[2] === 'css' ? 'text/css' : 'application/javascript');
        res.setHeader('Cache-Control', 'no-store');
        res.end(match[2] === 'css' ? '' : 'export {};');
      });
    },
  };
}

export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: {
          isCustomElement: (tag) => tag === 'checkers-3d',
        },
      },
    }),
    staleHtmlProxyGuard(),
    VitePWA({
      // 'prompt' avoids reloading mid-game when a new version is deployed;
      // the UI shows a banner so the player chooses when to update.
      registerType: 'prompt',
      manifest: {
        name: '3D Checkers — Vue Edition',
        short_name: '3D Checkers',
        description:
          'Offline-capable 3D Checkers with local Human vs. Human play and optional Gemini, OpenAI or Claude AI.',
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
        runtimeCaching: [
          {
            urlPattern: ({ request, sameOrigin }) =>
              sameOrigin && request.destination === 'document',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'checkers-pages',
              networkTimeoutSeconds: 5,
              precacheFallback: { fallbackURL: 'index.html' },
              backgroundSync: {
                name: 'checkers-page-sync',
                options: { maxRetentionTime: 60 * 24 * 7 },
              },
            },
          },
          {
            urlPattern: ({ request, sameOrigin }) =>
              sameOrigin && request.destination === 'manifest',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'checkers-manifest',
              backgroundSync: {
                name: 'checkers-manifest-sync',
                options: { maxRetentionTime: 60 * 24 * 7 },
              },
            },
          },
        ],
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
