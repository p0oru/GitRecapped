import { afterEach, describe, expect, it, vi } from 'vitest'
import { authHeaders, getSession, signIn, signOut } from './index'

const api = 'https://gitrecapped-api.workers.dev'
const site = 'https://gitrecapped.puru.live/'
const ticket = 't'.repeat(43)
const verifier = 'v'.repeat(43)
const token = 'a'.repeat(43)

function fixture(hash = '') {
  const values = new Map<string, string>()
  const replaceState = vi.fn()
  const assign = vi.fn()
  vi.stubGlobal('window', {
    location: { href: `${site}${hash}`, assign },
    history: { state: null, replaceState },
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  })
  return { values, replaceState, assign }
}

afterEach(() => vi.unstubAllGlobals())

describe('browser sign-in', () => {
  it('strips the fragment, exchanges it once, and retains only the app credential', async () => {
    const { values, replaceState } = fixture(`#auth=${ticket}`)
    values.set('gitrecapped.signin', verifier)
    const request = vi.fn(async (_url: string, _options: RequestInit) => Response.json({ session: token, login: 'Alice' }))
    vi.stubGlobal('fetch', request)
    const sessions = await Promise.all([getSession(api), getSession(api)])
    expect(sessions).toEqual([{ available: true, login: 'Alice' }, { available: true, login: 'Alice' }])
    expect(request).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledWith(`${api}/api/auth/exchange`, expect.objectContaining({
      method: 'POST',
      credentials: 'omit',
      body: JSON.stringify({ ticket, verifier }),
    }))
    expect(replaceState).toHaveBeenCalledWith(null, '', site)
    expect(values.get('gitrecapped.signin')).toBeUndefined()
    expect(authHeaders()).toEqual({ Authorization: `Bearer ${token}` })

    const closing = signOut(api)
    expect(authHeaders()).toEqual({})
    await closing
    expect(request).toHaveBeenLastCalledWith(`${api}/api/auth/signout`, expect.objectContaining({
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }))
  })

  it('binds a sign-in to a verifier in the initiating tab', async () => {
    const { assign, values } = fixture()
    signIn(api)
    await vi.waitFor(() => expect(assign).toHaveBeenCalledOnce())
    const destination = new URL(assign.mock.calls[0][0])
    expect(destination.origin).toBe(api)
    expect(destination.pathname).toBe('/api/auth/begin')
    const proof = values.get('gitrecapped.signin')!
    expect(proof).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof))
    expect(destination.searchParams.get('challenge')).toBe(Buffer.from(hash).toString('base64url'))
    expect(destination.href).not.toContain(proof)
  })

  it('clears an expired credential', async () => {
    const { values } = fixture()
    values.set('gitrecapped.session', token)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ available: true, login: null })))
    expect(await getSession(api)).toEqual({ available: true, login: null })
    expect(authHeaders()).toEqual({})
  })
})
