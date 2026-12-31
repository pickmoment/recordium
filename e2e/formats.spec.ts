import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('offline export has independent quality settings and playable files', async ({
  page,
  context,
}, info) => {
  page.on('console', (m) => {
    if (m.type() === 'error') console.warn(m.text())
  })
  await page.goto('./')
  await expect(page.locator('.saved')).toHaveText('저장됨')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.time-sub')).toContainText('00:22')
  const open = page.getByRole('button', { name: '내보내기', exact: true })
  const select = page.getByLabel('파일 형식')
  const options = [
    ['wav', '비트 깊이', '32', 'RIFF'],
    ['flac', '비트 깊이', '16', 'fLaC'],
    ['mp3', '비트레이트', '128', ''],
    ['m4a', '비트레이트', '96', 'ftyp'],
    ['aac', '비트레이트', '128', ''],
    ['opus', '비트레이트', '64', 'OpusHead'],
    ['webm', '비트레이트', '96', 'A_OPUS'],
    ['ogg', '품질 등급', '6', 'vorbis'],
  ]
  for (const [format, field, quality, tag] of options) {
    await open.click()
    await select.selectOption(format)
    const choice = page.getByLabel(field, { exact: true })
    await choice.selectOption(quality)
    if (format === 'mp3') {
      await expect(page.getByRole('dialog')).toContainText('0.4 MB')
      await select.selectOption('flac')
      await expect(page.getByLabel('비트 깊이')).toHaveValue('24')
      await select.selectOption('mp3')
      await expect(choice).toHaveValue('128')
      await page.setViewportSize({ width: 390, height: 844 })
      const dialog = page.getByRole('dialog')
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await page.screenshot({ path: info.outputPath('export-mobile.png') })
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    const output = page.waitForEvent('download', { timeout: 10000 })
    await page.getByRole('button', { name: '오디오 내보내기' }).click()
    const file = await output
    expect(file.suggestedFilename()).toMatch(new RegExp('[.]' + format + '$'))
    await file.saveAs(info.outputPath('sample.' + format))
    const bytes = await readFile(await file.path())
    if (tag) expect(bytes.subarray(0, 2048).includes(tag)).toBe(true)
    else expect(bytes[0]).toBe(0xff)
    if (format === 'flac') expect(1 + ((bytes[20] & 1) << 4) + (bytes[21] >> 4)).toBe(16)
    if (format === 'wav') expect(bytes.readUInt16LE(34)).toBe(32)
    if (format === 'mp3') expect(bytes.length).toBeLessThan(370000)
    const duration = await page.evaluate(
      async ({ base64, format }) => {
        const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        const ctx = new OfflineAudioContext(1, 1, 48000)
        try {
          const audio = await ctx.decodeAudioData(data.buffer)
          if (!audio.getChannelData(0).some((x) => Math.abs(x) > 0.01)) return 0
          return audio.duration
        } catch (error) {
          if (
            (format === 'aac' || format === 'm4a') &&
            !document
              .createElement('audio')
              .canPlayType(format === 'aac' ? 'audio/aac' : 'audio/mp4; codecs="mp4a.40.2"')
          )
            return null
          throw error
        }
      },
      { base64: bytes.toString('base64'), format },
    )
    if (format === 'm4a' && duration !== null) expect(duration).toBeGreaterThanOrEqual(22.79)
    if (duration !== null) expect(Math.abs(duration - 22.79)).toBeLessThan(0.12)
  }
})
