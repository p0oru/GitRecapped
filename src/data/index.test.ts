import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchDataset, fetchYear } from './index'
import { yearPeriods } from './github'
import { parseCalendar, parseMonth } from './public'

const january = { year: 2024, from: '2024-01-01', through: '2024-01-02' }
const actor = { login: 'test-user', avatar_url: 'https://avatars.githubusercontent.com/u/1' }

function calendar(year: string, count = 2) {
  return `
    <td id="d1" data-date="${year}-01-01" data-level="0"></td>
    <td id="d2" data-date="${year}-01-02" data-level="4"></td>
    <tool-tip for="d2">${count} contributions on January 2nd.</tool-tip>
    <tool-tip for="d1">No contributions on January 1st.</tool-tip>`
}

function timeline(year: string) {
  return `
    <div class="contribution-activity-listing float-left">
      <h3>January <span>${year}</span></h3>
      <details><summary>Created 2 commits in 1 repository</summary>
        <a href="/test-user/repo/commits?author=test-user">2 commits</a>
      </details>
    </div>
    <form class="ajax-pagination-form more" data-from="${year}-01-01" data-to="${year}-01-02"></form>`
}

function collection(year: number) {
  return {
    contributionCalendar: { weeks: [{ contributionDays: [
      { date: `${year}-01-01`, contributionCount: 4 },
      { date: `${year}-01-02`, contributionCount: 10 },
    ] }] },
    totalCommitContributions: 11,
    totalPullRequestContributions: 2,
    totalIssueContributions: 1,
    totalPullRequestReviewContributions: 0,
    privateRepository: { name: 'secret-company/private-repo' },
  }
}

