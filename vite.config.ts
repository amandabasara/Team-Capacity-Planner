import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    manifest: {
      name: 'Alignment Hub',
      short_name: 'Alignment Hub',
      description: 'Capacity planning for customer support teams.',
      theme_color: '#17151b',
      background_color: '#f7f6f8',
      display: 'standalone',
      start_url: '.',
      scope: '.',
      icons: [
        { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,woff,woff2}', 'capacity-scale.svg', 'map-pin.svg', 'stop-clock.svg', 'trash.svg', 'flag.svg', 'move.svg', 'green-check.svg', 'pwa-icon.svg', 'pwa-192.png', 'pwa-512.png'],
    },
  })],
})
