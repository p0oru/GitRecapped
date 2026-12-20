import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import type { Dataset } from '../src/types'

const live = process.env.GITRECAPPED_TEST_LIVE === '1'
const api = process.env.GITRECAPPED_TEST_API
const profiles = ['p0oru', 'octocat', 'torvalds']
const run = promisify(execFile)

test.describe('live deployment', () => {
  test.skip(!live || !api, 'Requires GITRECAPPED_TEST_LIVE=1 and GITRECAPPED_TEST_API')

  test('a public profile generates and reloads without mocked requests', async ({ page }, info) => {
    test.skip(!['chromium', 'mobile'].includes(info.project.name), 'Limit repeated calls to GitHub')
    test.setTimeout(95_000)
    const failedAssets: string[] = []
    page.on('response', response => {
      if (response.status() >= 400 && ['font', 'script', 'stylesheet'].includes(response.request().resourceType())) {
        failedAssets.push(response.url())
      }
    })
    await page.goto('.')
    await page.getByRole('textbox', { name: 'GitHub username' }).fill('p0oru')
    await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2025')
    await page.getByRole('button', { name: 'Generate recap' }).click()
    await expect(page.locator('[data-slide="welcome"]')).toContainText(/p0oru|puru/i, { timeout: 65_000 })
    await expect(page).toHaveURL(/\/\?[^#]*user=p0oru/)
    await page.reload()
    await expect(page.locator('[data-slide="welcome"]')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: 'Skip to summary' }).click()
    await expect(page.locator('[data-slide="summary"]')).toContainText(/p0oru/i)
    expect(failedAssets).toEqual([])
  })

  test('public datasets retain calendar totals and coverage across real users', async ({ request, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || isMobile, 'Limit requests to GitHub')
    test.setTimeout(180_000)
    const totals: number[] = []
    for (const user of profiles) {
      const response = await request.get(`${api}/api/recap`, { params: { user, year: '2025' }, timeout: 55_000 })
      expect(response.ok(), `${user} returned ${response.status()}`).toBe(true)
      const result: Dataset = await response.json()
      expect(result.profile.login.toLowerCase()).toBe(user)
      expect(result.privateIncluded).toBe(false)
      expect(result.current.year).toBe(2025)
      expect(result.current.source).toBe('public')
      expect(result.current.days, `${user} calendar`).not.toBeNull()
      const dates = result.current.days ?? []
      expect(dates.length).toBeGreaterThan(0)
      expect(dates.every(({ date, count }) => date.startsWith('2025-') && Number.isInteger(count) && count >= 0)).toBe(true)
      expect(new Set(dates.map(({ date }) => date)).size).toBe(dates.length)
      totals.push(dates.reduce((sum, day) => sum + day.count, 0))
    }
    expect(new Set(totals).size).toBeGreaterThan(1)
  })

  test('public README SVG renders, caches, and works as GitHub Markdown', async ({ request, page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || isMobile, 'Limit requests to GitHub')
    test.setTimeout(100_000)
    const image = `${api}/api/card?user=p0oru&year=2025&theme=dark&variant=compact`
    const response = await request.get(image, { timeout: 55_000 })
    expect(response.ok()).toBe(true)
    expect(response.headers()['content-type']).toContain('image/svg+xml')
    expect(response.headers()['cache-control']).toMatch(/\b(?:s-maxage|max-age)=\d+/)
    const svg = await response.text()
    expect(svg).toMatch(/<svg\b/)
    expect(svg).toContain('@p0oru')
    const repeated = await request.get(image)
    expect(await repeated.text()).toBe(svg)

    const recap = 'https://gitrecapped.puru.live/?user=p0oru&year=2025'
    const markdown = `[![p0oru's 2025 GitRecapped](<${image}>)](<${recap}>)`
    let html: string
    if (process.env.GITRECAPPED_TEST_GH_CLI === '1') {
      const rendered = await run('gh', ['api', 'markdown', '--method', 'POST', '-f', `text=${markdown}`, '-f', 'mode=gfm'], { timeout: 15_000 })
      html = rendered.stdout
    } else {
      const response = await request.post('https://api.github.com/markdown', { data: { text: markdown, mode: 'gfm' }, timeout: 15_000 })
      expect(response.ok(), `GitHub Markdown returned ${response.status()}`).toBe(true)
      html = await response.text()
    }
    const parsed = await page.evaluate(async ({ text, svg }) => {
      const document = new DOMParser().parseFromString(text, 'text/html')
      const img = document.querySelector('img')
      const card = new Image()
      card.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
      await card.decode()
      return { href: document.querySelector('a')?.getAttribute('href'), src: img?.getAttribute('data-canonical-src') ?? img?.getAttribute('src'), width: card.naturalWidth }
    }, { text: html, svg })
    expect(parsed.href).toBe(recap)
    expect(parsed.src).toBe(image)
    expect(parsed.width).toBeGreaterThan(0)
  })
})
