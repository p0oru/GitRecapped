import { API, type GitHub, type Period, url } from './github'
import type { Profile, Repo, YearData } from '../types'

type SearchItem = {
  repository?: { full_name: string }
  sha?: string
  author?: { login: string } | null
  commit?: { author?: { date?: string } }
  repository_url?: string
  number?: number
}
type Results = { items: SearchItem[]; total_count: number; incomplete_results: boolean }
type WorkingSet = {
  result: YearData
  items: { kind: 'opened' | 'reviewed'; path: string }[]
  commitRepo?: string
}

async function search(client: GitHub, path: 'commits' | 'issues', q: string) {
  try {
    const { data } = await client.json<Results>(url(API, '/search/' + path, { q, per_page: '100' }))
    if (
      !Array.isArray(data?.items) ||
      data.incomplete_results !== false ||
      !Number.isSafeInteger(data.total_count) ||
      data.total_count < data.items.length
    )
      return null
    return data
  } catch {
    return null
  }
}

// Profile timelines and GitHub's search index have different inclusion rules.
// Keep a single source for repository counts instead of summing overlapping rows.
export async function recoverSearch(client: GitHub, profile: Profile, period: Period, working: WorkingSet) {
  const year = working.result
  if (year.commits !== null) return
  const by = 'author:' + profile.login
  const range = period.from + '..' + period.through
  const [commits, prs, issues] = await Promise.all([
    search(client, 'commits', by + ' author-date:' + range),
    search(client, 'issues', 'is:pr ' + by + ' created:' + range),
    search(client, 'issues', 'is:issue ' + by + ' created:' + range),
  ])
  if (!commits && !prs && !issues) return
  year.searchMetrics = true
  year.commits = commits?.total_count ?? null
  year.prs = prs?.total_count ?? null
  year.issues = issues?.total_count ?? null
  year.notes.push(
    'Monthly activity was incomplete. Available commit, pull request and issue totals use GitHub public search by author and author or creation date. Indexed commits can differ from contributions. Annual reviews require the complete timeline.',
  )
  const repos = new Map<string, Repo>()
  function record(name?: string) {
    if (!name || !/^[-a-z0-9]+\/[-a-z0-9_.]+$/i.test(name)) return
    const key = name.toLowerCase()
    const repo = repos.get(key) ?? { name, count: 0, languages: {}, language: null }
    repo.count++
    repos.set(key, repo)
    return name
  }
  const seen = new Set<string>()
  for (const hit of commits?.items ?? []) {
    if (hit.author?.login.toLowerCase() !== profile.login.toLowerCase() || !hit.sha || seen.has(hit.sha))
      continue
    const date = hit.commit?.author?.date
    if (!date || !Number.isFinite(Date.parse(date))) continue
    const iso = new Date(date).toISOString()
    if (iso.slice(0, 10) < period.from || iso.slice(0, 10) > period.through) continue
    seen.add(hit.sha)
    year.timestamps.push(iso)
    record(hit.repository?.full_name)
  }
  for (const hit of [...(prs?.items ?? []), ...(issues?.items ?? [])]) {
    const name = record(hit.repository_url?.split('https://api.github.com/repos/')[1])
    if (name && hit.number && prs?.items.includes(hit))
      working.items.push({ kind: 'opened', path: '/' + name + '/pull/' + hit.number })
  }
  if (year.timestamps.length) {
    working.commitRepo = undefined
    year.notes.push(
      'Commit times use ' +
        year.timestamps.length +
        ' verified author timestamps from the first page of GitHub commit search.',
    )
  }
  if (repos.size) {
    year.repos = [...repos.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    year.notes.push(
      'Repository activity covers up to 100 indexed results per available category. It excludes reviews and repository creation.',
    )
  }
}
