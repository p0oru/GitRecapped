import type { Day, Profile, Repo, YearData } from '../types'
import { API, DAY_MS, GitHub, GitHubDataError, isoDate, SITE, type Period, url, validLogin } from './github'

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const countPattern = '[\\d,]+'
const countOf = (text: string) => Number(text.replace(/,/g, ''))

function decode(text: string) {
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, code: string) => {
    if (code.startsWith('#')) {
      const hex = code[1].toLowerCase() === 'x'
      const value = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10)
      return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : entity
    }
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[code.toLowerCase()] ?? entity
  })
}

const htmlText = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const attribute = (tag: string, name: string) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1]
const repoPath = /^\/([a-z\d-]+\/[a-z\d._-]+)(?=\/|\?|$)/i

export function safeAvatar(value: unknown, login: string) {
  try {
    const avatar = new URL(String(value))
    if (avatar.protocol === 'https:' && avatar.hostname === 'avatars.githubusercontent.com' &&
      !avatar.port && !avatar.username && !avatar.password) return avatar.href
  } catch {
    // Missing avatars use the public GitHub avatar route.
  }
  return `${SITE}/${encodeURIComponent(login)}.png?size=240`
}

export async function publicProfile(client: GitHub, login: string): Promise<Profile> {
  try {
    const { data } = await client.json<{
      login: string; name: string | null; avatar_url: string; created_at: string; type: string
    }>(url(API, `/users/${login}`))
    if (data.type === 'Organization' || !data.login || !validLogin(data.login)) {
      throw new GitHubDataError(404, 'Enter a GitHub user account.')
    }
    return {
      login: data.login, name: data.name, avatar: safeAvatar(data.avatar_url, data.login),
      createdAt: data.created_at,
    }
  } catch {
    const { body } = await client.html(url(SITE, `/${login}`), { essential: true })
    const canonical = htmlText(body.match(/<span\b[^>]+itemprop="additionalName"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? '')
    if (!validLogin(canonical)) {
      throw new GitHubDataError(404, 'This GitHub user profile is no longer available.')
    }
    const name = htmlText(body.match(/<span\b[^>]+class="p-name [^"]*"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? '')
    const avatar = body.match(/<a\b[^>]+itemprop="image"[^>]+href="([^"]+)"/)?.[1]
    return { login: canonical, name: name || null, avatar: safeAvatar(decode(avatar ?? ''), canonical), createdAt: '' }
  }
}

export function completeDays(values: Map<string, number>, period: Period): Day[] | null {
  const days: Day[] = []
  for (let date = Date.parse(period.from); date <= Date.parse(period.through); date += DAY_MS) {
    const key = isoDate(date)
    const count = values.get(key)
    if (count === undefined || !Number.isSafeInteger(count) || count < 0) return null
    days.push({ date: key, count })
  }
  return days
}

export function parseCalendar(html: string, period: Period) {
  const tooltipCounts = new Map<string, number>()
  const pattern = new RegExp(`^(No|${countPattern}) contributions?\\b`, 'i')
  for (const match of html.matchAll(/<tool-tip\b([^>]*)>([^<]+)<\/tool-tip>/gi)) {
    const key = attribute(match[1], 'for')
    const value = decode(match[2]).trim().match(pattern)?.[1]
    if (key && value) tooltipCounts.set(key, value === 'No' ? 0 : countOf(value))
  }
  const values = new Map<string, number>()
  for (const match of html.matchAll(/<(?:td|rect)\b[^>]*\bdata-date="\d{4}-\d{2}-\d{2}"[^>]*>/gi)) {
    const key = attribute(match[0], 'data-date')!
    const id = attribute(match[0], 'id')
    const raw = attribute(match[0], 'data-count')
    const label = attribute(match[0], 'aria-label')?.match(pattern)?.[1]
    const count = raw ? countOf(raw) : label ? label === 'No' ? 0 : countOf(label) : id ? tooltipCounts.get(id) : undefined
    if (count !== undefined) values.set(key, count)
  }
  return completeDays(values, period)
}

export function emptyYear(period: Period): YearData {
  return {
    year: period.year, through: period.through, days: null,
    commits: null, prs: null, merged: null, issues: null, closed: null, reviews: null,
    repos: [], repoCount: null, timestamps: [], contacts: [], notes: [], source: 'public',
  }
}

interface PublicItem {
  path: string
  kind: 'opened' | 'reviewed'
}

type Metric = 'commits' | 'prs' | 'issues' | 'reviews' | 'created'
const metricHeadings: [Metric, RegExp][] = [
  ['commits', new RegExp(`^Created (${countPattern}) commits? in `)],
  ['created', new RegExp(`^Created (${countPattern}) (?:other )?repositor(?:y|ies)$`)],
  ['prs', new RegExp(`^Opened (${countPattern}) (?:other )?pull requests? in `)],
  ['issues', new RegExp(`^Opened (${countPattern}) (?:other )?issues? in `)],
  ['reviews', new RegExp(`^Reviewed (${countPattern}) pull requests? in `)],
]

interface MonthActivity {
  counts: Record<Metric, number>
  repos: Map<string, Repo>
  commitRepos: Map<string, Repo>
  items: PublicItem[]
  detailed: boolean
}

function addRepo(repos: Map<string, Repo>, name: string, count: number) {
  const key = name.toLowerCase()
  const repo = repos.get(key) ?? { name, count: 0, language: null, languages: {} }
  repo.count += count
  repos.set(key, repo)
}

function parseGroup(
  html: string,
  kind: Metric,
  repos: Map<string, Repo>,
  items: PublicItem[],
) {
  let attributed = 0
  const record = (name: string, count: number) => {
    attributed += count
    addRepo(repos, name, count)
  }
  if (kind === 'commits') {
    for (const link of html.matchAll(/<a\b[^>]*href="(\/[^"]+\/commits\?[^"]*)"[^>]*>\s*([\d,]+) commits?\s*<\/a>/gi)) {
      const name = link[1].match(repoPath)?.[1]
      if (name) record(name, countOf(link[2]))
    }
  } else if (kind === 'created') {
    for (const link of html.matchAll(/<a\b[^>]*href="(\/[^"/]+\/[^"/]+)"[^>]*>/gi)) {
      const name = link[1].match(repoPath)?.[1]
      if (name) record(name, 1)
    }
  } else {
    for (const summary of html.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi)) {
      const label = htmlText(summary[1])
      const name = `/${label.split(' ')[0]}`.match(repoPath)?.[1]
      if (!name) continue
      const statuses = kind === 'reviews' ? 'pull requests?' : 'open|closed|merged|draft'
      const detailCount = [...label.matchAll(new RegExp(` (${countPattern}) (?:${statuses})\\b`, 'g'))]
        .reduce((sum, match) => sum + countOf(match[1]), 0)
      if (detailCount) record(name, detailCount)
    }
    if (kind !== 'issues') {
      for (const match of html.matchAll(/href="(\/[a-z\d-]+\/[a-z\d._-]+\/pull\/\d+)"/gi)) {
        items.push({ path: match[1], kind: kind === 'reviews' ? 'reviewed' : 'opened' })
      }
    }
  }
  return attributed
}

