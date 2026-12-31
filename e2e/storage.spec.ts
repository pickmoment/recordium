import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const saved = (page: Page) => expect(page.locator('.saved')).toHaveText('저장됨')
async function inspect(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const req = indexedDB.open('recordium')
      req.onsuccess = () => ok(req.result)
      req.onerror = () => no(req.error)
    })
    function get(store: string, key: string) {
      return new Promise<any>((ok, no) => {
        const req = db.transaction(store).objectStore(store).get(key)
        req.onsuccess = () => ok(req.result)
        req.onerror = () => no(req.error)
      })
    }
    try {
      const id = await get('settings', 'current')
      const meta = await get('projects', id)
      const peaks = await get('audio', 'peaks/' + id)
      const source = meta.sources[0]
      const blob: Blob = navigator.storage.getDirectory
        ? await (
            await (
              await (await navigator.storage.getDirectory()).getDirectoryHandle('pcm')
            ).getFileHandle(source.key)
          ).getFile()
        : await get('audio', source.key)
      const header = new Uint8Array(await blob.slice(0, 42).arrayBuffer())
      return {
        source,
        count: meta.sources.length,
        clips: meta.track.clips.length,
        duration: meta.duration,
        signature: String.fromCharCode(...header.subarray(0, 4)),
        bits: 1 + ((header[20] & 1) << 4) + (header[21] >> 4),
        bytes: blob.size,
        peakBytes: peaks.values.byteLength,
      }
    } finally {
      db.close()
    }
  })
}

test('FLAC storage shares sources across offline edits and persists waveform peaks', async ({
  page,
  context,
}) => {
  page.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) console.log(msg.text())
  })
  await page.goto('./')
  await saved(page)
  const before = await inspect(page)
  await page.getByRole('button', { name: '설정', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('FLAC 24비트')
  await page.keyboard.press('Escape')
  expect(before.signature).toBe('fLaC')
  expect(before.bits).toBe(24)
  expect(before.bytes).toBeLessThan(before.source.frames * 3)
  expect(before.peakBytes).toBe(4 * Math.ceil(before.source.frames / 128))
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await saved(page)
  const box = (await page.locator('.tl-lane canvas').boundingBox())!
  await page.mouse.move(box.x + 80, box.y + 75)
  await page.mouse.down()
  await page.mouse.move(box.x + 240, box.y + 75, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: '선택 구간 삭제', exact: true }).click()
  await expect(page.locator('.time-sub')).not.toContainText('00:22')
  await saved(page)
  const after = await inspect(page)
  expect(after.source).toEqual(before.source)
  expect(after.count).toBe(1)
  expect(after.clips).toBeGreaterThan(1)
  expect(after.duration).toBeLessThan(before.duration)
  await page.reload()
  await saved(page)
  expect(await inspect(page)).toEqual(after)
  await page.getByRole('button', { name: '내보내기', exact: true }).click()
  await page.getByLabel('파일 형식').selectOption('flac')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '오디오 내보내기' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.flac$/)
  const bytes = await readFile(await file.path())
  expect(bytes.toString('ascii', 0, 4)).toBe('fLaC')
  expect(bytes.readUInt32BE(22)).toBe(Math.round(after.duration * 48000))
})

test('IndexedDB-only environments can reload compressed recordings', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator.storage, 'getDirectory', { value: undefined }),
  )
  await page.goto('./')
  await saved(page)
  const initial = await inspect(page)
  expect(initial.signature).toBe('fLaC')
  await page.reload()
  await saved(page)
  expect(await inspect(page)).toEqual(initial)
})

test('long sources reload across FLAC part boundaries with no extra copy for the source take', async ({
  page,
}) => {
  await page.goto('./')
  await saved(page)
  await page.locator('input[type=file]').evaluate((element: HTMLInputElement) => {
    const frames = 48000 * 61 + 719
    const bytes = new ArrayBuffer(frames * 2 + 44)
    const view = new DataView(bytes)
    const tag = (at: number, text: string) =>
      new Uint8Array(bytes, at, text.length).set(new TextEncoder().encode(text))
    tag(0, 'RIFF')
    view.setUint32(4, bytes.byteLength - 8, true)
    tag(8, 'WAVEfmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, 48000, true)
    view.setUint32(28, 96000, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    tag(36, 'data')
    view.setUint32(40, frames * 2, true)
    const pcm = new Int16Array(bytes, 44)
    for (let i = 0; i < frames; i++) pcm[i] = 12000 * Math.sin(i * 0.014)
    const files = new DataTransfer()
    files.items.add(new File([bytes], 'long.wav', { type: 'audio/wav' }))
    element.files = files.files
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.locator('h1')).toHaveText('long')
  await saved(page)
  const before = await inspect(page)
  expect(before.source.encoding.parts).toHaveLength(2)
  expect(before.count).toBe(1)
  expect(before.source.frames).toBe(48000 * 61 + 719)
  await page.reload()
  await saved(page)
  expect(await inspect(page)).toEqual(before)
})
