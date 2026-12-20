import { analyze } from '../src/analytics'
import { fetchDataset, fetchYear, GitHubDataError } from '../src/data'
import { renderCard } from '../src/share/card'
import { SITE } from '../src/types'
import { authRoute, getPrivateSession, jsonError, privateHeaders, type AuthEnv } from './auth'

export { AuthStore } from './auth'

interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

interface Env extends AuthEnv {
  SITE_URL?: string
  AUTH_LIMIT?: RateLimiter
  PUBLIC_LIMIT?: RateLimiter
}

interface Context {
  waitUntil(promise: Promise<unknown>): void
}

const allowedMethods = 'GET, HEAD, POST, OPTIONS'
const allowedHeaders = 'Authorization, Content-Type'
const loginPattern = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/
const svgSecurity = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox"

function cors(response: Response, request: Request, site: URL) {
  const headers = new Headers(response.headers)
  headers.append('Vary', 'Origin')
  headers.set('X-Content-Type-Options', 'nosniff')
  if (request.headers.get('Origin') === site.origin) {
    headers.set('Access-Control-Allow-Origin', site.origin)
    headers.set('Access-Control-Allow-Methods', allowedMethods)
    headers.set('Access-Control-Allow-Headers', allowedHeaders)
    headers.set('Access-Control-Expose-Headers', 'Retry-After')
    if (request.method === 'OPTIONS') headers.set('Access-Control-Max-Age', '600')
  }
  return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers })
}

async function allowed(limiter: RateLimiter | undefined, request: Request) {
  const key = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  return !limiter || (await limiter.limit({ key })).success
}

function rateLimited() {
  return jsonError('Too many requests. Try again in a minute.', 429, { ...privateHeaders, 'Retry-After': '60' })
}

function edgeCache() {
  return (globalThis.caches as CacheStorage & { default?: Cache } | undefined)?.default
}

async function route(request: Request, url: URL, site: URL, env: Env, context: Context) {
  const origin = request.headers.get('Origin')
  if (request.method === 'OPTIONS') {
    if (origin !== site.origin) return jsonError('Origin not allowed.', 403)
    return new Response(null, { status: 204 })
  }

  if (url.pathname.startsWith('/api/auth/')) {
    if (!await allowed(env.AUTH_LIMIT, request)) return rateLimited()
    return authRoute(request, url, site, env, context)
  }

  const isCard = url.pathname === '/api/card'
  if (!isCard && url.pathname !== '/api/recap') return jsonError('Unknown endpoint.', 404)
  if (request.method !== 'GET' && !(isCard && request.method === 'HEAD')) {
    return jsonError('Method not allowed.', 405, { ...privateHeaders, Allow: isCard ? 'GET, HEAD' : 'GET' })
  }
  const user = (url.searchParams.get('user') ?? '').trim().toLowerCase()
  const currentYear = new Date().getUTCFullYear()
  const inputYear = url.searchParams.get('year') ?? String(currentYear)
  const year = Number(inputYear)
  const theme = url.searchParams.get('theme') ?? 'dark'
  const variant = url.searchParams.get('variant') ?? 'full'
  const privacy = url.searchParams.get('private')
  if (!loginPattern.test(user) || user.length > 39) return jsonError('Enter a valid GitHub username.', 400)
  if (!/^\d{4}$/.test(inputYear) || year < 2007 || year > currentYear) return jsonError('Select an available GitHub year.', 400)
  if (privacy !== null && (isCard || privacy !== '1')) return jsonError('This URL does not support that privacy option.', 400)
  if (isCard && theme !== 'light' && theme !== 'dark') return jsonError('Choose a light or dark card theme.', 400)
  if (isCard && variant !== 'full' && variant !== 'compact') return jsonError('Choose a full or compact card.', 400)

  if (privacy === '1') {
    if (origin && origin !== site.origin) return jsonError('Origin not allowed.', 403)
    if (!await allowed(env.AUTH_LIMIT, request)) return rateLimited()
    const session = await getPrivateSession(request, env)
    if (!session) return jsonError('Sign in to include private activity.', 401)
    if (session.login.toLowerCase() !== user) return jsonError('Private activity is available for your account only.', 403)
    try {
      const data = await fetchDataset(user, year, { token: session.token, includePrivate: true, signal: request.signal })
      if (!data.privateIncluded || data.profile.login.toLowerCase() !== user) {
        return jsonError('GitHub did not return private activity for this account.', 502)
      }
      return Response.json(data, { headers: privateHeaders })
    } catch (error) {
      if (error instanceof GitHubDataError && error.status === 429) return rateLimited()
      return jsonError('GitHub could not return private activity. Try again or generate a public recap.', 502)
    }
  }

  const key = new URL(url.pathname, url.origin)
  key.search = new URLSearchParams({ user, year: String(year), cache: '3' }).toString()
  const publicKey = new URL(key)
  publicKey.pathname = '/api/recap'
  if (isCard) {
    key.searchParams.set('theme', theme)
    key.searchParams.set('variant', variant)
  }
  const cache = edgeCache()
  const cached = await cache?.match(key.href).catch(() => undefined)
  if (cached) return cached
  if (!await allowed(env.PUBLIC_LIMIT, request)) return rateLimited()

  const publicResult = isCard ? await cache?.match(publicKey.href).catch(() => undefined) : null
  const data = publicResult ? await publicResult.json() as Awaited<ReturnType<typeof fetchDataset>>
    : isCard ? await fetchYear(user, year) : await fetchDataset(user, year, { signal: request.signal })
  if (data.privateIncluded) return jsonError('The public recap is unavailable.', 502)
  const missingActivity = (period: typeof data.current) =>
    period.days === null || period.commits === null || period.incompleteLanguages || period.searchMetrics
  const partial = missingActivity(data.current) || (data.previous !== null && missingActivity(data.previous))
  const lifetime = partial ? 60 : year < currentYear ? 6 * 3600 : 15 * 60
  const headers = new Headers({ 'Cache-Control': `public, max-age=${lifetime}` })
  let response: Response
  if (isCard) {
    headers.set('Content-Type', 'image/svg+xml; charset=utf-8')
    headers.set('Content-Security-Policy', svgSecurity)
    response = new Response(
      renderCard(analyze(data, 'UTC'), theme === 'light' ? 'light' : 'dark', variant === 'compact' ? 'compact' : 'full'),
      { headers },
    )
  } else {
    response = Response.json(data, { headers })
  }
  if (cache) context.waitUntil(cache.put(key.href, response.clone()).catch(() => undefined))
  return response
}

export default {
  async fetch(request: Request, env: Env, context: Context) {
    const url = new URL(request.url)
    const site = new URL(env.SITE_URL ?? SITE)
    try {
      return cors(await route(request, url, site, env, context), request, site)
    } catch (error) {
      if (!url.pathname.startsWith('/api/auth/') && !url.searchParams.has('private') && error instanceof GitHubDataError) {
        const status = [400, 404, 429, 502, 503].includes(error.status) ? error.status : 502
        const headers = status === 429 ? { ...privateHeaders, 'Retry-After': '60' } : undefined
        return cors(jsonError(error.message, status, headers), request, site)
      }
      return cors(jsonError('GitRecapped is temporarily unavailable. Try again shortly.', 503), request, site)
    }
  },
}
