import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // Relative, so that the built app works from any folder of a site. Its routes are in the hash.
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // With no prompt to accept, a new version waits until the app has been closed, so it
      // never reloads or swaps files under a workout. Not 'autoUpdate', which does both.
      registerType: 'prompt',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Workout Tracker',
        short_name: 'Workouts',
        description: 'Log sets and reps at the gym and see your progress, even offline.',
        start_url: './',
        scope: './',
        display: 'standalone',
        // The same as --background in src/index.css.
        theme_color: '#0d0d0f',
        background_color: '#0d0d0f',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          // The same art, which stays inside the circle that a mask may cut to.
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Takes charge of the first visit, so that it works offline from then on. A later
        // version still only takes over once every page of the old one has closed.
        clientsClaim: true,
      },
      // globPatterns already takes the icons.
      includeManifestIcons: false,
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Just above the main chunk's size, so that growth is noticed. Splitting it further would
  // gain little: all code is precached for offline use.
  build: { chunkSizeWarningLimit: 650 },
  test: {
    environment: 'jsdom',
    // A fixed zone ahead of UTC, so tests catch code that uses UTC dates for local ones.
    env: { TZ: 'Asia/Kolkata' },
    setupFiles: './src/test/setup.ts',
    // Above Testing Library's wait (see the setup file), so that a wait reports itself.
    testTimeout: 15_000,
  },
})
