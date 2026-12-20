export interface Profile {
  login: string
  name: string | null
  avatar: string
  createdAt: string
}
export interface Day {
  date: string
  count: number
}
export interface Repo {
  name: string
  language: string | null
  count: number
  languages: Record<string, number>
}
export interface Contact {
  login: string
  avatar: string
  count: number
}
export interface YearData {
  year: number
  through: string // YYYY-MM-DD inclusive UTC
  days: Day[] | null // null = unavailable, [] = measured zero
  commits: number | null
  prs: number | null
  merged: number | null
  issues: number | null
  closed: number | null
  reviews: number | null
  repos: Repo[] // public owner/name only
  repoCount: number | null
  timestamps: string[] // attributable ISO public commits
  contacts: Contact[]
  notes: string[] // coverage and limitations
  searchMetrics?: boolean
  incompleteLanguages?: boolean
  source: 'graphql' | 'public' | 'demo'
}
export interface Dataset {
  profile: Profile
  current: YearData
  previous: YearData | null
  privateIncluded: boolean
}
export interface Language {
  name: string
  color: string
  percent: number
  bytes: number
}
export interface Trait {
  name: string
  description: string
  reason: string
  score: number
  color: string
  artwork: string
} // artwork SVG
export interface Stats {
  total: number | null
  active: number | null
  average: number | null
  activePercent: number | null
  months: number[]
  busiestMonth: number | null // 0-based
  streak: {
    longest: number
    start: string | null
    end: string | null
    current: number
    inactive: number
  } | null
  languages: Language[]
  schedule: {
    hours: number[]
    weekdays: number[]
    heat: number[][]
    peakHour: number | null
    peakDay: number | null
    weekend: number
    morning: number
    evening: number
  }
  externalRepos: number
  externalContributions: number
  trait: Trait | null
  secondary: Trait | null
  dna: string // self-contained SVG
  records: { bestDay: Day | null; bestWeek: Day | null; first: string | null; last: string | null }
}
export interface Change {
  label: string
  value: number | null
  previous: number | null
  delta: number | null
  percent: number | null
}
export interface Recap extends Dataset {
  stats: Stats
  prior: Stats | null
  changes: Change[]
  timezone: string
}
export interface LandingProps {
  year: number
  years: number[]
  onYear: (year: number) => void
  onGenerate: (login: string, year: number, includePrivate: boolean) => void
  onDemo: () => void
  onBattle: () => void
  onLogin: () => void
  onLogout: () => void
  user: string | null
  authAvailable: boolean
  error: string | null
  initialLogin: string
  onInfo: (page: 'methodology' | 'privacy') => void
}
export interface StoryProps {
  recap: Recap
  onClose: () => void
  onBattle: () => void
  onTimezone: (timezone: string) => void
  onShare: (slide: number, mode?: 'dna' | 'summary' | 'slide' | 'embed') => void
  onInfo: () => void
}
export interface ShareProps {
  recap: Recap
  opponent?: Recap
  slide: number
  mode?: 'dna' | 'summary' | 'slide' | 'embed'
  onClose: () => void
  apiBase: string
  url: string
}
export const SLIDE_MS = 9500
export const SITE = 'https://gitrecapped.puru.live/'
export const REPO = 'https://github.com/p0oru/GitRecapped'
