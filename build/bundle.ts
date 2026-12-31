import type { BuildOptions } from 'vite'

export const bundle: BuildOptions = {
  target: 'es2022',
  assetsInlineLimit: 0,
  rollupOptions: {
    output: {
      manualChunks(id) {
        if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
        if (id.includes('/lucide-react/')) return 'icons'
        if (id.includes('/src/audio/')) return 'audio'
        if (id.includes('/src/editor/')) return 'editor'
      },
    },
  },
}
