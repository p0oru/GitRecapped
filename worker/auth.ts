const githubVersion = '2022-11-28'
const loginWindow = 10 * 60_000
const exchangeWindow = 2 * 60_000
const sessionWindow = 60 * 60_000
const credential = /^[A-Za-z0-9_-]{43}$/
const githubLogin = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/

interface LoginEntry {
  kind: 'login'
  expires: number
  challenge: string
  verifier: string
  callback: string
}

interface ExchangeEntry {
  kind: 'exchange'
  expires: number
  challenge: string
  login: string
  token: string
  sessionExpires: number
}

interface SessionEntry {
  kind: 'session'
  expires: number
  login: string
  token: string
}

type Entry = LoginEntry | ExchangeEntry | SessionEntry

interface Store {
  get<T>(key: string): Promise<T | undefined>
  put<T>(key: string, value: T): Promise<void>
  delete(key: string): Promise<boolean>
}

interface DurableStorage extends Store {
  transaction<T>(closure: (txn: Store) => Promise<T>): Promise<T>
  setAlarm(time: number): Promise<void>
}

interface DurableNamespace {
  idFromName(name: string): unknown
  get(id: unknown): { fetch(request: Request): Promise<Response> }
}

export interface AuthEnv {
  GITHUB_CLIENT_ID?: string
  GITHUB_CLIENT_SECRET?: string
  SESSION_SECRET?: string
  AUTH_STORE?: DurableNamespace
}

export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
}

export const jsonError = (error: string, status: number, headers?: HeadersInit) =>
  Response.json({ error }, { status, headers: headers ?? privateHeaders })

function base64url(buffer: ArrayBuffer | Uint8Array) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function unbase64url(value: string) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (byte) => byte.charCodeAt(0))
}

const encoder = new TextEncoder()
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)))
const digest = (value: string) => crypto.subtle.digest('SHA-256', encoder.encode(value))
const challengeFor = async (value: string) => base64url(await digest(value))

function secureCookie(request: Request, state: string, expires: number) {
  const url = new URL(request.url)
  const secure = url.protocol === 'https:'
  const name = `${secure ? '__Host-' : ''}gitrecapped-oauth`
  return {
    name,
    value: `${name}=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${expires}${secure ? '; Secure' : ''}`,
  }
}

function redirect(location: string, cookie?: string) {
  const headers = new Headers(privateHeaders)
  headers.set('Location', location)
  if (cookie) headers.set('Set-Cookie', cookie)
  return new Response(null, { status: 303, headers })
}

async function encryptionKey(secret: string) {
  return crypto.subtle.importKey('raw', await digest(secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
}

async function seal(value: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encryptionKey(secret), encoder.encode(value))
  return `${base64url(iv)}.${base64url(data)}`
}

async function open(value: string, secret: string) {
  const [iv, data] = value.split('.').map(unbase64url)
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await encryptionKey(secret), data)
  return new TextDecoder().decode(clear)
}

function configured(env: AuthEnv): env is Required<AuthEnv> {
  return Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.AUTH_STORE && (env.SESSION_SECRET?.length ?? 0) >= 32)
}

async function storeResponse(
  env: Required<AuthEnv>,
  kind: Entry['kind'],
  key: string,
  operation: 'set' | 'read' | 'consume',
  payload?: Entry | { proof?: string },
) {
  const id = env.AUTH_STORE.idFromName(`${kind}:${await challengeFor(key)}`)
  const stub = env.AUTH_STORE.get(id)
  return stub.fetch(new Request(`https://auth-store.internal/${operation}`, {
    method: 'POST',
    body: payload ? JSON.stringify(payload) : undefined,
  }))
}

async function storeEntry<T extends Entry>(
  env: Required<AuthEnv>,
  kind: T['kind'],
  key: string,
  operation: 'read' | 'consume',
  proof?: string,
): Promise<T | null> {
  const response = await storeResponse(env, kind, key, operation, proof ? { proof } : undefined)
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Session storage unavailable')
  return await response.json() as T
}

async function saveEntry(env: Required<AuthEnv>, key: string, entry: Entry) {
  const response = await storeResponse(env, entry.kind, key, 'set', entry)
  if (!response.ok) throw new Error('Session storage unavailable')
}

export class AuthStore {
  private storage: DurableStorage

  constructor(state: { storage: DurableStorage }) {
    this.storage = state.storage
  }

  async fetch(request: Request) {
    const path = new URL(request.url).pathname
    if (path === '/set') {
      const entry = await request.json() as Entry
      await this.storage.setAlarm(entry.expires)
      await this.storage.put('entry', entry)
      return new Response(null, { status: 204 })
    }
    const body = request.body ? await request.json() as { proof?: string } : {}
    const entry = await this.storage.transaction(async (txn) => {
      const record = await txn.get<Entry>('entry')
      if (!record || record.expires <= Date.now()) return null
      if (record.kind === 'exchange' && record.challenge !== body.proof) return null
      if (path === '/consume') await txn.delete('entry')
      return record
    })
    return entry ? Response.json(entry) : new Response(null, { status: 404 })
  }

  async alarm() {
    await this.storage.delete('entry')
  }
}

function sessionKey(request: Request) {
  const auth = request.headers.get('authorization')
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(auth ?? '')
  return match?.[1]
}

export async function getPrivateSession(request: Request, env: AuthEnv) {
  const key = sessionKey(request)
  if (!key || !configured(env)) return null
  const entry = await storeEntry<SessionEntry>(env, 'session', key, 'read')
  return entry ? { login: entry.login, token: await open(entry.token, env.SESSION_SECRET) } : null
}

function apiHeaders(token?: string) {
  const headers = {
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': githubVersion,
    'User-Agent': 'GitRecapped',
  }
  return token ? { ...headers, Authorization: `Bearer ${token}` } : headers
}

