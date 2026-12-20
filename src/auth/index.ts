interface Session {
  available: boolean
  login: string | null
  error?: string
}

const sessionKey = 'gitrecapped.session'
const verifierKey = 'gitrecapped.signin'
const credential = /^[A-Za-z0-9_-]{43}$/
const signInError = 'GitHub sign-in could not finish. Try again from GitRecapped.'
const browserOptions = { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' } as const
let pending: { apiBase: string; result: Promise<Session> } | undefined
let generation = 0

function storage() {
  return window.sessionStorage
}

export function authHeaders(): Record<string, string> {
  try {
    const token = storage().getItem(sessionKey)
    return token && credential.test(token) ? { Authorization: `Bearer ${token}` } : {}
  } catch {
    return {}
  }
}

function base64url(buffer: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function revoke(apiBase: string, headers: Record<string, string>) {
  if (!apiBase || !headers.Authorization) return
  await fetch(`${apiBase}/api/auth/signout`, {
    ...browserOptions,
    method: 'POST',
    headers,
    keepalive: true,
    signal: AbortSignal.timeout(5000),
  })
}

export function signIn(apiBase: string): void {
  if (!apiBase) return
  const version = ++generation
  pending = undefined
  const begin = async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const verifier = base64url(bytes.buffer)
    const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    const headers = authHeaders()
    if (version !== generation) return
    storage().removeItem(sessionKey)
    storage().setItem(verifierKey, verifier)
    const url = new URL(`${apiBase}/api/auth/begin`)
    url.searchParams.set('challenge', challenge)
    // keepalive lets sign-out finish after the tab leaves for GitHub.
    void revoke(apiBase, headers).catch(() => undefined)
    window.location.assign(url.href)
  }
  void begin().catch(() => window.dispatchEvent(new CustomEvent('gitrecapped:auth-error', { detail: signInError })))
}

async function session(apiBase: string, version: number): Promise<Session> {
  const url = new URL(window.location.href)
  const ticket = url.hash.startsWith('#auth=') ? url.hash.slice('#auth='.length) : ''
  if (ticket) {
    url.hash = ''
    window.history.replaceState(window.history.state, '', url.href)
    try {
      const verifier = storage().getItem(verifierKey)
      storage().removeItem(verifierKey)
      if (!credential.test(ticket) || !verifier || !credential.test(verifier)) {
        return { available: true, login: null, error: signInError }
      }
      const result = await fetch(`${apiBase}/api/auth/exchange`, {
        ...browserOptions,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket, verifier }),
        signal: AbortSignal.timeout(8000),
      })
      if (!result.ok) return { available: true, login: null, error: signInError }
      const { session: token, login } = await result.json() as { session?: unknown; login?: unknown }
      if (typeof token !== 'string' || !credential.test(token) || typeof login !== 'string') {
        return { available: true, login: null, error: signInError }
      }
      if (version !== generation) {
        await revoke(apiBase, { Authorization: `Bearer ${token}` }).catch(() => undefined)
        return { available: true, login: null }
      }
      storage().setItem(sessionKey, token)
      return { available: true, login }
    } catch {
      return { available: true, login: null, error: signInError }
    }
  }
  try {
    const headers = authHeaders()
    const result = await fetch(`${apiBase}/api/auth/session`, {
      ...browserOptions,
      headers,
      signal: AbortSignal.timeout(5000),
    })
    if (!result.ok) return { available: false, login: null }
    const state = await result.json() as Session
    if (version !== generation) return { available: state.available, login: null }
    if (!state.login && headers.Authorization === authHeaders().Authorization && headers.Authorization) {
      storage().removeItem(sessionKey)
    }
    return state
  } catch {
    return { available: false, login: null }
  }
}

export function getSession(apiBase: string): Promise<Session> {
  if (!apiBase) return Promise.resolve({ available: false, login: null })
  if (pending?.apiBase === apiBase) return pending.result
  const result = session(apiBase, generation).finally(() => {
    if (pending?.result === result) pending = undefined
  })
  pending = { apiBase, result }
  return result
}

export async function signOut(apiBase: string): Promise<void> {
  generation++
  pending = undefined
  const headers = authHeaders()
  try {
    storage().removeItem(sessionKey)
    storage().removeItem(verifierKey)
  } catch {
    return
  }
  await revoke(apiBase, headers).catch(() => undefined)
}
