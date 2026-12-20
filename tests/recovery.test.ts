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

it('recovers public JSON without sending credentials or contacting web-only endpoints', async () => {
  const { directPublic } = await import('../src/data/direct')
  const calendar = demo(2025).current.days
  const request = vi.fn(async (url: string, options: RequestInit) => {
    expect(options.credentials).toBe('omit')
    expect(options.referrerPolicy).toBe('no-referrer')
    expect(new Headers(options.headers).has('authorization')).toBe(false)
    if (url.includes('/users/'))
      return Response.json({ login: 'someone', type: 'User', created_at: '2025-01-01T00:00:00Z' })
    if (url.includes('/v4/')) return Response.json({ contributions: calendar })
    return Response.json({ items: [], incomplete_results: false, total_count: 0 })
  })
  vi.stubGlobal('fetch', request)
  const result = await directPublic('someone', 2025, new AbortController().signal)
  expect(result?.privateIncluded).toBe(false)
  expect(result?.current.days).toEqual(calendar)
  expect(
    request.mock.calls.every(([url]) =>
      ['api.github.com', 'github-contributions-api.jogruber.de'].includes(new URL(url).hostname),
    ),
  ).toBe(true)
})

it('keeps private failures and app rate limits out of the browser fallback', async () => {
  const { loadUser } = await import('../src/client')
  for (const [secret, message] of [
    [true, 'GitHub is limiting requests.'],
    [false, 'Too many requests.'],
  ] as const) {
    const request = vi.fn(async () => Response.json({ error: message }, { status: 429 }))
    vi.stubGlobal('fetch', request)
    await expect(loadUser('someone', 2025, secret, new AbortController().signal)).rejects.toThrow(message)
    expect(request).toHaveBeenCalledOnce()
  }
})

it('fills only missing public language and schedule samples', async () => {
  const { completePublicSamples } = await import('../src/data/direct')
  const dataset = demo(2025)
  dataset.current.source = 'public'
  dataset.current.incompleteLanguages = true
  dataset.current.repos[0].languages = {}
  dataset.current.timestamps = []
  const request = vi.fn(async (url: string) =>
    url.includes('/languages')
      ? Response.json({ TypeScript: 1000 })
      : Response.json([
          { sha: 'one', author: dataset.profile, commit: { author: { date: '2025-02-01T10:00:00Z' } } },
        ]),
  )
  vi.stubGlobal('fetch', request)
  await completePublicSamples({ ...dataset, privateIncluded: true }, new AbortController().signal)
  expect(request).not.toHaveBeenCalled()
  await completePublicSamples(dataset, new AbortController().signal)
  expect(request).toHaveBeenCalledTimes(2)
  expect(dataset.current.incompleteLanguages).toBe(false)
  expect(dataset.current.repos[0].languages).toEqual({ TypeScript: 1000 })
  expect(dataset.current.timestamps).toHaveLength(1)
})
