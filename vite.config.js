import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const repoName = '/uangku-pwa/'

export default defineConfig({
  base: repoName,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'pwa-192x192.png',
        'pwa-512x512.png',
        'ocr/lang/ind.traineddata.gz',
      ],
      workbox: {
        // Core OCR self-hosted ~3.9 MB agar scan struk tetap jalan offline
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      manifest: {
        name: 'UangKu - Keuangan Pribadi',
        short_name: 'UangKu',
        description: 'Aplikasi manajemen keuangan pribadi offline',
        theme_color: '#f5f4ff',
        background_color: '#f5f4ff',
        display: 'standalone',
        orientation: 'portrait',
        scope: repoName,
        start_url: repoName,
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ]
})