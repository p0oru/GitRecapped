import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { SLIDE_MS } from '../src/types'
import { login, useApi, year } from './fixtures'

const slides = [
  'welcome', 'year', 'month', 'streak', 'languages', 'schedule', 'projects', 'impact',
  'circle', 'archetype', 'dna', 'comparison', 'records', 'summary',
]

function activeSlide(page: Page, id: string) {
  return page.locator(`[data-slide="${id}"]`)
}

async function generate(page: Page, user: string) {
  await page.getByRole('textbox', { name: 'GitHub username' }).fill(user)
  await page.getByRole('button', { name: 'Generate recap' }).click()
}

async function fitViewport(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'page-wide horizontal overflow').toBeLessThanOrEqual(1)
}

async function screenshot(page: Page, info: TestInfo, name: string) {
  if (!['chromium', 'mobile'].includes(info.project.name)) return
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true, animations: 'disabled' })
}

async function audit(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([])
}

test('landing controls, preview, accessibility, and first-screen action', async ({ page }, info) => {
  await useApi(page)
  await page.goto('.')
  const generateButton = page.getByRole('button', { name: 'Generate recap' })
  await expect(generateButton).toBeInViewport()
  await expect(page.getByRole('link', { name: 'View the repository' })).toHaveAttribute('href', 'https://github.com/p0oru/GitRecapped')
  await expect(page.getByRole('button', { name: 'Sign in with GitHub' })).toBeEnabled()
  await fitViewport(page)
  await screenshot(page, info, 'landing')
  await audit(page)

  const preview = page.getByRole('region', { name: 'Animated recap preview' })
  await expect(preview.getByRole('status')).toContainText('1 / 3')
  await preview.getByRole('button', { name: 'Next preview' }).click()
  await expect(preview.getByRole('status')).toContainText('2 / 3')
  await preview.getByRole('button', { name: 'Previous preview' }).click()
  await expect(preview.getByRole('status')).toContainText('1 / 3')

  await generate(page, 'not--valid')
  await expect(page.getByRole('alert')).toContainText('GitHub username')
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toBeFocused()
})

test('historical lookup, direct shared URL, reload and demo isolation', async ({ page }) => {
  const fixture = await useApi(page)
  await page.goto('.')
  await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption(String(year))
  await generate(page, ` @${login} `)
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  await expect(fixture.recaps).toContainEqual({ user: login, year, private: false, authorization: undefined })
  const shared = new URL(page.url())
  expect(shared.searchParams.get('user')).toBe(login)
  expect(shared.searchParams.get('year')).toBe(String(year))
  await page.reload()
  await expect(activeSlide(page, 'welcome')).toBeVisible()

  await page.goto('?demo=1')
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  expect(fixture.recaps.every((request) => request.user === login)).toBe(true)
})

test('recovers from a failed request and renders a measured zero', async ({ page }) => {
  const fixture = await useApi(page)
  await page.goto('.')
  await generate(page, 'fixture-unavailable')
  await expect(page.getByRole('alert')).toContainText(/temporarily unavailable|try again/i)
  await generate(page, 'fixture-empty')
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  await page.getByRole('button', { name: /^Slide 2 of 14:/ }).click()
  await expect(activeSlide(page, 'year')).toContainText(/\b0\b/)
  expect(fixture.recaps.map((request) => request.user)).toEqual(['fixture-unavailable', 'fixture-empty'])
})

test('all 14 recap slides fit and pass axe', async ({ page }, info) => {
  test.setTimeout(150_000)
  await useApi(page)
  await page.goto(`?user=${login}&year=${year}`)
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  for (const [index, id] of slides.entries()) {
    await page.getByRole('button', { name: new RegExp(`^Slide ${index + 1} of 14:`) }).click()
    const slide = activeSlide(page, id)
    await expect(slide).toBeVisible()
    await expect(slide).toHaveAttribute('data-slide-index', String(index))
    await expect(slide.getByRole('heading').first()).toBeVisible()
    if (id === 'dna' || id === 'archetype') {
      await expect.poll(() => slide.locator('img').evaluateAll((imgs) => imgs.some(img => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0))).toBe(true)
    }
    if (id === 'schedule') {
      const zone = slide.getByRole('combobox', { name: 'Time zone' })
      await expect(slide).toContainText('16:00')
      await zone.selectOption('America/New_York')
      await expect(slide).toContainText('11:00')
      await zone.selectOption('UTC')
    }
    await fitViewport(page)
    const name = `${String(index + 1).padStart(2, '0')}-${id}`
    await screenshot(page, info, name)
    if (['chromium', 'mobile'].includes(info.project.name)) {
      const scrollable = await slide.evaluate((element) => element.scrollHeight - element.clientHeight > 8)
      if (scrollable) {
        await slide.evaluate((element) => element.scrollTo(0, element.scrollHeight))
        await screenshot(page, info, `${name}-bottom`)
        await slide.evaluate((element) => element.scrollTo(0, 0))
      }
    }
    if (info.project.name === 'chromium' || id === 'welcome' || id === 'summary') await audit(page)
  }
  await page.getByRole('button', { name: 'Replay', exact: true }).click()
  await expect(activeSlide(page, 'welcome')).toBeVisible()
})

