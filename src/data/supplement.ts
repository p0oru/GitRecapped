import type { Contact, Profile, Repo, YearData } from '../types'
import { API, DAY_MS, GitHub, isoDate, nextPage, SITE, type Period, url, validLogin } from './github'
import { safeAvatar } from './public'

interface Actor { login: string; avatar_url: string }
interface PullItem { path: string; kind: 'opened' | 'reviewed' }
interface PublicEvent {
  id: string
  type: string
  created_at: string
  actor: Actor
  repo: { name: string }
  payload?: {
    action?: string
    issue?: { number: number; user?: Actor; pull_request?: unknown }
    pull_request?: { user?: Actor; number?: number }
    review?: { id?: number }
    comment?: { id?: number }
  }
}

const inPeriod = (value: string | undefined, period: Period) => {
  if (!value || !Number.isFinite(Date.parse(value))) return false
  const day = new Date(value).toISOString().slice(0, 10)
  return day >= period.from && day <= period.through
}

async function pages<T>(client: GitHub, first: string, maxPages: number) {
  const items: T[] = []
  const visited = new Set<string>()
  let target: string | undefined = first
  try {
    while (target && !visited.has(target) && visited.size < maxPages) {
      visited.add(target)
      const { data, response } = await client.json<T[]>(target)
      if (!Array.isArray(data)) return { items, complete: false }
      items.push(...data)
      target = nextPage(response, target)
    }
  } catch {
    return { items, complete: false }
  }
  return { items, complete: !target }
}

export async function languages(client: GitHub, repo: Repo) {
  try {
    const { data } = await client.json<Record<string, number>>(url(API, `/repos/${repo.name}/languages`))
    const ordered = Object.entries(data)
      .filter(([name, count]) => name && Number.isSafeInteger(count) && count > 0)
      .sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b))
    repo.languages = Object.fromEntries(ordered)
    repo.language = ordered[0]?.[0] ?? null
    return true
  } catch {
    return false
  }
}

async function commitHistoryPage(client: GitHub, profile: Profile, period: Period, repo: string) {
  try {
    const { data } = await client.json<{
      payload?: { commitsRoute?: { commitGroups?: { commits: {
        oid: string; authoredDate: string; authors: { login: string }[]
      }[] }[] } }
    }>(url(SITE, `/${repo}/commits`, {
      author: profile.login, since: period.from, until: isoDate(Date.parse(period.through) + DAY_MS),
    }), { webJson: true, fragment: true })
    return data.payload?.commitsRoute?.commitGroups?.flatMap(group => group.commits.map(commit => ({
      sha: commit.oid, login: commit.authors?.[0]?.login, date: commit.authoredDate,
    }))) ?? []
  } catch {
    return []
  }
}

export async function timestampSample(client: GitHub, profile: Profile, year: YearData, period: Period, repo: string | undefined) {
  if (!repo) return
  const { items, complete } = await pages<{
    sha: string
    author: Actor | null
    commit: { author?: { date?: string } }
  }>(client, url(API, `/repos/${repo}/commits`, {
    author: profile.login, since: `${period.from}T00:00:00Z`,
    until: `${period.through}T23:59:59Z`, per_page: '100',
  }), 2)
  const useWebPage = !complete && items.length === 0
  const commits = useWebPage
    ? await commitHistoryPage(client, profile, period, repo)
    : items.map(item => ({ sha: item.sha, login: item.author?.login, date: item.commit?.author?.date }))
  const seen = new Set<string>()
  for (const { date, sha, login } of commits) {
    if (login?.toLowerCase() !== profile.login.toLowerCase() ||
      !date || !inPeriod(date, period) || seen.has(sha)) continue
    seen.add(sha)
    year.timestamps.push(new Date(date).toISOString())
  }
  if (year.timestamps.length) {
    const range = complete ? 'available' : 'available within the page limit'
    const source = useWebPage ? ' on the public GitHub commit history page' : ''
    year.notes.push(`Commit times use ${year.timestamps.length} attributable author dates ${range} from the current default branch of ${repo}${source}.`)
  } else {
    year.notes.push('GitHub did not supply attributable commit times for the sampled public repository.')
  }
}

async function merged(client: GitHub, profile: Profile, year: YearData, period: Period) {
  try {
    const { data } = await client.json<{ total_count: number; incomplete_results: boolean }>(url(API, '/search/issues', {
      q: `is:pr author:${profile.login} merged:${period.from}..${period.through}`, per_page: '1',
    }))
    if (!data.incomplete_results && Number.isSafeInteger(data.total_count) && data.total_count >= 0) {
      year.merged = data.total_count
      return
    }
  } catch {
    // Give priority to available activity when the separate search limit is reached.
  }
  year.notes.push('GitHub search did not return a complete count of your public pull requests merged in this period.')
}

function recentEvents(client: GitHub, profile: Profile) {
  return pages<PublicEvent>(client, url(API, `/users/${profile.login}/events/public`, { per_page: '100' }), 2)
}

function addContact(
  contacts: Map<string, Contact>, seen: Set<string>, login: string, other: Actor | null | undefined, key: string,
) {
  const handle = other?.login?.toLowerCase()
  if (!other || !handle || handle === login.toLowerCase() || !validLogin(other.login) || seen.has(key)) return
  seen.add(key)
  const contact = contacts.get(handle) ?? {
    login: other.login, avatar: safeAvatar(other.avatar_url, other.login), count: 0,
  }
  contact.count++
  contacts.set(handle, contact)
}

