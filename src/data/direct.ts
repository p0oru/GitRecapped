import type { Dataset } from '../types'
import { GitHub, MIN_GITHUB_YEAR, yearPeriods, type Period } from './github'
import { publicProfile, publicYear } from './public'
import { recoverSearch } from './recovery'
import { supplement } from './supplement'

// The public JSON fallback needs no GitHub credentials or session headers.
export async function directPublic(
  login: string,
  year: number,
  signal: AbortSignal,
): Promise<Dataset | null> {
  const client = new GitHub(signal, true)
  const profile = await publicProfile(client, login)
  const periods = yearPeriods(year, new Date())
  async function read(period: Period, prior: boolean) {
    const working = await publicYear(client, profile, period, true)
    const result = working.result
    if (!result.days) return null
    await recoverSearch(client, profile, period, working)
    await supplement(client, profile, result, period, working.items, undefined, prior)
    result.notes.unshift(
      'This browser fetched public data directly because the GitHub profile timeline was unavailable to the server.',
    )
    return result
  }
  const current = await read(periods.current, false)
  if (!current) return null
  const previous =
    periods.previous.year >= MIN_GITHUB_YEAR && periods.previous.through >= profile.createdAt.slice(0, 10)
      ? await read(periods.previous, true)
      : null
  return { profile, current, previous, privateIncluded: false }
}
