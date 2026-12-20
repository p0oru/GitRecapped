import type { Change, Dataset, Day, Language, Recap, Repo, Stats, YearData } from '../types'
import { codingDNA } from './artwork'
import { traits } from './traits'

const MS_PER_DAY = 86400000
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const LANGUAGE_COLORS = new Map(Object.entries({
  'C': '#a8b9cc',
  'C#': '#7fd663',
  'C++': '#f36b92',
  'Clojure': '#8de782',
  'CSS': '#a184ff',
  'Dart': '#39d3f4',
  'Elixir': '#a870ce',
  'Go': '#00add8',
  'HTML': '#ff793e',
  'Java': '#e2a452',
  'JavaScript': '#f1df59',
  'Jupyter Notebook': '#ff9b59',
  'Kotlin': '#a97bff',
  'Lua': '#7a91ff',
  'Markdown': '#79beff',
  'Nix': '#92bcf3',
  'PHP': '#a3a8e6',
  'PowerShell': '#7b9ce8',
  'Python': '#66b6ff',
  'Ruby': '#ff6863',
  'Rust': '#efb885',
  'Scala': '#ff737d',
  'Shell': '#a5dc52',
  'SQL': '#ffd68c',
  'Svelte': '#ff793e',
  'Swift': '#ff8684',
  'TypeScript': '#73b6ff',
  'Vue': '#66dbad',
}))
const EXTRA_COLORS = ['#ff8bc2', '#c1fc43', '#ff793e', '#a184ff', '#66b6ff', '#fed48a', '#63e3c2']

type Timing = Omit<Stats['schedule'], 'peakHour' | 'peakDay' | 'weekend' | 'morning' | 'evening'>
type Signals = Omit<Stats, 'trait' | 'secondary' | 'dna'>

const dayText = (date: number) => new Date(date).toISOString().slice(0, 10)
const yearStart = (year: number) => Date.parse(`${year}-01-01T00:00:00Z`)
const totalOf = (values: number[]) => values.reduce((sum, value) => sum + value, 0)
const percent = (numerator: number, denominator: number) => denominator ? numerator / denominator * 100 : 0

function dayNumber(date: string) {
  if (!ISO_DAY.test(date)) return null
  const value = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(value) && dayText(value) === date ? value : null
}

function peak(values: number[]) {
  let index: number | null = null
  for (let slot = 0; slot < values.length; slot += 1) {
    if (values[slot] > (index === null ? 0 : values[index])) index = slot
  }
  return index
}

function blankCalendar(): Pick<Stats, 'total' | 'active' | 'average' | 'activePercent' | 'months' | 'busiestMonth' | 'streak' | 'records'> {
  return {
    total: null,
    active: null,
    average: null,
    activePercent: null,
    months: Array<number>(12).fill(0),
    busiestMonth: null,
    streak: null,
    records: { bestDay: null, bestWeek: null, first: null, last: null },
  }
}

function calendar(data: YearData) {
  const start = yearStart(data.year)
  const end = dayNumber(data.through)
  if (data.days === null || end === null || end < start || end >= yearStart(data.year + 1)) return blankCalendar()

  const counts = Array<number>((end - start) / MS_PER_DAY + 1).fill(0)
  for (const day of data.days) {
    const date = dayNumber(day.date)
    if (date === null || date < start || date > end || !Number.isFinite(day.count) || day.count <= 0) continue
    const index = (date - start) / MS_PER_DAY
    counts[index] = Math.max(counts[index], day.count)
  }

  const months = Array<number>(12).fill(0)
  let active = 0
  let run = 0
  let longest = 0
  let longestEnd = -1
  let inactiveRun = 0
  let inactive = 0
  let bestDay: Day | null = null
  let bestWeek: Day | null = null
  let first: string | null = null
  let last: string | null = null
  let windowTotal = 0
  const windowLength = Math.min(counts.length, 7)
  for (let index = 0; index < counts.length; index += 1) {
    const date = new Date(start + index * MS_PER_DAY)
    const count = counts[index]
    months[date.getUTCMonth()] += count

    if (count > 0) {
      const label = date.toISOString().slice(0, 10)
      active += 1
      run += 1
      inactiveRun = 0
      if (first === null) first = label
      last = label
      if (run > longest) {
        longest = run
        longestEnd = index
      }
      if (count > (bestDay?.count ?? 0)) bestDay = { date: label, count }
    } else {
      run = 0
      inactiveRun += 1
      inactive = Math.max(inactive, inactiveRun)
    }

    windowTotal += count
    if (index >= windowLength) windowTotal -= counts[index - windowLength]
    if (index >= windowLength - 1 && windowTotal > (bestWeek?.count ?? 0)) {
      bestWeek = { date: dayText(start + (index - windowLength + 1) * MS_PER_DAY), count: windowTotal }
    }
  }

  const total = totalOf(months)
  return {
    total,
    active,
    average: active ? total / active : 0,
    activePercent: percent(active, counts.length),
    months,
    busiestMonth: peak(months),
    streak: {
      longest,
      start: longest ? dayText(start + (longestEnd - longest + 1) * MS_PER_DAY) : null,
      end: longest ? dayText(start + longestEnd * MS_PER_DAY) : null,
      current: run,
      inactive,
    },
    records: { bestDay, bestWeek, first, last },
  }
}

