import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons.svg'],
      manifest: {
        name: 'HARVEX — FPO & Mandi Lot Triage',
        short_name: 'HARVEX',
        description:
          'Offline-first FPO & mandi lot intake, heatwave spoilage triage, and traceability ledger.',
        theme_color: '#14532d',
        background_color: '#f8fafc',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/api/lots') ||
              (url.origin === 'http://localhost:8000' &&
                url.pathname.startsWith('/api/lots')),
            method: 'POST',
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/api/lots') ||
              (url.origin === 'http://localhost:8000' &&
                url.pathname.startsWith('/api/lots')),
            method: 'GET',
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/api/') ||
              (url.origin === 'http://localhost:8000' &&
                url.pathname.startsWith('/api/')),
            method: 'GET',
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
})
