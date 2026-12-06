import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// BASE_PATH est fourni par le workflow GitHub Pages (ex. "/rembourse/").
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      // « prompt » : une nouvelle version ne recharge jamais la page d'elle-même (opérations en cours préservées).
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Rembourse – suivi des remboursements santé',
        short_name: 'Rembourse',
        description: 'Suivi des remboursements Sécu et mutuelles de la famille',
        lang: 'fr',
        theme_color: '#0f766e',
        background_color: '#f6f7f9',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/auth/],
      },
    }),
  ],
})
