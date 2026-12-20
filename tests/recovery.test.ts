import { it, expect, vi, afterEach } from 'vitest'
import { GitHub } from '../src/data/github'
import { emptyYear, publicYear } from '../src/data/public'
import { recoverSearch } from '../src/data/recovery'
import { analyze } from '../src/analytics'
import { demo } from '../src/demo'

const period = { from: '2025-01-01', through: '2025-01-02', year: 2025 }
const profile = { login: 'someone', name: null, avatar: '', createdAt: '2022-03-03' }
afterEach(() => vi.unstubAllGlobals())

it('requires a complete fallback calendar and never requests it for a private lookup', async () => {
  const days = [
    { date: '2025-01-01', count: 4 },
    { date: '2025-01-02', count: 1 },
  ]
  const request = vi.fn(async (url: string) =>
    url.startsWith('https://github-contributions-api.jogruber.de/')
      ? Response.json({ contributions: days })
      : new Response(null, { status: 429 }),
  )
  vi.stubGlobal('fetch', request)
  expect((await publicYear(new GitHub(), profile, period, false)).result.days).toBeNull()
  expect(request.mock.calls.every(([url]) => url.startsWith('https://github.com/'))).toBe(true)
  expect((await publicYear(new GitHub(), profile, period, true)).result.days).toEqual(days)
  days.pop()
  expect((await publicYear(new GitHub(), profile, period, true)).result.days).toBeNull()
})

it('keeps exact search counts separate from sampled project and time data', async () => {
  const hit = {
    sha: 'a',
    author: profile,
    repository: { full_name: 'someone/desk' },
    commit: { author: { date: '2025-01-01T18:55:00Z' } },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('/search/commits')
        ? Response.json({ items: [hit, hit], total_count: 215, incomplete_results: false })
        : Response.json({ items: [], total_count: 3, incomplete_results: true }),
    ),
  )
  const result = emptyYear(period)
  await recoverSearch(new GitHub(), profile, period, { result, items: [] })
  expect(result).toMatchObject({
    commits: 215,
    searchMetrics: true,
    repoCount: null,
    issues: null,
    prs: null,
  })
  expect(result.repos[0].count).toEqual(1)
  expect(result.timestamps).toHaveLength(1)
})

it('does not compare profile and search counts or incomplete language samples', () => {
  const dataset = demo(2025)
  dataset.current.searchMetrics = true
  const mixed = analyze(dataset, 'UTC')
  expect(mixed.changes.find((row) => row.label === 'Commits')?.delta).toBeNull()
  dataset.current.searchMetrics = false
  dataset.current.incompleteLanguages = true
  expect(analyze(dataset, 'UTC').changes.some((row) => row.label.endsWith(' share'))).toBe(false)
})