function verifiedIssueClosures(
  year: YearData, period: Period, profile: Profile, events: PublicEvent[],
) {
  const matching = events.filter(event => event.actor?.login?.toLowerCase() === profile.login.toLowerCase())
  const closed = new Set<string>()
  for (const { payload, repo, type, created_at } of matching) {
    if (type === 'IssuesEvent' && payload?.action === 'closed' && payload.issue &&
      !payload.issue.pull_request && inPeriod(created_at, period)) {
      closed.add(`${repo.name}/${payload.issue.number}`)
    }
  }
  const startsBeforePeriod = matching.some(event => event.created_at.slice(0, 10) < period.from)
  if (startsBeforePeriod) {
    year.closed = closed.size
    year.notes.push('Issue closures count distinct public issues you closed in the available GitHub event feed.')
  } else if (closed.size) {
    year.notes.push(`GitHub's recent events verify ${closed.size} public issue closures in this period. They do not cover the full period.`)
  }
}

async function contactSample(
  client: GitHub, profile: Profile, year: YearData, period: Period,
  items: PullItem[], events: PublicEvent[], maxPulls: number,
) {
  const contacts = new Map<string, Contact>()
  const seen = new Set<string>()
  const eventReviewTargets = new Set<string>()
  for (const event of events) {
    if (event.actor?.login?.toLowerCase() !== profile.login.toLowerCase() ||
      !inPeriod(event.created_at, period)) continue
    if (event.type === 'IssueCommentEvent' && event.payload?.action === 'created') {
      addContact(contacts, seen, profile.login, event.payload.issue?.user, `comment:${event.payload.comment?.id ?? event.id}`)
    }
    if (event.type === 'PullRequestReviewCommentEvent' && event.payload?.action === 'created') {
      addContact(contacts, seen, profile.login, event.payload.pull_request?.user, `comment:${event.payload.comment?.id ?? event.id}`)
    }
    if (event.type === 'PullRequestReviewEvent' && event.payload?.action === 'created') {
      const pull = event.payload.pull_request
      addContact(contacts, seen, profile.login, pull?.user, `review:${event.payload.review?.id ?? event.id}`)
      if (pull?.number) eventReviewTargets.add(`/${event.repo.name}/pull/${pull.number}`.toLowerCase())
    }
  }
  const unique = [...new Map(items.map(item => [`${item.kind}:${item.path.toLowerCase()}`, item])).values()]
    .filter(item => item.kind === 'opened' || !eventReviewTargets.has(item.path.toLowerCase()))
  const opened = unique.find(item => item.kind === 'opened')
  const reviewed = unique.find(item => item.kind === 'reviewed')
  const prioritized = [opened, reviewed, ...unique.filter(item => item !== opened && item !== reviewed)]
    .filter((item): item is PullItem => Boolean(item)).slice(0, maxPulls)
  await Promise.all(prioritized.map(async item => {
    const path = `/repos${item.path.replace('/pull/', '/pulls/')}`
    if (item.kind === 'reviewed') {
      try {
        const { data } = await client.json<{ user: Actor }>(url(API, path))
        addContact(contacts, seen, profile.login, data.user, `reviewed-pr:${item.path.toLowerCase()}`)
      } catch {
        // Other verified interactions still count.
      }
      return
    }
    const { items } = await pages<{ user: Actor | null; id: number; submitted_at?: string }>(
      client, url(API, `${path}/reviews`, { per_page: '100' }), 1,
    )
    for (const review of items) {
      if (inPeriod(review.submitted_at, period)) {
        addContact(contacts, seen, profile.login, review.user, `review:${review.id}`)
      }
    }
  }))
  year.contacts = [...contacts.values()].sort((a, b) => b.count - a.count || a.login.localeCompare(b.login)).slice(0, 10)
  year.notes.push('Coding circle counts verified interactions in a sample of public pull requests and recent events. GitHub does not supply a complete historical list of interactions.')
}

export async function supplement(
  client: GitHub, profile: Profile, year: YearData, period: Period,
  items: PullItem[], commitRepo: string | undefined, prior = false,
) {
  const sample = year.repos.slice(0, 2)
  const enrichment = Promise.all(sample.map(repo => languages(client, repo)))
  const history = merged(client, profile, year, period)
  const times = timestampSample(client, profile, year, period, commitRepo)
  const eventsRead = Date.parse(period.through) + DAY_MS >= Date.now() - DAY_MS * 30
    ? recentEvents(client, profile) : Promise.resolve({ items: [], complete: false })
  const events = (await eventsRead).items
  verifiedIssueClosures(year, period, profile, events)
  if (year.closed === null) year.notes.push('GitHub does not provide an annual count of issues closed by a particular user.')
  await Promise.all([
    history, times,
    contactSample(client, profile, year, period, items, events, prior ? 1 : 2),
  ])
  const languageReadings = (await enrichment).filter(Boolean).length
  if (sample.length) {
    year.notes.push(`Language percentages use current byte counts from ${languageReadings} of ${sample.length} sampled high-activity public repositories.`)
    year.incompleteLanguages = languageReadings < sample.length
    if (year.incompleteLanguages) year.notes.push('Some sampled repository language readings were unavailable.')
  }
}
