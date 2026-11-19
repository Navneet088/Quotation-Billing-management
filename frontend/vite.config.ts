import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Quotation & Billing',
        short_name: 'QuoteBill',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#2563eb',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Never answer file/API navigations (PDF tabs, uploads, exports) with
        // the SPA shell — those must reach nginx/Express, not React Router.
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
        runtimeCaching: [
          {
            // Master data + document lists stay readable while offline.
            // File endpoints (pdf/export/attachment/backup) are excluded — they
            // must always hit the network and never pollute the read cache.
            urlPattern: ({ url, request }) =>
              request.method === 'GET'
              && url.pathname.startsWith('/api/')
              && !/\/(pdf|export|attachment|download)(\/|$)/.test(url.pathname)
              && ['customers', 'products', 'quotations', 'invoices', 'suppliers', 'dashboard'].some((p) => url.pathname.includes(p)),
            handler: 'NetworkFirst',
            method: 'GET',
            options: { cacheName: 'api-reads', networkTimeoutSeconds: 4, expiration: { maxEntries: 60, maxAgeSeconds: 7 * 24 * 3600 } },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          forms: ['react-hook-form', 'zod', '@hookform/resolvers'],
          data: ['@tanstack/react-query', '@tanstack/react-table', 'axios', 'idb'],
        },
      },
    },
  },
  test: { environment: 'jsdom', globals: true },
});
