import type { Dataset, YearData } from '../types'
import { API, GitHub, GitHubDataError, MIN_GITHUB_YEAR, type Period, url, validLogin, yearPeriods } from './github'
import { completeDays, publicProfile, publicYear } from './public'
import { recoverSearch } from './recovery'
import { supplement } from './supplement'

export { GitHubDataError } from './github'

interface DatasetOptions {
  token?: string
  includePrivate?: boolean
  signal?: AbortSignal
}

interface Collection {
  contributionCalendar: { weeks: { contributionDays: { date: string; contributionCount: number }[] }[] }
  totalCommitContributions: number
  totalPullRequestContributions: number
  totalIssueContributions: number
  totalPullRequestReviewContributions: number
}

const COLLECTION_QUERY = `
  query Recap($from: DateTime!, $to: DateTime!, $priorFrom: DateTime!, $priorTo: DateTime!, $compare: Boolean!) {
    viewer {
      login
      current: contributionsCollection(from: $from, to: $to) { ...Aggregate }
      previous: contributionsCollection(from: $priorFrom, to: $priorTo) @include(if: $compare) { ...Aggregate }
    }
  }
  fragment Aggregate on ContributionsCollection {
    contributionCalendar { weeks { contributionDays { date contributionCount } } }
    totalCommitContributions
    totalPullRequestContributions
    totalIssueContributions
    totalPullRequestReviewContributions
  }
`

async function privateCollections(
  client: GitHub, expectedLogin: string, period: Period, prior: Period | null, token: string,
) {
  const { data } = await client.json<{
    data?: { viewer?: { login: string; current: Collection; previous?: Collection } }
    errors?: unknown[]
  }>(url(API, '/graphql'), {
    token, essential: true,
    body: JSON.stringify({
      query: COLLECTION_QUERY,
      variables: {
        from: `${period.from}T00:00:00Z`, to: `${period.through}T23:59:59Z`,
        priorFrom: `${prior?.from ?? period.from}T00:00:00Z`,
        priorTo: `${prior?.through ?? period.through}T23:59:59Z`, compare: Boolean(prior),
      },
    }),
  })
  const viewer = data.data?.viewer
  if (data.errors?.length || !viewer || !viewer.current || (prior && !viewer.previous)) {
    throw new GitHubDataError(502, 'GitHub could not return authorized contribution totals.')
  }
  if (viewer.login?.toLowerCase() !== expectedLogin.toLowerCase()) {
    throw new GitHubDataError(400, 'Private activity is available for the signed-in account.')
  }
  return viewer
}

function authorizedYear(year: YearData, period: Period, collection: Collection): YearData {
  const days = new Map<string, number>()
  for (const week of collection.contributionCalendar?.weeks ?? []) {
    for (const day of week.contributionDays) days.set(day.date, day.contributionCount)
  }
  const calendar = completeDays(days, period)
  if (!calendar) throw new GitHubDataError(502, 'GitHub returned an incomplete authorized calendar.')
  const metric = (value: number) => Number.isSafeInteger(value) && value >= 0 ? value : null
  return {
    ...year, days: calendar, source: 'graphql',
    commits: metric(collection.totalCommitContributions),
    prs: metric(collection.totalPullRequestContributions),
    issues: metric(collection.totalIssueContributions),
    reviews: metric(collection.totalPullRequestReviewContributions),
    notes: [
      'Calendar and activity totals use the contribution data GitHub makes available to this signed-in account and app.',
      'Repositories, languages, times, contacts, merges and closures use public sources.',
      ...year.notes.filter(note => !note.startsWith('Public calendar totals') &&
        !note.startsWith('GitHub did not return a complete daily calendar') &&
        !note.startsWith('One or more months')),
    ],
  }
}

async function buildDataset(login: string, year: number, options: DatasetOptions, fast: boolean): Promise<Dataset> {
  const handle = login.trim()
  if (!validLogin(handle)) throw new GitHubDataError(400, 'Enter a valid GitHub username.')
  const periods = yearPeriods(year, new Date())
  if (options.includePrivate && !options.token) {
    throw new GitHubDataError(400, 'Sign in to request private activity.')
  }
  const client = new GitHub(options.signal)
  const profile = await publicProfile(client, handle)
  const prior = periods.previous
  const compare = !fast && prior.year >= MIN_GITHUB_YEAR && prior.through >= profile.createdAt.slice(0, 10)
  async function read(period: Period, prior: boolean) {
    const working = await publicYear(client, profile, period, !options.includePrivate)
    if (!options.includePrivate && working.result.days) await recoverSearch(client,profile,period,working)
    const { result, items, commitRepo, calendarFailure } = working
    if (!prior && !options.includePrivate && result.days === null && result.commits === null && !result.repos.length) {
      if (calendarFailure?.status === 429) throw calendarFailure
      throw new GitHubDataError(502, 'GitHub could not return a calendar or activity for this year.')
    }
    await supplement(client, profile, result, period, items, commitRepo, prior)
    return result
  }
  const token = options.includePrivate ? options.token : undefined
  const [publicCurrent, publicPrevious, authorized] = await Promise.all([
    read(periods.current, false),
    compare ? read(prior, true) : null,
    token ? privateCollections(client, profile.login, periods.current, compare ? prior : null, token) : null,
  ])
  options.signal?.throwIfAborted()
  return {
    profile,
    current: authorized ? authorizedYear(publicCurrent, periods.current, authorized.current) : publicCurrent,
    previous: publicPrevious && authorized?.previous ? authorizedYear(publicPrevious, prior, authorized.previous) : publicPrevious,
    privateIncluded: Boolean(authorized),
  }
}

export function fetchDataset(login: string, year: number, options: DatasetOptions = {}): Promise<Dataset> {
  return buildDataset(login, year, options, false)
}

export function fetchYear(login: string, year: number): Promise<Dataset> {
  return buildDataset(login, year, {}, true)
}
