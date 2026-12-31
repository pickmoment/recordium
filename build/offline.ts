import { VitePWA } from 'vite-plugin-pwa'

// Keep a running session on its current version until every studio tab closes.
export function offline() {
  return VitePWA({
    injectRegister: 'auto',
    manifest: {
      id: '/recordium/',
      name: 'Recordium · 보이스 스튜디오',
      short_name: 'Recordium',
      lang: 'ko',
      theme_color: '#101216',
      background_color: '#101216',
      start_url: './',
      scope: './',
      display: 'standalone',
      icons: [192, 512].map((size) => ({
        src: 'icon-' + size + '.png',
        sizes: size + 'x' + size,
        type: 'image/png',
        purpose: 'any maskable',
      })),
    },
    workbox: {
      globPatterns: ['**/*.{js,html,css,woff2,svg,png,mp3,webmanifest,txt}'],
      navigateFallback: 'index.html',
      cleanupOutdatedCaches: true,
    },
  })
}
