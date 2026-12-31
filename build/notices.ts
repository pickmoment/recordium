import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const libraries = [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'idb',
  '@audio/encode-flac',
  '@audio/encode-aac',
  '@audio/encode-mp4',
  '@audio/encode-ogg',
  '@audio/encode-opus',
  '@audio/encode-webm',
  '@audio/resample-polyphase',
  '@fontsource-variable/pretendard',
  '@breezystack/lamejs',
  'workbox-core',
]
export function notices(): Plugin {
  return {
    name: 'recordium-notices',
    apply: 'build',
    generateBundle() {
      const licenses = libraries.map((lib) => {
        const dir = resolve('node_modules', lib)
        const { version } = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
        const licenses = readdirSync(dir)
          .filter((name) => /^LICENSE(\.|$)/i.test(name))
          .map((name) => readFileSync(resolve(dir, name), 'utf8'))
        if (lib === '@audio/resample-polyphase') {
          // This package declares MIT in package.json but ships no license file.
          const mit = readFileSync(resolve('node_modules/@audio/encode-aac/LICENSE'), 'utf8')
          licenses.push(
            'MIT License\n\nDmitry Iv. <dfcreative@gmail.com>\n\n' +
              mit.slice(mit.indexOf('Permission is hereby granted')),
          )
        }
        return lib + ' ' + version + '\n\n' + licenses.join('\n\n')
      })
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD-PARTY.txt',
        source: [
          'Recordium uses LAME for MP3 encoding. https://lame.sourceforge.io/',
          'The unmodified @breezystack/lamejs package is loaded separately under LGPL-3.0.',
          'https://github.com/shijinyu/lamejs · https://www.gnu.org/licenses/lgpl-3.0.html',
          'AAC-LC uses the FFmpeg 7.1.5 AAC encoder (LGPL-2.1-or-later) via @audio/encode-aac.',
          'FFmpeg sources https://github.com/FFmpeg/FFmpeg/tree/3978a28d5bdded4ce7eff2535c920326b5c8f2fc',
          'Build script and glue https://github.com/audiojs/encode/tree/main/packages/encode-aac',
          ...licenses,
        ].join('\n\n'),
      })
    },
  }
}
