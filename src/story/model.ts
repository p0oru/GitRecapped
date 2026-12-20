import { SLIDE_MS, type Recap } from '../types'

export const STORY_SLIDES = [
  { id: 'welcome', title: 'Welcome to your year', chapter: 'Opening credits', color: '#c1fc43', background: '#151a0e' },
  { id: 'year', title: 'Your year in code', chapter: 'The calendar', color: '#c1fc43', background: '#101610' },
  { id: 'month', title: 'Your busiest month', chapter: 'Monthly activity', color: '#ff8e52', background: '#21130e' },
  { id: 'streak', title: 'Your longest streak', chapter: 'Days in a row', color: '#ff8bc2', background: '#21101b' },
  { id: 'languages', title: 'Your favorite languages', chapter: 'Language mix', color: '#b69fff', background: '#18122a' },
  { id: 'schedule', title: 'Your coding schedule', chapter: 'Commit timing', color: '#81c8ff', background: '#0d1928' },
  { id: 'projects', title: 'Your biggest projects', chapter: 'Repository activity', color: '#e1f976', background: '#171b0d' },
  { id: 'impact', title: 'Your open-source impact', chapter: 'Public activity', color: '#ff996b', background: '#21150f' },
  { id: 'circle', title: 'Your coding circle', chapter: 'Public interactions', color: '#fe9ccd', background: '#25131e' },
  { id: 'archetype', title: 'Your developer archetype', chapter: 'Developer archetype', color: '#c0a7ff', background: '#19132b' },
  { id: 'dna', title: 'Your Coding DNA', chapter: 'Activity fingerprint', color: '#9cd8ff', background: '#101822' },
  { id: 'comparison', title: 'You versus last year', chapter: 'Year over year', color: '#c1fc43', background: '#161a10' },
  { id: 'records', title: 'Your personal records', chapter: 'Personal records', color: '#ffaf78', background: '#211611' },
  { id: 'summary', title: 'Your year at a glance', chapter: 'Year at a glance', color: '#c1fc43', background: '#171c10' },
] as const

export const TOTAL_STORY_MS = STORY_SLIDES.length * SLIDE_MS
export const SLIDE_OFFSETS = STORY_SLIDES.map((_, index) => index * SLIDE_MS)

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const numberFormatter = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })
const dateFormatter = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function num(value: number | null | undefined): string {
  return value == null ? 'Unavailable' : numberFormatter.format(value)
}

export function pct(value: number | null | undefined): string {
  return value == null ? 'Unavailable' : `${num(value)}%`
}

export function day(date: string | null | undefined): string {
  if (!date) return 'Unavailable'
  return dateFormatter.format(new Date(`${date}T00:00:00Z`))
}

export function hour(value: number | null): string {
  if (value == null) return 'Unavailable'
  return `${String(value).padStart(2, '0')}:00`
}

export function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${num(value)}`
}

export function svgSource(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function repoHref(name: string): string {
  return `https://github.com/${name.split('/').map(encodeURIComponent).join('/')}`
}

function ease(progress: number): number {
  return 1 - (1 - Math.max(0, Math.min(1, progress))) ** 3
}

export function timelineAt(elapsedMs: number) {
  const elapsed = Math.max(0, Math.min(TOTAL_STORY_MS, elapsedMs))
  const index = Math.min(STORY_SLIDES.length - 1, Math.floor(elapsed / SLIDE_MS))
  const localMs = elapsed - SLIDE_OFFSETS[index]
  return {
    index,
    localMs,
    duration: SLIDE_MS,
    progress: localMs / SLIDE_MS,
    reveal: ease(localMs / 580),
    chart: ease((localMs - 100) / 1250),
  }
}

export interface StoryFact {
  label: string
  value: string
  detail?: string
  number?: number
}

