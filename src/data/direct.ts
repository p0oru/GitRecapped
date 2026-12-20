import type { Dataset } from '../types'
import { GitHub, MIN_GITHUB_YEAR, yearPeriods, type Period } from './github'
import { publicProfile, publicYear } from './public'
import { recoverSearch } from './recovery'
import { languages, supplement, timestampSample } from './supplement'

export async function completePublicSamples(data: Dataset, signal: AbortSignal) {
  if (data.privateIncluded) return
  const client = new GitHub(signal, true)
  await Promise.all(
    [data.current, data.previous].map(async (year) => {
      if (!year?.incompleteLanguages || year.source !== 'public') return
      const sample = year.repos.slice(0, 2)
      if (!sample.length) return
      const period = { year: year.year, from: year.year + '-01-01', through: year.through }
      const missingTimes = !year.timestamps.length && !!year.commits
      const [readings] = await Promise.all([
        Promise.all(sample.map((repo) => Object.keys(repo.languages).length > 0 || languages(client, repo))),
        missingTimes ? timestampSample(client, data.profile, year, period, sample[0].name) : null,
      ])
      const count = readings.filter(Boolean).length
      year.incompleteLanguages = count < sample.length
      year.notes = Array.from(
        new Set(
          year.notes.filter(
            (note) =>
              !note.startsWith('Language percentages use') &&
              !note.startsWith('Some sampled repository language') &&
              !(year.timestamps.length && note.startsWith('GitHub did not supply attributable commit times')),
          ),
        ),
      )
      year.notes.push(
        'After a browser retry, ' +
          count +
          ' of ' +
          sample.length +
          ' sampled repositories returned current language bytes.',
      )
    }),
  )
}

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
