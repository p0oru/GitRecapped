import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Dataset } from '../src/types'
import { fetchDataset, fetchYear, GitHubDataError } from '../src/data'
import { getPrivateSession } from './auth'
import worker from './index'

vi.mock('../src/data', () => ({
  fetchDataset: vi.fn(),
  fetchYear: vi.fn(),
  GitHubDataError: class extends Error {
    constructor(public status: number, message: string) { super(message) }
  },
}))
vi.mock('../src/analytics', () => ({ analyze: vi.fn() }))
vi.mock('../src/share/card', () => ({ renderCard: () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }))
vi.mock('./auth', async (importOriginal) => ({
  ...await importOriginal<typeof import('./auth')>(),
  getPrivateSession: vi.fn(),
}))

const origin = 'https://gitrecapped.puru.live'
const api = 'https://gitrecapped-api.workers.dev'
const current: Dataset['current'] = {
  year: 2025,
  through: '2025-12-31',
  days: [{ date: '2025-01-01', count: 3 }],
  commits: 1,
  prs: 2,
  merged: 2,
  issues: 0,
  closed: 0,
  reviews: 0,
  repos: [],
  repoCount: 0,
  timestamps: [],
  contacts: [],
  notes: [],
  source: 'public',
}
const publicDataset: Dataset = {
  profile: { login: 'Alice', createdAt: '2024-01-01', name: null, avatar: '' },
  current,
  previous: null,
  privateIncluded: false,
}

function fixture() {
  const entries = new Map<string, Response>()
  const cache = {
    match: vi.fn(async (key: string) => entries.get(key)?.clone()),
    put: vi.fn(async (key: string, response: Response) => { entries.set(key, response) }),
  }
  vi.stubGlobal('caches', { default: cache })
  const limiter = vi.fn(async (_options: { key: string }) => ({ success: true }))
  const env = { PUBLIC_LIMIT: { limit: limiter }, AUTH_LIMIT: { limit: limiter } }
  const waitUntil = vi.fn()
  const request = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`${api}/api/${path}`, init), env, { waitUntil })
  return { request, cache, limiter, waitUntil }
}

beforeEach(() => {
  vi.mocked(fetchDataset).mockReset().mockResolvedValue(publicDataset)
  vi.mocked(fetchYear).mockReset().mockResolvedValue(publicDataset)
  vi.mocked(getPrivateSession).mockReset().mockResolvedValue(null)
})
afterEach(() => vi.unstubAllGlobals())

describe('public Worker endpoints', () => {
  it('uses the same public result for a recap and the subsequent README image', async () => {
    const { request } = fixture()
    await request('recap?user=alice&year=2025')
    const image = await request('card?user=alice&year=2025')
    expect(image.status).toBe(200)
    expect(fetchYear).not.toHaveBeenCalled()
    expect(fetchDataset).toHaveBeenCalledOnce()
  })
  it('normalizes public cache keys and excludes auth data from public lookups', async () => {
    const { request, cache, limiter } = fixture()
    const first = await request('recap?user=Alice&year=2025', { headers: { Origin: origin, Authorization: 'Bearer example' } })
    expect(first.status).toBe(200)
    expect(first.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    expect(first.headers.get('Cache-Control')).toMatch(/^public, max-age=\d+$/)
    expect(await first.json()).toEqual(publicDataset)
    const second = await request('recap?year=2025&user=ALICE&extra=ignored', { headers: { Origin: 'https://other.example' } })
    expect(second.headers.has('Access-Control-Allow-Origin')).toBe(false)
    expect(cache.put).toHaveBeenCalledTimes(1)
    expect(fetchDataset).toHaveBeenCalledOnce()
    expect(fetchDataset).toHaveBeenCalledWith('alice', 2025, { signal: expect.any(AbortSignal) })
    expect(getPrivateSession).not.toHaveBeenCalled()
    expect(limiter).toHaveBeenCalledOnce()
  })

  it('serves cacheable SVG for README requests and disallows explicit private cards', async () => {
    const { request } = fixture()
    const response = await request('card?user=Alice&year=2025&theme=light&variant=compact')
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8')
    expect(response.headers.get('Content-Security-Policy')).toContain('sandbox')
    expect(await response.text()).toMatch(/^<svg/)
    const head = await request('card?user=alice&year=2025&theme=light&variant=compact', { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect(fetchYear).toHaveBeenCalledExactlyOnceWith('alice', 2025)
    expect((await request('card?user=alice&year=2025&private=1')).status).toBe(400)
    expect(getPrivateSession).not.toHaveBeenCalled()
  })

  it('rejects invalid input and reports rate limits without caching errors', async () => {
    const { request, cache, limiter } = fixture()
    expect((await request('recap?user=alice/&year=2025')).status).toBe(400)
    expect((await request('recap?user=alice&year=0700')).status).toBe(400)
    limiter.mockResolvedValueOnce({ success: false })
    expect((await request('recap?user=alice&year=2025')).headers.get('Retry-After')).toBe('60')
    vi.mocked(fetchDataset).mockRejectedValueOnce(new GitHubDataError(404, 'GitHub account not found.'))
    expect((await request('recap?user=alice&year=2025')).status).toBe(404)
    expect(cache.put).not.toHaveBeenCalled()
  })

  it('uses a short cache lifetime when GitHub supplies only partial activity', async () => {
    const { request } = fixture()
    vi.mocked(fetchDataset).mockResolvedValueOnce({ ...publicDataset, current: { ...current, commits: null } })
    const response = await request('recap?user=alice&year=2025')
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60')
  })
})

describe('private Worker endpoint', () => {
  it('requires a session for the requested user and never reads or writes the public cache', async () => {
    const { request, cache, waitUntil } = fixture()
    const privateUrl = 'recap?user=alice&year=2025&private=1'
    expect((await request(privateUrl)).status).toBe(401)
    vi.mocked(getPrivateSession).mockResolvedValueOnce({ login: 'Bob', token: 'ghu_bob' })
    expect((await request(privateUrl)).status).toBe(403)
    expect(fetchDataset).not.toHaveBeenCalled()

    vi.mocked(getPrivateSession).mockResolvedValue({ login: 'Alice', token: 'ghu_alice' })
    vi.mocked(fetchDataset).mockResolvedValueOnce({ ...publicDataset, privateIncluded: true })
    const response = await request(privateUrl, { headers: { Origin: origin } })
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(fetchDataset).toHaveBeenCalledWith('alice', 2025, {
      token: 'ghu_alice',
      includePrivate: true,
      signal: expect.any(AbortSignal),
    })
    expect(await response.text()).not.toContain('ghu_alice')
    expect(await request(privateUrl, { headers: { Origin: 'https://other.example' } }).then((result) => result.status)).toBe(403)
    vi.mocked(fetchDataset).mockRejectedValueOnce(new Error('Private repository secret-org/sensitive-project'))
    const failed = await request(privateUrl)
    expect(failed.status).toBe(502)
    expect(await failed.text()).not.toContain('secret-org')
    expect(cache.match).not.toHaveBeenCalled()
    expect(cache.put).not.toHaveBeenCalled()
    expect(waitUntil).not.toHaveBeenCalled()
  })
})
