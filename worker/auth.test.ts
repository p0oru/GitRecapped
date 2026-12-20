import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthStore, authRoute, getPrivateSession } from './auth'

const api = 'https://gitrecapped-api.workers.dev'
const site = new URL('https://gitrecapped.puru.live/')
const githubToken = 'ghu_testtoken'
const verifier = 'a'.repeat(43)

async function challenge(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Buffer.from(hash).toString('base64url')
}

function fixture() {
  const objects = new Map<unknown, AuthStore>()
  const env = {
    GITHUB_CLIENT_ID: 'app-id',
    GITHUB_CLIENT_SECRET: 'client-secret',
    SESSION_SECRET: 'session-secret'.repeat(3),
    AUTH_STORE: {
      idFromName: (name: string) => name,
      get(id: unknown) {
        if (!objects.has(id)) {
          const values = new Map<string, unknown>()
          const store = {
            async get<T>(key: string) { return values.get(key) as T | undefined },
            async put<T>(key: string, value: T) { values.set(key, value) },
            async delete(key: string) { return values.delete(key) },
          }
          let writes = Promise.resolve()
          objects.set(id, new AuthStore({ storage: {
            ...store,
            async setAlarm() {},
            transaction<T>(closure: (txn: typeof store) => Promise<T>) {
              const result = writes.then(() => closure(store))
              writes = result.then(() => undefined, () => undefined)
              return result
            },
          } }))
        }
        return objects.get(id)!
      },
    },
  }
  const deferred: Promise<unknown>[] = []
  const route = (path: string, init?: RequestInit) => {
    const request = new Request(`${api}/api/auth/${path}`, init)
    return authRoute(request, new URL(request.url), site, env, { waitUntil: (promise) => deferred.push(promise) })
  }
  return { env, route, deferred }
}

async function begin(route: ReturnType<typeof fixture>['route']) {
  const response = await route(`begin?challenge=${await challenge(verifier)}`)
  expect(response.status).toBe(303)
  const cookie = response.headers.get('Set-Cookie')!
  const oauth = new URL(response.headers.get('Location')!)
  expect(cookie).toContain('HttpOnly; SameSite=Lax; Max-Age=600; Secure')
  expect(oauth.origin).toBe('https://github.com')
  expect(oauth.searchParams.get('code_challenge_method')).toBe('S256')
  expect(oauth.searchParams.get('redirect_uri')).toBe(`${api}/api/auth/callback`)
  return { cookie: cookie.split(';')[0], oauth, state: oauth.searchParams.get('state') }
}

function exchange(ticket: string, proof = verifier): RequestInit {
  return {
    method: 'POST',
    headers: { Origin: site.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket, verifier: proof }),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('GitHub app sign-in', () => {
  it('enforces state, PKCE and one-time handoff, then clears the server session on sign-out', async () => {
    const { route, env, deferred } = fixture()
    const initial = await begin(route)
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      if (url === 'https://github.com/login/oauth/access_token') {
        const body = init.body as URLSearchParams
        expect(body.get('code')).toBe('testcode')
        expect(await challenge(body.get('code_verifier')!)).toBe(initial.oauth.searchParams.get('code_challenge'))
        return Response.json({ access_token: githubToken, expires_in: 28_800 })
      }
      if (url === 'https://api.github.com/user') {
        expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${githubToken}`)
        return Response.json({ login: 'Alice' })
      }
      expect(url).toBe('https://api.github.com/applications/app-id/token')
      expect(init.method).toBe('DELETE')
      return new Response(null, { status: 204 })
    })
    vi.stubGlobal('fetch', upstream)

    const callbackUrl = `callback?state=${initial.state}&code=testcode`
    expect((await route(callbackUrl)).headers.get('Location')).toBe(`${site.href}#auth=failed`)
    expect(upstream).not.toHaveBeenCalled()
    const callback = await route(callbackUrl, { headers: { Cookie: initial.cookie } })
    expect(callback.headers.get('Set-Cookie')).toContain('Max-Age=0')
    const destination = new URL(callback.headers.get('Location')!)
    expect(destination.origin).toBe(site.origin)
    expect(destination.search).toBe('')
    const ticket = destination.hash.slice('#auth='.length)
    expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await route(callbackUrl, { headers: { Cookie: initial.cookie } }).then((response) => response.headers.get('Location'))).toBe(`${site.href}#auth=failed`)
    expect((await route('exchange', exchange(ticket, 'b'.repeat(43)))).status).toBe(401)
    expect((await route('exchange', { ...exchange(ticket), headers: { Origin: 'https://elsewhere.test' } })).status).toBe(403)
    const attempts = await Promise.all([route('exchange', exchange(ticket)), route('exchange', exchange(ticket))])
    expect(attempts.map((response) => response.status).sort()).toEqual([200, 401])
    const response = attempts.find((result) => result.ok)!
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const client = await response.json()
    expect(client).toEqual({ session: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), login: 'Alice' })

    const headers = { Origin: site.origin, Authorization: `Bearer ${client.session}` }
    expect(await route('session', { headers }).then((result) => result.json())).toEqual({ available: true, login: 'Alice' })
    const request = new Request(api, { headers })
    expect(await getPrivateSession(request, env)).toEqual({ login: 'Alice', token: githubToken })
    expect((await route('signout', { method: 'POST', headers })).status).toBe(204)
    expect(await getPrivateSession(request, env)).toBeNull()
    await Promise.all(deferred)
    expect(upstream).toHaveBeenCalledTimes(3)
  })

  it('rejects a handoff with a non-expiring GitHub token', async () => {
    const { route } = fixture()
    const initial = await begin(route)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access_token: githubToken })))
    const response = await route(`callback?state=${initial.state}&code=testcode`, { headers: { Cookie: initial.cookie } })
    expect(response.headers.get('Location')).toBe(`${site.href}#auth=failed`)
  })
})