export function storyFrame(recap: Recap, index: number) {
  const slide = STORY_SLIDES[Math.max(0, Math.min(index, STORY_SLIDES.length - 1))]
  const { profile, current, previous, stats } = recap
  const { records, streak, schedule, languages, trait, secondary } = stats
  const repos = [...current.repos].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const favorite = repos[0]
  const contacts = [...current.contacts].sort((a, b) => b.count - a.count || a.login.localeCompare(b.login))
  const sample = schedule.hours.reduce((sum, count) => sum + count, 0)
  const month = stats.busiestMonth == null ? null : MONTHS[stats.busiestMonth]
  const monthTotal = stats.busiestMonth == null ? null : stats.months[stats.busiestMonth]
  const monthShare = stats.total && monthTotal != null ? (monthTotal / stats.total) * 100 : null
  const shortName = profile.name?.trim().split(/\s+/)[0] || profile.login
  const facts: StoryFact[] = []
  const add = (label: string, value: number | string | null | undefined, detail?: string) => {
    facts.push({ label, value: typeof value === 'string' ? value : num(value), detail, number: typeof value === 'number' ? value : undefined })
  }
  let headline: string = slide.title
  let note = ''
  let kicker: string = slide.chapter
  switch (slide.id) {
    case 'welcome':
      headline = `Hey ${shortName}.`
      kicker = 'Your GitHub year in review'
      add('GitHub', `@${profile.login}`)
      add('Year', String(current.year))
      note = profile.createdAt && profile.createdAt.slice(0, 10) > current.through
        ? `This account was created in ${profile.createdAt.slice(0, 4)}, after your chosen year.`
        : stats.total === 0 ? `GitHub recorded no contributions for ${current.year}.` : `Here's what you built in ${current.year}.`
      break
    case 'year':
      headline = 'Your year in code.'
      add('Contributions', stats.total)
      add('Commits', current.commits)
      add('Active days', stats.active)
      add('Contributions per active day', stats.average)
      note = current.days == null ? 'GitHub contribution calendar data is unavailable.' : `GitHub contribution calendar through ${day(current.through)}.${current.searchMetrics?' Commit totals use public search.':''}`
      break
    case 'month':
      headline = month ? `${month} led the year.` : slide.title
      add('Contributions in your busiest month', monthTotal)
      add('Share of the year', pct(monthShare))
      note = month ? 'Monthly counts come from your GitHub contribution calendar.' : stats.total === 0 ? 'Your contribution calendar shows no activity this year.' : 'The contribution calendar is unavailable.'
      break
    case 'streak':
      headline = streak?.longest === 1 ? 'One active day at a time.' : streak?.longest ? `${num(streak.longest)} days in a row.` : slide.title
      add('Longest streak', streak?.longest)
      add('Longest inactive period', streak ? `${num(streak.inactive)} days` : null)
      add('Active days', pct(stats.activePercent))
      if (streak?.current) add('Streak at period end', `${num(streak.current)} days`)
      note = streak?.start && streak.end ? `${day(streak.start)} to ${day(streak.end)}, ${current.year}.` : streak ? 'No contribution streak was recorded.' : 'Streaks require contribution calendar data.'
      break
    case 'languages':
      headline = languages[0] ? `${languages[0].name} leads the mix.` : slide.title
      for (const language of languages) add(language.name, pct(language.percent))
      note = languages.length ? 'Share of current language bytes in sampled repositories you contributed to this year.' : 'GitHub language byte counts are unavailable for the sampled repositories.'
      break
    case 'schedule':
      headline = schedule.peakDay == null ? slide.title : `${WEEKDAYS[schedule.peakDay]} was your busiest day.`
      add('Peak hour', hour(schedule.peakHour))
      add('Weekdays', pct(sample ? 100 - schedule.weekend : null))
      add('Weekends', pct(sample ? schedule.weekend : null))
      add('Morning', pct(sample ? schedule.morning : null))
      add('Evening', pct(sample ? schedule.evening : null))
      note = sample ? `Based on ${num(sample)} public commit author dates in ${recap.timezone}.` : 'No attributable public commit timestamps were available.'
      break
    case 'projects':
      headline = 'You showed up here.'
      add('Repositories contributed to', current.repoCount)
      for (const repo of repos.slice(0, 5)) add(repo.name, repo.count, repo.language || undefined)
      note = current.searchMetrics && repos.length ? 'Sampled from available public activity. See Methodology for coverage.' : repos.length ? 'Repository counts reflect activity GitHub could attribute to individual public repositories.' : 'Repository-level counts are unavailable for this year.'
      break
    case 'impact':
      headline = recap.privateIncluded ? 'Your GitHub activity.' : 'Your work in public.'
      if (recap.privateIncluded) kicker = 'GitHub activity'
      add('Pull requests opened', current.prs)
      add('Pull requests merged', current.merged)
      add('Issues opened', current.issues)
      add('Issues you closed', current.closed)
      add('Code reviews submitted', current.reviews)
      add('Public repos outside your account', repos.length ? stats.externalRepos : null)
      add('Recorded contributions outside your account', repos.length ? stats.externalContributions : null)
      note = recap.privateIncluded
        ? 'Pull requests opened, issues opened and reviews can include authorized private activity. Repository breakdowns use public data.'
        : 'Counts include sampled public activity and repositories owned by other accounts.'
      break
    case 'circle':
      headline = 'Your coding circle.'
      for (const contact of contacts.slice(0, 5)) add(`@${contact.login}`, contact.count, 'public interactions')
      note = contacts.length ? 'Counts reflect recorded pull requests, reviews and comments involving these accounts.' : 'No attributable public interactions were available for this year.'
      break
    case 'archetype':
      headline = trait?.name || slide.title
      if (trait) add('What shaped your score', trait.reason)
      if (secondary) add('Secondary trait', secondary.name, secondary.reason)
      note = trait?.description || 'There is too little activity data to identify an archetype.'
      break
    case 'dna':
      headline = 'Your Coding DNA.'
      note = 'The artwork combines your activity by month, streak, language mix, projects, commit timing and public interactions.'
      break
    case 'comparison':
      headline = `${current.year} vs. ${current.year - 1}.`
      for (const change of recap.changes) {
        const language = change.label.endsWith(' share')
        const format = language ? pct : num
        const detail = change.delta == null ? undefined : `${signed(change.delta)}${language ? ' pp' : ''}${change.percent == null ? '' : ` (${signed(change.percent)}%)`}`
        add(change.label, `${format(change.previous)} → ${format(change.value)}`, detail)
      }
      note = previous ? `Activity through ${day(previous.through)} ${previous.year} and ${day(current.through)} ${current.year}.` : 'Comparable previous-year data is unavailable for this account.'
      break
    case 'records':
      headline = 'The days you set the pace.'
      add('Busiest day', records.bestDay?.count, records.bestDay ? day(records.bestDay.date) : undefined)
      add('Busiest seven days', records.bestWeek?.count, records.bestWeek ? `From ${day(records.bestWeek.date)}` : undefined)
      add('Busiest month', month || null, monthTotal != null ? `${num(monthTotal)} contributions` : undefined)
      add('First contribution', day(records.first))
      add('Most recent contribution', day(records.last))
      add('Longest streak', streak ? `${num(streak.longest)} days` : null)
      add('Most active repository', favorite?.name, favorite ? `${num(favorite.count)} recorded contributions` : undefined)
      break
    case 'summary':
      headline = `My ${current.year} on GitHub.`
      add('Contributions', stats.total)
      add('Active days', stats.active)
      add('Longest streak', streak ? `${num(streak.longest)} days` : null)
      add('Top languages', languages.slice(0, 3).map((language) => language.name).join(', ') || null)
      add('Most active repository', favorite?.name)
      add('Archetype', trait?.name)
      kicker = `@${profile.login}`
      break
  }
  return { ...slide, headline, kicker, facts, note, repos, contacts, sample, month, monthTotal, monthShare }
}
