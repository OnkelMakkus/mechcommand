import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'MechCommand – BattleTech Combat Tracker & Hangar',
        short_name: 'MechCommand',
        description:
          'Touch-First BattleTech Multi-Mech Combat Tracker, 1v1 Miniatures Matchmaker & Custom MechLab (BV2)',
        theme_color: '#0b1120',
        background_color: '#0b1120',
        display: 'standalone',
        orientation: 'any',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ttf}', 'data/catalog-index.json'],
        globIgnores: ['**/mechs-full.json', '**/chunks/**'],
        runtimeCaching: [
          {
            urlPattern: /\/data\/chunks\/[a-z0-9_-]+\.json$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mekcommand-mech-chunks-v1',
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 60 * 60 * 24 * 30
              }
            }
          }
        ]
      }
    })
  ],
  test: {
    globals: true,
    environment: 'jsdom'
  }
});
