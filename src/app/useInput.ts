import { useEffect, useState, useCallback } from 'react'
import type { AudioEngine, Effects } from '../audio'

type Task = (label: string, fn: () => Promise<void>) => Promise<void>

export function useInput(
  engine: AudioEngine,
  task: Task,
  notify: (message: string) => void,
  apply: (e: Partial<Effects>) => void,
) {
  const [connected, connection] = useState(false)
  const [monitoring, monitorState] = useState(false)
  const [device, choose] = useState('')
  const [devices, enumerate] = useState<MediaDeviceInfo[]>([])
  const [profile, savedProfile] = useState<Effects | null>(null)
  const profileKey = 'recordium-profile-' + (device || 'system')

  useEffect(() => {
    try {
      savedProfile(JSON.parse(localStorage.getItem(profileKey) ?? 'null'))
    } catch {
      savedProfile(null)
    }
  }, [profileKey])

  function saveProfile(effects: Effects) {
    try {
      localStorage.setItem(profileKey, JSON.stringify(effects))
      savedProfile(effects)
      notify('현재 마이크의 음성 설정을 저장했습니다.')
    } catch {
      notify('마이크 설정을 저장할 수 없습니다. 브라우저 저장 공간을 확인하세요.')
    }
  }

  const refresh = useCallback(async () => {
    const list = await navigator.mediaDevices?.enumerateDevices().catch(() => [])
    enumerate(list?.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default') ?? [])
  }, [])
  useEffect(() => {
    void refresh()
    navigator.mediaDevices?.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices?.removeEventListener('devicechange', refresh)
  }, [refresh])
  async function connect(id = device) {
    await engine.connect(id || undefined)
    connection(true)
    choose(id)
    await refresh()
  }
  function disconnect() {
    engine.monitor(false)
    monitorState(false)
    engine.disconnect()
    connection(false)
  }
  function mic(id?: string) {
    void task('마이크 연결 중', async () => {
      if (connected && id === undefined) disconnect()
      else await connect(id)
    })
  }
  function monitor() {
    void task('모니터링 설정 중', async () => {
      if (!monitoring) await connect()
      engine.monitor(!monitoring)
      monitorState(!monitoring)
    })
  }
  function calibrate() {
    void task('마이크 연결 중', async () => {
      await connect()
      try {
        const settings = await engine.calibrate((step) => taskStep(step))
        apply({ ...settings, bypass: false })
        notify('측정 결과를 적용했습니다. 설정에서 마이크별로 저장할 수 있습니다.')
      } finally {
        if (!connected) disconnect()
        taskStep(null)
      }
    })
  }
  const [step, taskStep] = useState<'noise' | 'voice' | null>(null)
  const guidance =
    step === 'noise'
      ? '3초 동안 조용히 기다려 주세요'
      : step === 'voice'
        ? '5초 동안 평소 목소리로 말해 주세요'
        : ''
  return {
    connect,
    disconnect,
    connected,
    device,
    devices,
    monitoring,
    mic,
    monitor,
    calibrate,
    guidance,
    profile,
    saveProfile,
  }
}
