import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves the app from this path, so the start URL and service worker scope use it too.
const base = '/maryz-reads-wow/'

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  plugins: [
    react(),
    VitePWA({
      // Ask before updating: a silent reload could interrupt a check, and later, a note.
      registerType: 'prompt',
      manifest: {
        name: 'Maryz reads',
        short_name: 'Maryz reads',
        description: 'A personal reading app that works offline',
        id: base,
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f7f5f0',
        theme_color: '#f7f5f0',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,mjs,css,woff2,png,svg,wasm,bcmap,pfb,ttf,icc}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
  test: { environment: 'jsdom', include: ['src/**/*.test.ts'] },
})
