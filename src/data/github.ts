export const SITE = 'https://github.com'
export const API = 'https://api.github.com'
export const DAY_MS = 86_400_000
export const MIN_GITHUB_YEAR = 2007
const MAX_ATTEMPTS = 44
const MAX_CONNECTIONS = 5

export class GitHubDataError extends Error {
  constructor(readonly status: 400 | 404 | 429 | 502 | 503, message: string) {
    super(message)
    this.name = 'GitHubDataError'
  }
}

export interface Period {
  year: number
  from: string
  through: string
}

export const validLogin = (login: string) =>
  /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login) && !login.includes('--')

export const isoDate = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10)

export function yearPeriods(year: number, now: Date) {
  const thisYear = now.getUTCFullYear()
  if (!Number.isInteger(year) || year < MIN_GITHUB_YEAR || year > thisYear) {
    throw new GitHubDataError(400, `Select a year between ${MIN_GITHUB_YEAR} and ${thisYear}.`)
  }
  const through = year < thisYear ? `${year}-12-31` : isoDate(now.getTime())
  const priorYear = year - 1
  const monthDay = through.slice(5)
  const priorThrough = monthDay === '02-29' ? '02-28' : monthDay
  return {
    current: { year, from: `${year}-01-01`, through },
    previous: { year: priorYear, from: `${priorYear}-01-01`, through: `${priorYear}-${priorThrough}` },
  }
}

export function url(base: string, path: string, parameters: Record<string, string> = {}) {
  const result = new URL(path, base)
  result.search = new URLSearchParams(parameters).toString()
  return result.href
}

interface Options {
  fragment?: boolean
  webJson?: boolean
  essential?: boolean
  token?: string
  body?: string
}

function errorFor(response: Response) {
  if (response.status === 404) {
    return new GitHubDataError(404, 'That GitHub user or resource could not be found.')
  }
  if (response.status === 429 || response.headers.has('retry-after') ||
    (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    return new GitHubDataError(429, 'GitHub is limiting requests. Try again in a few minutes.')
  }
  return new GitHubDataError(502, 'GitHub could not return this activity. Try again shortly.')
}

export class GitHub {
  private attempts = 0
  private active = 0
  private readonly waiting: (() => void)[] = []
  private readonly publicReads = new Map<string, Promise<{ response: Response; body: string }>>()
  private readonly pausedResources = new Set<string>()

  constructor(private readonly signal?: AbortSignal, readonly browserPublic = false) {}

  private async run<T>(operation: () => Promise<T>) {
    if (this.active >= MAX_CONNECTIONS) {
      await new Promise<void>(resolve => this.waiting.push(resolve))
    } else {
      this.active++
    }
    try {
      this.signal?.throwIfAborted()
      return await operation()
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.active--
    }
  }

  private async request(target: string, options: Options) {
    if (this.browserPublic && (options.token || options.body ||
      ![API,'https://github-contributions-api.jogruber.de'].includes(new URL(target).origin))) {
      throw new GitHubDataError(502, 'Only public JSON sources are available in the browser.')
    }
    const rest = target.startsWith(API) && !options.token
    const resource = target.startsWith('https://github-contributions-api.jogruber.de/') ? 'calendar' : rest ? target.startsWith(`${API}/search/`) ? 'search' : 'core' : 'web'
    const headers: Record<string, string> = {
      'User-Agent': 'GitRecapped',
      'Accept-Language': 'en-US,en;q=0.9',
      Accept: rest || options.token ? 'application/vnd.github+json' : options.webJson ? 'application/json' : 'text/html',
    }
    if (rest || options.token) headers['X-GitHub-Api-Version'] = '2022-11-28'
    if (this.browserPublic) {
      delete headers['User-Agent']
      delete headers['X-GitHub-Api-Version']
      headers.Accept = 'application/json'
    }
    if (options.fragment) headers['X-Requested-With'] = 'XMLHttpRequest'
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`
      headers['Content-Type'] = 'application/json'
    }

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.run(async () => {
          if (!options.token && this.pausedResources.has(resource)) {
            throw new GitHubDataError(429, 'GitHub is limiting requests. Try again in a few minutes.')
          }
          if (this.attempts >= MAX_ATTEMPTS) {
            throw new GitHubDataError(503, 'GitHub activity exceeded the request budget.')
          }
          this.attempts++
          const timeout = AbortSignal.timeout(4_500)
          const signal = this.signal ? AbortSignal.any([timeout, this.signal]) : timeout
          const response = await fetch(target, {
            method: options.body ? 'POST' : 'GET', body: options.body, headers, signal,
            redirect: options.token || this.browserPublic ? 'error' : 'follow',
            ...(this.browserPublic ? {credentials:'omit',referrerPolicy:'no-referrer'} as const : {}),
          })
          const error = response.ok ? null : errorFor(response)
          if (!options.token && (error?.status === 429 || response.headers.get('x-ratelimit-remaining') === '0')) {
            this.pausedResources.add(resource)
          }
          if (error) {
            await response.body?.cancel()
            throw error
          }
          return { response, body: await response.text() }
        })
      } catch (error) {
        this.signal?.throwIfAborted()
        if (options.essential && attempt === 0 &&
          (!(error instanceof GitHubDataError) || error.status === 502)) {
          await new Promise(resolve => setTimeout(resolve, 180 + Math.random() * 120))
          continue
        }
        if (error instanceof GitHubDataError) throw error
        throw new GitHubDataError(502, 'GitHub did not respond in time. Try again shortly.')
      }
    }
  }

  private read(target: string, options: Options) {
    if (options.token || options.body) return this.request(target, options)
    const previous = this.publicReads.get(target)
    if (previous) return previous
    const reading = this.request(target, options)
    this.publicReads.set(target, reading)
    return reading
  }

  async html(target: string, options: Options = {}) {
    return this.read(target, options)
  }

  async json<T>(target: string, options: Options = {}) {
    const { response, body } = await this.read(target, options)
    try {
      return { data: JSON.parse(body) as T, response }
    } catch {
      throw new GitHubDataError(502, 'GitHub returned an unreadable response.')
    }
  }
}

export function nextPage(response: Response, current: string) {
  const target = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1]
  if (!target) return undefined
  try {
    const next = new URL(target)
    return next.origin === API && !next.username && !next.password && next.href !== current ? next.href : undefined
  } catch {
    return undefined
  }
}