export function parseMonth(html: string, period: Period, calendarActive = false): MonthActivity | null {
  const month = months[Number(period.from.slice(5, 7)) - 1]
  const start = html.indexOf('class="contribution-activity-listing ')
  const end = html.indexOf('class="ajax-pagination-form ', start)
  if (start < 0) return null
  const content = html.slice(start, end < 0 ? undefined : end)
  const heading = content.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)
  if (!heading || htmlText(heading[1]) !== `${month} ${period.year}`) return null
  if (end >= 0) {
    const pagination = html.slice(end, html.indexOf('>', end))
    if (attribute(pagination, 'data-from') !== period.from || attribute(pagination, 'data-to') !== period.through) return null
  }
  const counts = { commits: 0, prs: 0, issues: 0, reviews: 0, created: 0 }
  const repos = new Map<string, Repo>()
  const commitRepos = new Map<string, Repo>()
  const items: PublicItem[] = []
  const groups: { kind: Metric; count: number; start: number; end: number }[] = []
  for (const summary of content.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi)) {
    const text = htmlText(summary[1])
    for (const [kind, pattern] of metricHeadings) {
      const count = text.match(pattern)?.[1]
      if (count) groups.push({ kind, count: countOf(count), start: summary.index, end: summary.index + summary[0].length })
    }
  }
  let detailed = true
  for (const [index, group] of groups.entries()) {
    const contentAfter = content.slice(group.end, groups[index + 1]?.start)
    let depth = 1
    let end = contentAfter.length
    for (const tag of contentAfter.matchAll(/<details(?=[ >])|<\/details>/gi)) {
      depth += tag[0].startsWith('</') ? -1 : 1
      if (depth === 0) {
        end = tag.index
        break
      }
    }
    const section = contentAfter.slice(0, end)
    const matched = parseGroup(section, group.kind, group.kind === 'commits' ? commitRepos : repos, items)
    counts[group.kind] += group.count
    if (matched !== group.count) detailed = false
  }

  let classified = groups.length > 0
  let firstRepo = false
  for (const matched of content.matchAll(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi)) {
    const text = htmlText(matched[1])
    const highlight = text.match(/^Created (?:a pull request|an issue) in ([\w.-]+\/[\w.-]+) that received \d+ comments?$/i)
    if (highlight) {
      classified = true
      const kind = text.startsWith('Created a pull request') ? 'prs' : 'issues'
      counts[kind]++
      addRepo(repos, highlight[1], 1)
      if (kind === 'prs') {
        const path = content.slice(matched.index, matched.index + 6000)
          .match(/href="(\/[a-z\d-]+\/[a-z\d._-]+\/pull\/\d+)"/i)?.[1]
        if (path) items.push({ path, kind: 'opened' })
      }
    }
    if (!firstRepo && (text === 'Created their first repository' || text === 'First repository')) {
      classified = true
      const name = content.slice(matched.index, matched.index + 2300)
        .match(/href="(\/[a-z\d-]+\/[a-z\d._-]+)"[^>]*>/i)?.[1]
      if (name) {
        firstRepo = true
        counts.created++
        addRepo(repos, name.slice(1), 1)
      }
    }
    if (/^Joined GitHub$|^Joined the .+ organization$|^Started a discussion in /i.test(text)) classified = true
  }
  const privateOnly = /[\d,]+\s+contributions?\s+in private repositories/.test(content)
  if (calendarActive && !classified && !privateOnly) return null
  for (const repo of commitRepos.values()) addRepo(repos, repo.name, repo.count)
  return { counts, repos, commitRepos, items, detailed }
}

