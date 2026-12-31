import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offline } from './build/offline'
import { bundle } from './build/bundle'
import { notices } from './build/notices'

export default defineConfig({
  base: './',
  plugins: [react(), notices(), offline()],
  build: bundle,
  worker: {
    format: 'es',
    // Only AAC-LC is used for M4A. Do not precache the unused HE-AAC or second MP3 engine.
    rollupOptions: { external: ['@audio/encode-aac-fdk', '@audio/encode-mp3'] },
  },
})