let seen: { url: URL; headers: Headers; body: string | null }[]
let privateLogin: string
let invalidTimeline: boolean
let restLimit: boolean
let webLimit: boolean

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2024-01-02T12:01:00Z'))
  seen = []
  privateLogin = actor.login
  invalidTimeline = false
  restLimit = false
  webLimit = false
  vi.stubGlobal('fetch', vi.fn(async (target: string, init?: RequestInit) => {
    const url = new URL(target)
    const { pathname, searchParams } = url
    seen.push({ url, headers: new Headers(init?.headers), body: typeof init?.body === 'string' ? init.body : null })
    if (pathname === '/graphql') return Response.json({
      data: { viewer: { login: privateLogin, current: collection(2024), previous: collection(2023) } },
    })
    if (url.host === 'github.com') {
      if (webLimit) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
      if (pathname.endsWith('/commits')) return Response.json({ payload: { commitsRoute: {
        commitGroups: [{ commits: [
          { oid: 'fixture-1', authoredDate: '2024-01-01T23:00:00-08:00', authors: [actor] },
          { oid: 'fixture-2', authoredDate: '2024-01-02T23:00:00-08:00', authors: [actor] },
        ] }],
      } } })
      const year = searchParams.get('from')!.slice(0, 4)
      if (pathname.endsWith('/contributions')) return new Response(calendar(year))
      return new Response(invalidTimeline ? '<h3>January 2024</h3>' : timeline(year))
    }
    if (pathname === '/users/test-user') return Response.json({
      ...actor, name: 'Test User', created_at: '2022-02-02T00:00:00Z', type: 'User',
    }, { headers: restLimit ? { 'x-ratelimit-remaining': '0' } : {} })
    if (pathname.endsWith('/languages')) return Response.json({ TypeScript: 1200, CSS: 800 })
    if (pathname === '/search/issues') return Response.json({ total_count: 1, incomplete_results: false })
    if (pathname.endsWith('/events/public')) return Response.json([])
    if (pathname === '/repos/test-user/repo/commits') {
      const date = searchParams.get('since')?.startsWith('2024') ? '2024-01-02' : '2023-01-02'
      return Response.json([{ sha: 'one', author: actor, commit: { author: { date: `${date}T01:00:00Z` } } }], {
        headers: date.startsWith('2024') ? {
          link: '<https://api.github.com/repositories/37/commits?page=2>; rel="next"',
        } : {},
      })
    }
    if (pathname.endsWith('/commits')) {
      return Response.json([
        { sha: 'one', author: actor, commit: { author: { date: '2024-01-02T01:00:00Z' } } },
        { sha: 'two', author: actor, commit: { author: { date: '2024-01-02T02:00:00Z' } } },
        { sha: 'three', author: { login: 'someone-else' }, commit: { author: { date: '2024-01-02T03:00:00Z' } } },
        { sha: 'four', author: actor, commit: { author: { date: '2023-12-31T23:59:00Z' } } },
      ], { headers: { link: '<https://api.github.com/repositories/37/commits?page=3>; rel="next"' } })
    }
    return new Response(null, { status: 404 })
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('public normalization', () => {
  it('pairs exact tooltip counts with UTC dates and rejects incomplete calendars', () => {
    expect(parseCalendar(calendar('2024', 1234).replace('1234', '1,234'), january)).toEqual([
      { date: '2024-01-01', count: 0 }, { date: '2024-01-02', count: 1234 },
    ])
    expect(parseCalendar(calendar('2024'), { ...january, through: '2024-01-03' })).toBeNull()
  })

  it('uses matching prior dates and clamps February 29', () => {
    expect(yearPeriods(2024, new Date('2024-02-29T23:59:59Z')).previous.through).toBe('2023-02-28')
    expect(yearPeriods(2023, new Date('2024-02-29T23:59:59Z')).previous.through).toBe('2022-12-31')
  })

  it('uses a featured PR outside the rollup and detects capped repository detail', () => {
    const fragment = timeline('2024').replace('</details>', `</details>
      <h4>Created a pull request in owned/main that received 2 comments</h4>
      <a href="/owned/main/pull/1">example</a>
      <details><summary>Opened 2 other pull requests in 1 repository</summary>
        <details><summary><a>owned/main</a> 1 closed 1 merged</summary><a href="/owned/main/pull/2">one</a></details>
      </details>
      <details><summary>Reviewed 12 pull requests in 2 repositories</summary>
        <details><summary><a>another/person</a> 10 pull requests</summary></details>
      </details>`)
    const parsed = parseMonth(fragment, january)
    expect(parsed?.counts).toMatchObject({ prs: 3, reviews: 12, commits: 2 })
    expect(parsed?.repos.get('owned/main')?.count).toBe(3)
    expect(parsed?.detailed).toBe(false)
    expect(parseMonth(fragment, { ...january, through: '2024-01-03' })).toBeNull()
  })

  it('distinguishes private-only public outlines from a missing timeline', () => {
    const fragment = timeline('2024').replace(/<details>[\s\S]*?<\/details>/, '')
    expect(parseMonth(fragment, january, true)).toBeNull()
    const privateOnly = fragment.replace('</h3>', '</h3><span>1 contribution in private repositories</span>')
    expect(parseMonth(privateOnly, january, true)?.counts.commits).toBe(0)
  })
})

describe('data fetches', () => {
  it('deduplicates shared metadata, paginates public timestamps and uses the merge date', async () => {
    const data = await fetchDataset('test-user', 2024, { token: 'ignore-without-opt-in' })
    expect(data.current).toMatchObject({ year: 2024, commits: 2, merged: 1, repoCount: 1 })
    expect(data.previous).toMatchObject({ through: '2023-01-02' })
    expect(data.current.timestamps).toEqual(['2024-01-02T01:00:00.000Z', '2024-01-02T02:00:00.000Z'])
    expect(seen.filter(entry => entry.url.pathname.endsWith('/languages'))).toHaveLength(1)
    expect(seen.filter(entry => entry.url.pathname === '/repositories/37/commits')).toHaveLength(1)
    expect(seen.some(entry => entry.url.searchParams.get('q')?.includes('merged:2024-01-01..2024-01-02'))).toBe(true)
    expect(seen.every(entry => !entry.headers.has('Authorization'))).toBe(true)
  })

  it('keeps the calendar and marks unavailable metrics when a month fails', async () => {
    invalidTimeline = true
    const data = await fetchDataset('test-user', 2024)
    expect(data.current.days?.map(day => day.count)).toEqual([0, 2])
    expect(data.current.commits).toBeNull()
    expect(data.current.repoCount).toBeNull()
  })

  it('uses the public timeline when the REST core limit is exhausted', async () => {
    restLimit = true
    const data = await fetchYear('test-user', 2024)
    expect(data.current.commits).toBe(2)
    expect(data.current.repos[0]).toMatchObject({ name: 'test-user/repo', language: null })
    expect(data.current.timestamps).toEqual(['2024-01-02T07:00:00.000Z'])
    expect(data.previous).toBeNull()
    expect(seen.filter(entry => entry.url.host === 'api.github.com' &&
      entry.url.pathname !== '/search/issues')).toHaveLength(1)
  })

  it('surfaces a GitHub rate limit when no public activity can be loaded', async () => {
    webLimit = true
    await expect(fetchYear('test-user', 2024)).rejects.toMatchObject({ status: 429 })
    expect(seen.filter(entry => entry.url.host === 'github.com')).toHaveLength(1)
  })

  it('requests the signed-in viewer and maps only authorized aggregate fields', async () => {
    const data = await fetchDataset('test-user', 2024, { token: 'local-fixture-token', includePrivate: true })
    expect(data.privateIncluded).toBe(true)
    expect(data.current).toMatchObject({ source: 'graphql', commits: 11, prs: 2, issues: 1, repoCount: 1 })
    expect(data.current.days?.map(day => day.count)).toEqual([4, 10])
    expect(data.previous?.source).toBe('graphql')
    expect(JSON.stringify(data)).not.toContain('secret-company')
    const authorized = seen.filter(entry => entry.headers.has('Authorization'))
    expect(authorized).toHaveLength(1)
    expect(authorized[0].url.pathname).toBe('/graphql')
    expect(authorized[0].body).not.toContain('commitContributionsByRepository')
    privateLogin = 'another-user'
    await expect(fetchDataset('test-user', 2024, { token: 'local-fixture-token', includePrivate: true }))
      .rejects.toMatchObject({ status: 400 })
  })
})