function publicRepositories(repos: Repo[]) {
  const unique = new Map<string, Repo>()
  for (const repo of repos) {
    const key = repo.name.toLowerCase()
    if (!/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(key)) continue
    const existing = unique.get(key)
    if (!existing || repo.count > existing.count) unique.set(key, repo)
  }
  return [...unique.values()]
}

function languageColor(name: string) {
  const known = LANGUAGE_COLORS.get(name)
  if (known) return known
  let index = 0
  for (const character of name) index = (index * 31 + (character.codePointAt(0) ?? 0)) % EXTRA_COLORS.length
  return EXTRA_COLORS[index]
}

function languageMix(repos: Repo[]): Language[] {
  const bytesByLanguage = new Map<string, number>()
  for (const repo of repos) {
    for (const [name, bytes] of Object.entries(repo.languages)) {
      if (!name.trim() || !Number.isFinite(bytes) || bytes <= 0) continue
      bytesByLanguage.set(name, (bytesByLanguage.get(name) ?? 0) + bytes)
    }
  }
  const total = totalOf([...bytesByLanguage.values()])
  return [...bytesByLanguage.entries()]
    .sort(([nameA, bytesA], [nameB, bytesB]) => bytesB - bytesA || (nameA < nameB ? -1 : Number(nameA > nameB)))
    .map(([name, bytes]) => ({ name, bytes, percent: percent(bytes, total), color: languageColor(name) }))
}

function formatter(timezone: string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: 'numeric',
    hourCycle: 'h23',
    weekday: 'short',
  })
}

function schedule(data: YearData, localTime: Intl.DateTimeFormat): Stats['schedule'] {
  const timing: Timing = {
    hours: Array<number>(24).fill(0),
    weekdays: Array<number>(7).fill(0),
    heat: Array.from({ length: 7 }, () => Array<number>(24).fill(0)),
  }
  const start = yearStart(data.year)
  const end = dayNumber(data.through)
  const utc = localTime.resolvedOptions().timeZone === 'UTC'
  let sample = 0
  if (end !== null) {
    for (const timestamp of data.timestamps) {
      const instant = Date.parse(timestamp)
      if (!Number.isFinite(instant) || instant < start || instant >= end + MS_PER_DAY) continue
      // The README endpoint always uses UTC, so it can bypass locale formatting.
      const parts = utc ? null : localTime.formatToParts(instant)
      const date = new Date(instant)
      const hour = parts ? Number(parts.find(part => part.type === 'hour')?.value) : date.getUTCHours()
      const weekday = parts ? WEEKDAYS.indexOf(parts.find(part => part.type === 'weekday')?.value ?? '') : date.getUTCDay()
      if (!Number.isInteger(hour) || hour < 0 || hour > 23 || weekday < 0) continue
      timing.hours[hour] += 1
      timing.weekdays[weekday] += 1
      timing.heat[weekday][hour] += 1
      sample += 1
    }
  }
  return {
    ...timing,
    peakHour: peak(timing.hours),
    peakDay: peak(timing.weekdays),
    weekend: percent(timing.weekdays[0] + timing.weekdays[6], sample),
    morning: percent(totalOf(timing.hours.slice(5, 12)), sample),
    evening: percent(totalOf(timing.hours.slice(17)), sample),
  }
}

