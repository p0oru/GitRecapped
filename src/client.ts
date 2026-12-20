import type { Dataset } from './types'
import { authHeaders } from './auth'
export const apiBase = (
  import.meta.env.VITE_API_BASE ||
  (import.meta.env.PROD ? 'https://gitrecapped-api.puru.live' : 'http://127.0.0.1:8787')
).replace(/\/+$/, '')
export const currentYear = new Date().getUTCFullYear()
export const years = Array.from({ length: currentYear - 2006 }, (_, index) => currentYear - index)
export function validLogin(login: string) {
  return login.length <= 39 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(login)
}

export async function loadUser(
  login: string,
  year: number,
  includePrivate: boolean,
  signal: AbortSignal,
): Promise<Dataset> {
  if (!validLogin(login)) throw new Error('Enter a valid GitHub username.')
  if (!years.includes(year)) throw new Error('Select a year from 2007 through ' + currentYear + '.')
  const url = new URL(apiBase + '/api/recap')
  url.searchParams.set('user', login)
  url.searchParams.set('year', String(year))
  if (includePrivate) url.searchParams.set('private', '1')
  const timeout = new AbortController()
  const cancel = () => timeout.abort()
  signal.addEventListener('abort', cancel)
  const clock = setTimeout(cancel, 45000)
  try {
    const res = await fetch(url, {
      headers: includePrivate ? authHeaders() : {},
      cache: includePrivate ? 'no-store' : 'default',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: timeout.signal,
    })
    const data = await res.json().catch(() => null)
    const githubLimited = res.status === 429 && data?.error?.startsWith('GitHub is limiting')
    if (!includePrivate && (githubLimited || res.status === 502)) {
      const { directPublic } = await import('./data/direct')
      const recovered = await directPublic(login, year, timeout.signal).catch(() => null)
      if (recovered) return recovered
    }
    if (!res.ok)
      throw new Error(
        typeof data?.error === 'string' ? data.error : 'GitHub is temporarily unavailable. Try again.',
      )
    if (
      data?.privateIncluded !== includePrivate ||
      !data.profile?.login ||
      data.current?.year !== year ||
      data.current.source === 'demo'
    )
      throw new Error('The response was incomplete. Try again.')
    if (!includePrivate && (data.current.incompleteLanguages || data.previous?.incompleteLanguages)) {
      const { completePublicSamples } = await import('./data/direct')
      await completePublicSamples(data, timeout.signal).catch(() => undefined)
    }
    return data as Dataset
  } catch (error) {
    if (timeout.signal.aborted) throw new Error('GitHub took too long to respond. Try again.')
    if (error instanceof TypeError)
      throw new Error('Couldn’t reach GitRecapped. Check your connection and try again.')
    throw error
  } finally {
    clearTimeout(clock)
    signal.removeEventListener('abort', cancel)
  }
}