async function exchangeCode(code: string, entry: LoginEntry, env: Required<AuthEnv>) {
  const result = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      code_verifier: entry.verifier,
      redirect_uri: entry.callback,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (!result.ok) throw new Error('GitHub authorization failed')
  const { access_token: token, expires_in: seconds } = await result.json() as {
    access_token?: string
    expires_in?: number
  }
  if (typeof token !== 'string' || !token.startsWith('ghu_') || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    throw new Error('GitHub did not return an expiring app token')
  }
  const profile = await fetch('https://api.github.com/user', {
    headers: apiHeaders(token),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (!profile.ok) throw new Error('GitHub profile unavailable')
  const { login } = await profile.json() as { login?: string }
  if (typeof login !== 'string' || !githubLogin.test(login)) throw new Error('GitHub login unavailable')
  return { login, token: await seal(token, env.SESSION_SECRET), sessionExpires: Date.now() + Math.min(seconds * 1000, sessionWindow) }
}

async function revoke(env: Required<AuthEnv>, entry: SessionEntry) {
  const token = await open(entry.token, env.SESSION_SECRET)
  await fetch(`https://api.github.com/applications/${encodeURIComponent(env.GITHUB_CLIENT_ID)}/token`, {
    method: 'DELETE',
    headers: {
      ...apiHeaders(),
      Authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ access_token: token }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
}

export async function authRoute(
  request: Request,
  url: URL,
  site: URL,
  env: AuthEnv,
  context: { waitUntil(promise: Promise<unknown>): void },
) {
  const operation = url.pathname.slice('/api/auth/'.length)
  const methods = { begin: 'GET', callback: 'GET', session: 'GET', exchange: 'POST', signout: 'POST' }
  if (!Object.hasOwn(methods, operation)) return jsonError('Unknown endpoint.', 404)
  const method = methods[operation as keyof typeof methods]
  if (request.method !== method) return jsonError('Method not allowed.', 405, { ...privateHeaders, Allow: method })

  if (operation === 'session') {
    const key = sessionKey(request)
    const available = configured(env)
    const entry = available && key ? await storeEntry<SessionEntry>(env, 'session', key, 'read') : null
    return Response.json({ available, login: entry?.login ?? null }, { headers: privateHeaders })
  }
  if (!configured(env)) return jsonError('GitHub sign-in is unavailable.', 503)

  if (operation === 'begin') {
    const challenge = url.searchParams.get('challenge')
    if (!challenge || !credential.test(challenge)) return jsonError('Invalid sign-in request.', 400)
    const state = random()
    const verifier = random()
    const expires = Date.now() + loginWindow
    const callback = new URL('/api/auth/callback', url).href
    await saveEntry(env, state, { kind: 'login', challenge, verifier, expires, callback })
    const github = new URL('https://github.com/login/oauth/authorize')
    github.search = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      redirect_uri: callback,
      state,
      code_challenge: await challengeFor(verifier),
      code_challenge_method: 'S256',
    }).toString()
    return redirect(github.href, secureCookie(request, state, loginWindow / 1000).value)
  }
  if (operation === 'callback') {
    const destination = new URL(site)
    destination.hash = 'auth=failed'
    const state = url.searchParams.get('state')
    const code = url.searchParams.get('code')
    const cookie = secureCookie(request, '', 0)
    const cookies = request.headers.get('cookie')?.split(/;\s*/) ?? []
    if (!state || !credential.test(state) || !cookies.includes(`${cookie.name}=${state}`)) return redirect(destination.href)
    try {
      const entry = await storeEntry<LoginEntry>(env, 'login', state, 'consume')
      if (entry && entry.callback === `${url.origin}${url.pathname}` && code && /^[A-Za-z0-9_-]{1,256}$/.test(code)) {
        const profile = await exchangeCode(code, entry, env)
        const ticket = random()
        await saveEntry(env, ticket, {
          ...profile,
          kind: 'exchange',
          expires: Math.min(Date.now() + exchangeWindow, profile.sessionExpires),
          challenge: entry.challenge,
        })
        destination.hash = `auth=${ticket}`
      }
    } catch {
      return redirect(destination.href, cookie.value)
    }
    return redirect(destination.href, cookie.value)
  }

  if (request.headers.get('origin') !== site.origin) return jsonError('Origin not allowed.', 403)
  if (operation === 'signout') {
    const key = sessionKey(request)
    if (key) {
      const entry = await storeEntry<SessionEntry>(env, 'session', key, 'consume')
      if (entry) context.waitUntil(revoke(env, entry).catch(() => undefined))
    }
    return new Response(null, { status: 204, headers: privateHeaders })
  }

  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return jsonError('Expected JSON.', 415)
  const body = await readExchange(request)
  if (typeof body?.ticket !== 'string' || typeof body.verifier !== 'string' || !credential.test(body.ticket) || !credential.test(body.verifier)) {
    return jsonError('Invalid sign-in exchange.', 400)
  }
  const entry = await storeEntry<ExchangeEntry>(env, 'exchange', body.ticket, 'consume', await challengeFor(body.verifier))
  if (!entry) return jsonError('Sign-in expired. Start again from GitRecapped.', 401)
  const key = random()
  await saveEntry(env, key, { kind: 'session', expires: entry.sessionExpires, login: entry.login, token: entry.token })
  return Response.json({ session: key, login: entry.login }, { headers: privateHeaders })
}

async function readExchange(request: Request): Promise<{ ticket?: unknown; verifier?: unknown } | null> {
  if (!request.body) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.length
      if (size > 256) {
        await reader.cancel()
        return null
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } catch {
    return null
  }
}