function statistics(year: YearData, login: string, localTime: Intl.DateTimeFormat): Stats {
  const repos = publicRepositories(year.repos)
  const external = repos.filter(repo => repo.name.split('/')[0].toLowerCase() !== login.toLowerCase())
  const signals: Signals = {
    ...calendar(year),
    languages: languageMix(repos),
    schedule: schedule(year, localTime),
    externalRepos: external.length,
    externalContributions: totalOf(external.map(repo => Math.max(0, repo.count))),
  }
  const [trait, secondary] = traits(year, signals, repos)
  return { ...signals, trait, secondary, dna: codingDNA(year, signals, repos) }
}

function matchingYear(data: Dataset): YearData | null {
  const { current, previous } = data
  if (!previous || previous.year !== current.year - 1 || previous.source !== current.source) return null
  const cutoff = dayNumber(current.through)
  if (cutoff === null || current.through.slice(0, 4) !== String(current.year)) return null
  const monthDay = current.through.slice(5)
  const matchingDate = `${previous.year}-${monthDay}`
  const through = dayNumber(matchingDate) === null && monthDay === '02-29' ? `${previous.year}-02-28` : matchingDate
  const priorEnd = dayNumber(through)
  if (priorEnd === null || dayNumber(previous.through) === null || previous.through < through) return null
  if (Date.parse(data.profile.createdAt) >= priorEnd + MS_PER_DAY) return null
  if (previous.through === through) return previous

  // Dated activity can be clipped. Whole-period totals and repository samples cannot.
  return {
    ...previous,
    through,
    days: previous.days?.filter(day => day.date <= through) ?? null,
    timestamps: previous.timestamps.filter(instant => Date.parse(instant) < priorEnd + MS_PER_DAY),
    commits: null,
    prs: null,
    merged: null,
    issues: null,
    closed: null,
    reviews: null,
    repos: [],
    repoCount: null,
    contacts: [],
    notes: [...previous.notes, 'The calendar and commit timestamps are limited to the matching dates. Other totals are unavailable for those dates.'],
  }
}

function change(label: string, value: number | null, previous: number | null): Change {
  const delta = value === null || previous === null ? null : value - previous
  return { label, value, previous, delta, percent: delta === null || !previous ? null : percent(delta, previous) }
}

export function analyze(data: Dataset, timezone: string): Recap {
  let localTime: Intl.DateTimeFormat
  try {
    localTime = formatter(timezone)
  } catch {
    timezone = 'UTC'
    localTime = formatter(timezone)
  }

  const stats = statistics(data.current, data.profile.login, localTime)
  const previous = matchingYear(data)
  const prior = previous ? statistics(previous, data.profile.login, localTime) : null
  const comparableLanguageBytes = Boolean(stats.languages.length && prior?.languages.length &&
    ![...data.current.notes,...(previous?.notes??[])].some(note=>note.includes('language readings were unavailable')))
  const changes = [
    change('Contributions', stats.total, prior?.total ?? null),
    change('Active days', stats.active, prior?.active ?? null),
    change('Commits', data.current.commits, previous?.commits ?? null),
    change('Pull requests', data.current.prs, previous?.prs ?? null),
    change('Code reviews', data.current.reviews, previous?.reviews ?? null),
    change('Repositories', data.current.repoCount, previous?.repoCount ?? null),
    change('Longest streak', stats.streak?.longest ?? null, prior?.streak?.longest ?? null),
  ]
  if (comparableLanguageBytes && prior) {
    const highlights = new Set([...stats.languages.slice(0, 3), ...prior.languages.slice(0, 3)].map(language => language.name))
    for (const name of highlights) {
      const currentShare = stats.languages.find(language => language.name === name)?.percent ?? 0
      const priorShare = prior.languages.find(language => language.name === name)?.percent ?? 0
      changes.push(change(`${name} share`, currentShare, priorShare))
    }
  }
  return { ...data, previous, stats, prior, changes, timezone }
}
