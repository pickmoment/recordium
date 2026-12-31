const aac = [64, 80, 96, 128, 160, 192]
const opus = [32, 48, 64, 80, 96, 128, 160]
export const formats = {
  wav: { label: 'WAV', field: '비트 깊이', options: [16, 24, 32], initial: 24 },
  flac: { label: 'FLAC', field: '비트 깊이', options: [16, 24], initial: 24 },
  mp3: {
    label: 'MP3',
    field: '비트레이트',
    options: [64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    initial: 192,
  },
  m4a: { label: 'M4A · AAC-LC', field: '비트레이트', options: aac, initial: 128 },
  aac: { label: 'AAC · ADTS', field: '비트레이트', options: aac, initial: 128 },
  opus: { label: 'Opus · Ogg', field: '비트레이트', options: opus, initial: 96 },
  webm: { label: 'WebM · Opus', field: '비트레이트', options: opus, initial: 96 },
  ogg: { label: 'Ogg · Vorbis', field: '품질 등급', options: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], initial: 5 },
}
export type Format = keyof typeof formats
export function qualityLabel(format: Format, value: number) {
  if (format === 'wav') return value === 32 ? '32 bit Float' : value + ' bit PCM'
  if (format === 'flac') return value + ' bit'
  if (format === 'ogg') return 'Q' + value
  return value + ' kbps'
}
export function estimateSize(seconds: number, rate: number, format: Format, quality: number) {
  if (format === 'flac' || format === 'ogg') return '녹음에 따라 크기 변동'
  const bits = format === 'wav' ? rate * quality : quality * 1000
  const bytes = (seconds * bits) / 8
  return bytes < 1e5 ? '약 ' + Math.ceil(bytes / 1000) + ' KB' : '약 ' + (bytes / 1e6).toFixed(1) + ' MB'
}