test('keyboard navigation and autoplay respect pause', async ({ page }) => {
  test.setTimeout(60_000)
  await page.clock.install()
  await page.goto('?demo=1')
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(activeSlide(page, 'year')).toBeVisible()
  await page.keyboard.press('Home')
  await expect(activeSlide(page, 'welcome')).toBeVisible()

  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.clock.runFor(SLIDE_MS + 200)
  await expect(activeSlide(page, 'year')).toBeVisible()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.clock.runFor(SLIDE_MS + 200)
  await expect(activeSlide(page, 'year')).toBeVisible()

  await page.getByRole('button', { name: 'Enter full screen' }).click()
  await page.getByRole('button', { name: 'Exit full screen' }).click()
  await expect(page.getByRole('button', { name: 'Enter full screen' })).toBeVisible()
  await page.getByRole('button', { name: 'Skip to summary' }).click()
  await expect(activeSlide(page, 'summary')).toBeVisible()
  await page.keyboard.press('Home')
  await expect(activeSlide(page, 'welcome')).toBeVisible()
})

test('autoplay advances through every slide and holds the summary', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'One full simulated playback on Chromium')
  test.setTimeout(60_000)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install()
  await page.goto('?demo=1')
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  for (const id of slides.slice(1)) {
    await page.clock.runFor(SLIDE_MS + 100)
    await expect(activeSlide(page, id)).toBeVisible()
  }
  await page.clock.runFor(SLIDE_MS + 100)
  await expect(activeSlide(page, 'summary')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
})

test('touch swipe and tap navigate the story', async ({ page, context, isMobile }) => {
  test.skip(!isMobile, 'Uses Chromium touch input')
  await page.goto('?demo=1')
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  await page.getByRole('button', { name: 'Next slide' }).tap()
  const activity = activeSlide(page, 'year')
  await expect(activity).toBeVisible()
  const box = await activity.boundingBox()
  if (!box) throw new Error('The story stage has no bounding box')
  const cdp = await context.newCDPSession(page)
  const y = Math.round(box.y + Math.min(box.height / 2, 200))
  const start = Math.round(box.x + box.width * 0.8)
  const end = Math.round(box.x + box.width * 0.2)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] })
  for (let i = 1; i <= 5; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(start + (end - start) * i / 5), y }] })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  await expect(activeSlide(page, 'month')).toBeVisible()
})

test('private opt-in sends an owned session and exposes no share or export', async ({ page }) => {
  const fixture = await useApi(page, { signedIn: true })
  await page.goto('.')
  const include = page.getByRole('checkbox', { name: /include private activity/i })
  await expect(include).not.toBeChecked()
  await include.check()
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue(login)
  await page.getByRole('button', { name: 'Generate recap' }).click()
  await expect(activeSlide(page, 'welcome')).toBeVisible()
  expect(fixture.recaps).toEqual([expect.objectContaining({ user: login, private: true, authorization: expect.stringMatching(/^Bearer /) })])
  expect(new URL(page.url()).searchParams.has('private')).toBe(false)
  await page.getByRole('button', { name: 'Skip to summary' }).click()
  await expect(activeSlide(page, 'summary')).toBeVisible()
  await expect(page.getByRole('button', { name: /share|download|export|compare/i })).toHaveCount(0)
  expect(fixture.cards).toHaveLength(0)
  await page.getByRole('button', { name: 'Close recap' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in with GitHub' })).toBeVisible()
  await expect.poll(fixture.signedIn).toBe(false)
  expect(await page.evaluate(() => sessionStorage.getItem('gitrecapped.session'))).toBeNull()
})

test('sign-in returns to the site, exchanges its ticket, and signs out', async ({ page }) => {
  const fixture = await useApi(page)
  await page.goto('.')
  await page.getByRole('button', { name: 'Sign in with GitHub' }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  expect(fixture.exchanges).toHaveLength(1)
  expect(new URL(page.url()).hash).toBe('')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect.poll(fixture.signedIn).toBe(false)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in with GitHub' })).toBeEnabled()
})