function monthPeriods(period: Period, days: Day[] | null, created: string) {
  const active = days ? new Set(days.filter(day => day.count > 0).map(day => day.date.slice(0, 7))) : null
  return Array.from({ length: Number(period.through.slice(5, 7)) }, (_, index) => {
    const key = `${period.year}-${String(index + 1).padStart(2, '0')}`
    const last = isoDate(Date.UTC(period.year, index + 1, 0))
    return {
      year: period.year,
      from: `${key}-01`,
      through: last < period.through ? last : period.through,
    }
  }).filter(month => month.through >= created.slice(0, 10) &&
    (!active || active.has(month.from.slice(0, 7))))
}

export async function publicYear(client: GitHub, profile: Profile, period: Period, allowMirror=false) {
  const result = emptyYear(period)
  let calendarFailure: GitHubDataError | undefined
  try {
    const { body } = await client.html(url(SITE, `/users/${profile.login}/contributions`, {
      from: period.from, to: period.through,
    }), { essential: true })
    result.days = parseCalendar(body, period)
  } catch (error) {
    if (error instanceof GitHubDataError) calendarFailure = error
    // Read the independent timeline even when the calendar request fails.
  }
  if (!result.days && allowMirror) {
    try {
      const { data } = await client.json<{contributions:Day[]}>(url('https://github-contributions-api.jogruber.de', '/v4/'+profile.login, {y:String(period.year)}))
      if(Array.isArray(data?.contributions)) {
        const dates=new Map(data.contributions.map(day=>[day.date,day.count]))
        result.days=completeDays(dates,period)
        if(result.days)result.notes.push('Daily counts come from Jo Gruber’s public GitHub Contributions API mirror. Cached counts may lag behind GitHub.')
      }
    } catch {
      // The independent monthly activity may still be available.
    }
  }
  if (result.days) {
    result.notes.push('Public calendar totals can include anonymous counts the account owner publishes for private or restricted activity.')
  } else {
    result.notes.push('GitHub did not return a complete daily calendar for these dates.')
  }

  const periods = monthPeriods(period, result.days, profile.createdAt)
  const monthly = await Promise.all(periods.map(async month => {
    try {
      const { body } = await client.html(url(SITE, `/${profile.login}`, {
        tab: 'overview', from: month.from, to: month.through, include_header: 'no',
      }), { fragment: true })
      return parseMonth(body, month, result.days !== null)
    } catch {
      return null
    }
  }))
  const present = monthly.filter((month): month is MonthActivity => month !== null)
  const items = present.flatMap(month => month.items)
  const allMonths = present.length === periods.length
  const repos = new Map<string, Repo>()
  const commitRepos = new Map<string, Repo>()
  for (const month of present) {
    for (const repo of month.repos.values()) addRepo(repos, repo.name, repo.count)
    for (const repo of month.commitRepos.values()) addRepo(commitRepos, repo.name, repo.count)
  }
  for (const metric of ['commits', 'prs', 'issues', 'reviews'] as const) {
    result[metric] = allMonths ? present.reduce((sum, month) => sum + month.counts[metric], 0) : null
  }
  const byCount = (a: Repo, b: Repo) => b.count - a.count || a.name.localeCompare(b.name)
  result.repos = [...repos.values()].sort(byCount)
  if (allMonths && present.every(month => month.detailed)) result.repoCount = result.repos.length
  else result.notes.push('Public repository results cover the rows GitHub exposed. Some counts or repositories may be missing.')
  if (!allMonths) result.notes.push('One or more months of public activity were unavailable. Profile timeline totals are incomplete.')
  const commitRepo = [...commitRepos.values()].sort(byCount)[0]?.name
  return { result, items, commitRepo, calendarFailure }
}
