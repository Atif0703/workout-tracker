import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Just above the main chunk's size, so that growth is noticed. Splitting it further would
  // gain little: all code is precached for offline use.
  build: { chunkSizeWarningLimit: 580 },
  test: {
    environment: 'jsdom',
    // A fixed zone ahead of UTC, so tests catch code that uses UTC dates for local ones.
    env: { TZ: 'Asia/Kolkata' },
    setupFiles: './src/test/setup.ts',
    // Above Testing Library's wait (see the setup file), so that a wait reports itself.
    testTimeout: 15_000,
  },
})
