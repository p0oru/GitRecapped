import { expect, test } from '@playwright/test'
import { useApi } from './fixtures'

test('production landing loads its assets under a mobile network budget', async ({ page, context }, info) => {
  test.skip(!process.env.GITRECAPPED_TEST_URL || info.project.name !== 'mobile', 'Runs against a built site in mobile Chromium')
  await useApi(page)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000, connectionType: 'cellular3g',
  })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })

  const failedAssets: string[] = []
  page.on('response', (response) => {
    if (response.status() >= 400 && ['font', 'script', 'stylesheet'].includes(response.request().resourceType())) {
      failedAssets.push(response.url())
    }
  })
  await page.goto('.')
  await expect(page.getByRole('button', { name: 'Generate recap' })).toBeInViewport({ timeout: 10_000 })
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const performance = await page.evaluate(() => {
    const resources = globalThis.performance.getEntriesByType('resource') as PerformanceResourceTiming[]
    const assets = resources.filter((entry) => new URL(entry.name).pathname.includes('/assets/'))
    const firstPaint = globalThis.performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0
    return {
      assetPaths: assets.map((entry) => new URL(entry.name).pathname),
      transferBytes: assets.reduce((total, entry) => total + entry.transferSize, 0),
      firstContentfulPaintMs: Math.round(firstPaint),
    }
  })
  await info.attach('mobile-performance.json', { body: JSON.stringify(performance, null, 2), contentType: 'application/json' })
  expect(failedAssets).toEqual([])
  expect(performance.assetPaths.length).toBeGreaterThan(0)
  expect(performance.assetPaths.every((name) => name.startsWith('/assets/'))).toBe(true)
  expect(performance.assetPaths.some((name) => /\.woff2$/.test(name))).toBe(true)
  expect(performance.assetPaths.some((name) => /\/(?:share|video|index[^/]*mediabunny)[.-]/i.test(name))).toBe(false)
  expect(performance.transferBytes).toBeLessThan(620_000)
  expect(performance.firstContentfulPaintMs).toBeGreaterThan(0)
  expect(performance.firstContentfulPaintMs).toBeLessThan(8_000)
})
