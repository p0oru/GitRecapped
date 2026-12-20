import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { SLIDE_MS } from '../src/types'
import { login, useApi, year } from './fixtures'

const run = promisify(execFile)

async function openShare(page: Page) {
  await page.goto(`?user=${login}&year=${year}`)
  await expect(page.locator('[data-slide="welcome"]')).toBeVisible()
  await page.getByRole('button', { name: /^Slide 14 of 14:/ }).click()
  await page.getByRole('button', { name: 'Share recap', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Share recap' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function pngDimensions(page: Page, button: Locator) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
  expect(download.suggestedFilename()).toMatch(/\.png$/)
  const path = await download.path()
  if (!path) throw new Error('The PNG download has no file path')
  const data = await readFile(path)
  expect(data.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  expect(data.subarray(12, 16).toString()).toBe('IHDR')
  expect(data.length).toBeGreaterThan(1024)
  return [data.readUInt32BE(16), data.readUInt32BE(20)]
}

test('share dialog generates summary, DNA, and slide PNGs', async ({ page }, info) => {
  test.setTimeout(60_000)
  await useApi(page)
  const dialog = await openShare(page)
  if (['chromium', 'mobile'].includes(info.project.name)) {
    await page.screenshot({ path: info.outputPath('share-images.png'), animations: 'disabled' })
  }
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([])

  const download = dialog.getByRole('button', { name: 'Download PNG' })
  const format = dialog.getByRole('combobox', { name: /format|resolution|size/i })
  const artwork = dialog.getByRole('combobox', { name: 'Image', exact: true })
  await artwork.selectOption({ label: 'Summary card' })
  await format.selectOption({ label: 'Square (1080 × 1080)' })
  expect(await pngDimensions(page, download)).toEqual([1080, 1080])
  await artwork.selectOption({ label: 'Coding DNA' })
  await format.selectOption({ label: 'Vertical (1080 × 1920)' })
  expect(await pngDimensions(page, download)).toEqual([1080, 1920])
  await artwork.selectOption({ label: 'Current slide' })
  await format.selectOption({ label: 'Landscape (1920 × 1080)' })
  expect(await pngDimensions(page, download)).toEqual([1920, 1080])
  await format.selectOption({ label: 'Social preview (1200 × 630)' })
  expect(await pngDimensions(page, download)).toEqual([1200, 630])
})

test('README preview follows theme and size and links to the shared recap', async ({ page, context }, info) => {
  const fixture = await useApi(page)
  const dialog = await openShare(page)
  await dialog.getByRole('button', { name: 'README' }).click()
  await dialog.getByRole('combobox', { name: 'Theme' }).selectOption({ label: 'Light' })
  await dialog.getByRole('combobox', { name: 'Card size' }).selectOption('compact')
  const markdown = dialog.getByRole('textbox', { name: /markdown/i })
  await expect(markdown).toHaveValue(/\[!\[.+\]\(.+\/api\/card\?.+theme=light&variant=compact.+\)\]\(.+\)/)
  const value = await markdown.inputValue()
  expect(value).toContain(`${login}'s ${year} GitRecapped`)
  expect(value).toContain(`user=${login}&year=${year}`)
  if (['chromium', 'mobile'].includes(info.project.name)) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await dialog.getByRole('button', { name: 'Copy Markdown' }).click()
    await expect(dialog.getByRole('status')).toContainText('Markdown copied')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value)
  }
  await expect.poll(() => fixture.cards).toContainEqual({ user: login, theme: 'light', variant: 'compact', authorization: undefined })
  if (['chromium', 'mobile'].includes(info.project.name)) {
    await page.screenshot({ path: info.outputPath('share-readme.png'), animations: 'disabled' })
  }
})

test('MP4 export cancels, then produces a playable full story', async ({ page, baseURL }, info) => {
  test.skip(process.env.GITRECAPPED_TEST_VIDEO !== '1' || info.project.name !== 'chromium', 'Enable full encoding with GITRECAPPED_TEST_VIDEO=1')
  test.setTimeout(320_000)
  await useApi(page)
  const dialog = await openShare(page)
  await dialog.getByRole('button', { name: 'Video' }).click()
  const exportButton = dialog.getByRole('button', { name: 'Export MP4' })
  await expect(exportButton).toBeEnabled({ timeout: 15_000 })
  await exportButton.click()
  await dialog.getByRole('button', { name: /cancel/i }).click()
  await expect(exportButton).toBeEnabled()
  const downloadPromise = page.waitForEvent('download', { timeout: 280_000 })
  await exportButton.click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.mp4$/)
  const filePath = info.outputPath('recap.mp4')
  await download.saveAs(filePath)
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath])
  const { streams, format } = JSON.parse(stdout)
  const video = streams.find((stream: { codec_type: string }) => stream.codec_type === 'video')
  expect(format.format_name).toContain('mp4')
  expect(Number(format.duration)).toBeCloseTo(14 * SLIDE_MS / 1000, 0)
  expect([video.width, video.height]).toEqual([1280, 720])
  expect(['h264', 'vp9']).toContain(video.codec_name)

  const sampleUrl = new URL('qa-video.mp4', baseURL).href
  await page.route(sampleUrl, (route) => route.fulfill({ path: filePath, contentType: 'video/mp4' }))
  const observation = await page.evaluate(async (src) => {
    const clip = document.createElement('video')
    clip.muted = true
    const objectUrl = URL.createObjectURL(await (await fetch(src)).blob())
    clip.src = objectUrl
    await new Promise<void>((resolve, reject) => {
      clip.addEventListener('loadeddata', () => resolve(), { once: true })
      clip.addEventListener('error', () => reject(new Error(clip.error?.message)), { once: true })
    })
    const frame = document.createElement('canvas')
    frame.width = 128
    frame.height = 72
    const context = frame.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    const snapshot = () => {
      context.drawImage(clip, 0, 0, frame.width, frame.height)
      return frame.toDataURL()
    }
    const first = snapshot()
    clip.currentTime = clip.duration / 2
    await new Promise<void>((resolve) => clip.addEventListener('seeked', () => resolve(), { once: true }))
    await clip.play()
    const deadline = performance.now() + 5000
    while (clip.currentTime <= clip.duration / 2 + 0.1 && performance.now() < deadline) {
      await new Promise(resolve => window.setTimeout(resolve, 100))
    }
    clip.pause()
    const result = { changed: snapshot() !== first, advanced: clip.currentTime > clip.duration / 2 }
    URL.revokeObjectURL(objectUrl)
    return result
  }, sampleUrl)
  expect(observation).toEqual({ changed: true, advanced: true })
})
