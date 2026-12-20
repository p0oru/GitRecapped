import type { Page } from '@playwright/test'
import { analyze } from '../src/analytics'
import { renderCard } from '../src/share/card'
import type { Dataset, YearData } from '../src/types'

export const year = 2025
export const login = 'fixture-coder'
export const opponent = 'fixture-reviewer'
export const session = 'a'.repeat(43)

const avatarSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="#a184ff"/><circle cx="80" cy="64" r="30" fill="#0a0a0c"/><path d="M25 160a55 60 0 0 1 110 0" fill="#0a0a0c"/></svg>'
const avatar = `data:image/svg+xml,${encodeURIComponent(avatarSvg)}`

export function dataset(user: string, selectedYear: number, privateIncluded = false, empty = false): Dataset {
  function activity(period: number): YearData {
    const authored = user === opponent ? 2 : 5
    const start = Date.UTC(period, 0, 1)
    const length = (Date.UTC(period + 1, 0, 1) - start) / 86_400_000
    return {
      year: period,
      through: `${period}-12-31`,
      days: Array.from({ length }, (_, index) => ({
        date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
        count: empty || index % 13 >= 5 ? 0 : authored + (period === selectedYear ? index % 6 : 0),
      })),
      commits: empty ? 0 : 133 * authored,
      prs: empty ? 0 : 12 * authored,
      merged: empty ? 0 : 8 * authored,
      issues: empty ? 0 : 6 * authored,
      closed: empty ? 0 : 3 * authored,
      reviews: empty ? 0 : 10 * authored,
      repos: empty ? [] : [
        { name: `${user}/workbench`, language: 'TypeScript', count: 118, languages: { TypeScript: 6200, CSS: 1700 } },
        { name: 'community/toolbox', language: 'Rust', count: 34, languages: { Rust: 2100, HTML: 480 } },
      ],
      repoCount: empty ? 0 : 2,
      timestamps: empty ? [] : [`${period}-02-01T16:44:00Z`, `${period}-03-02T16:30:00Z`, `${period}-03-04T16:18:00Z`, `${period}-07-10T23:00:00Z`],
      contacts: empty ? [] : [{ login: 'fixture-maintainer', avatar, count: 9 }],
      notes: ['Predictable test fixture'],
      source: privateIncluded ? 'graphql' : 'public',
    }
  }

  return {
    profile: { login: user, name: user === login ? 'Fixture Coder' : null, avatar, createdAt: '2020-01-05T00:00:00Z' },
    current: activity(selectedYear),
    previous: activity(selectedYear - 1),
    privateIncluded,
  }
}

export async function useApi(page: Page, options: { signedIn?: boolean } = {}) {
  let signedIn = Boolean(options.signedIn)
  if (signedIn) await page.addInitScript((value) => {
    if (!sessionStorage.getItem('gitrecapped.qa-seeded')) {
      sessionStorage.setItem('gitrecapped.session', value)
      sessionStorage.setItem('gitrecapped.qa-seeded', '1')
    }
  }, session)

  const recaps: { user: string; year: number; private: boolean; authorization?: string }[] = []
  const cards: { user: string; theme: string | null; variant: string | null; authorization?: string }[] = []
  const exchanges: { ticket: string; verifier: string }[] = []
  const ticket = 'b'.repeat(43)
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
  }

  await page.route(/\/api\/(?:recap|card|auth\/[^/?]+)(?:\?|$)/, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const authorization = request.headers().authorization
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })
      return
    }
    if (url.pathname.endsWith('/auth/session')) {
      await route.fulfill({ headers, json: { available: true, login: signedIn && authorization === `Bearer ${session}` ? login : null } })
      return
    }
    if (url.pathname.endsWith('/auth/begin')) {
      const redirect = new URL(page.url())
      redirect.hash = `auth=${ticket}`
      await route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>location.replace(${JSON.stringify(redirect.href)})</script>` })
      return
    }
    if (url.pathname.endsWith('/auth/exchange')) {
      const exchange = request.postDataJSON() as { ticket: string; verifier: string }
      exchanges.push(exchange)
      signedIn = exchange.ticket === ticket && /^[A-Za-z0-9_-]{43}$/.test(exchange.verifier)
      await route.fulfill({ headers, status: signedIn ? 200 : 401, json: signedIn ? { login, session } : { error: 'Sign-in failed' } })
      return
    }
    if (url.pathname.endsWith('/auth/signout')) {
      signedIn = false
      await route.fulfill({ headers, json: { ok: true } })
      return
    }
    const user = url.searchParams.get('user') ?? ''
    if (url.pathname.endsWith('/card')) {
      const theme = url.searchParams.get('theme')
      const variant = url.searchParams.get('variant')
      cards.push({ user, theme, variant, authorization })
      const selectedYear = Number(url.searchParams.get('year'))
      const card = renderCard(analyze(dataset(user, selectedYear), 'UTC'), theme === 'light' ? 'light' : 'dark', variant === 'compact' ? 'compact' : 'full')
      await route.fulfill({ headers, contentType: 'image/svg+xml', body: card })
      return
    }
    const requestedYear = Number(url.searchParams.get('year'))
    const privateIncluded = url.searchParams.get('private') === '1'
    recaps.push({ user, year: requestedYear, private: privateIncluded, authorization })
    if (user === 'fixture-unavailable') {
      await route.fulfill({ headers, status: 503, json: { error: 'GitHub is temporarily unavailable. Try again.' } })
      return
    }
    if (privateIncluded && (!signedIn || user !== login || authorization !== `Bearer ${session}`)) {
      await route.fulfill({ headers, status: 403, json: { error: 'This profile cannot include private activity.' } })
      return
    }
    await route.fulfill({ headers, json: dataset(user, requestedYear, privateIncluded, user === 'fixture-empty') })
  })

  return { recaps, cards, exchanges, signedIn: () => signedIn }
}
