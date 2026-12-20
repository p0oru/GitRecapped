import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { login, opponent, useApi, year } from './fixtures'

async function inspect(page: Page, info: TestInfo, name: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, `${name} page-wide horizontal overflow`).toBeLessThanOrEqual(1)
  if (!['chromium', 'mobile'].includes(info.project.name)) return
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true, animations: 'disabled' })
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(axe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([])
}

test('battle form rejects duplicate names, compares profiles, and shares the result', async ({ page }, info) => {
  const api = await useApi(page)
  await page.goto('.')
  await page.getByRole('button', { name: 'Compare profiles', exact: true }).click()
  const first = page.getByRole('textbox', { name: 'First username' })
  const second = page.getByRole('textbox', { name: 'Second username' })
  const compare = page.getByRole('button', { name: 'Compare profiles', exact: true })
  await expect(first).toBeVisible()
  await inspect(page, info, 'battle-form')
  await first.fill(login)
  await second.fill(login.toUpperCase())
  await compare.click()
  await expect(page.getByRole('alert')).toContainText('different profiles')
  await second.fill(opponent)
  await page.getByRole('combobox', { name: 'Year' }).selectOption(String(year))
  await compare.click()
  await expect(page.getByRole('heading', { name: 'Head to head' })).toBeVisible()
  await expect(page.getByRole('heading', { name: `@${login}` })).toBeVisible()
  await expect(page.getByRole('heading', { name: `@${opponent}` })).toBeVisible()
  await expect(page.getByText('Tie', { exact: true }).first()).toBeVisible()
  await expect(page.getByText(`@${login} leads`, { exact: true }).first()).toBeVisible()
  expect(api.recaps.map(request => request.user).sort()).toEqual([login, opponent].sort())
  expect(api.recaps.every(request => request.year === year && !request.private && !request.authorization)).toBe(true)
  await inspect(page, info, 'battle-results')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Head to head' })).toBeVisible()

  await page.getByRole('button', { name: 'Share battle' }).click()
  const dialog = page.getByRole('dialog', { name: 'Share battle' })
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download PNG' }).click()])
  expect(download.suggestedFilename()).toMatch(/\.png$/)
  await dialog.getByRole('button', { name: 'Link', exact: true }).click()
  const url = new URL(await dialog.getByRole('textbox', { name: 'Public battle link' }).inputValue())
  expect(Object.fromEntries(url.searchParams)).toEqual({ user: login, vs: opponent, year: String(year) })
  const socialTargets = ['LinkedIn', 'X', 'Reddit', 'WhatsApp']
  for (const name of socialTargets) await expect(dialog.getByRole('link', { name, exact: true })).toHaveAttribute('href', /^https:\/\//)
})

test('methodology and privacy are reachable, readable, and reloadable', async ({ page }, info) => {
  await useApi(page)
  await page.goto('.')
  await page.getByRole('button', { name: 'Read the methodology' }).click()
  await expect(page.getByRole('heading', { name: 'How we count', level: 1 })).toBeVisible()
  await expect(page).toHaveURL(/\?page=methodology/)
  await inspect(page, info, 'methodology')
  await page.goBack()
  await page.getByRole('button', { name: 'Read the privacy policy' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/privacy/i)
  await expect(page).toHaveURL(/\?page=privacy/)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/privacy/i)
  await inspect(page, info, 'privacy')
})
