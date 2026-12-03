import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

export default defineConfig({
  build: { copyPublicDir: false },
  plugins: [react(), {
    name: 'copy-app-assets',
    apply: 'build',
    generateBundle() {
      for (const file of ['capacity-scale.svg', 'map-pin.svg', 'stop-clock.svg', 'trash.svg', 'flag.svg', 'move.svg', 'green-check.svg', 'pwa-icon.svg', 'website-icon.svg', 'pwa-192.png', 'pwa-512.png', 'app-icon-192.png', 'app-icon-512.png']) {
        this.emitFile({ type: 'asset', fileName: file, source: readFileSync(new URL(`./public/${file}`, import.meta.url)) })
      }
    },
  }, VitePWA({
    registerType: 'autoUpdate',
    manifest: {
      name: 'Alignment Hub',
      short_name: 'Alignment Hub',
      description: 'Offline capacity planning.',
      theme_color: '#17151b',
      background_color: '#f7f6f8',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      icons: [
        { src: 'app-icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'app-icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,woff,woff2}', 'capacity-scale.svg', 'map-pin.svg', 'stop-clock.svg', 'trash.svg', 'flag.svg', 'move.svg', 'green-check.svg', 'pwa-icon.svg', 'website-icon.svg', 'pwa-192.png', 'pwa-512.png', 'app-icon-192.png', 'app-icon-512.png'],
    },
  })],
})
