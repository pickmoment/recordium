import type { Effects } from './effects'

export type Command =
  | { type: 'effects'; settings: Effects }
  | { type: 'reset' | 'start' | 'stop' | 'dispose' }
  | { type: 'pause'; paused: boolean }

export type Reply = { type: 'chunk'; pcm: Float32Array } | { type: 'stopped' }
