import type { Recap } from '../types'

const categories: [string, (recap: Recap) => number | null][] = [
  ['Contributions', recap => recap.stats.total],
  ['Commits', recap => recap.current.commits],
  ['Active days', recap => recap.stats.active],
  ['Longest streak', recap => recap.stats.streak?.longest ?? null],
  ['Pull requests', recap => recap.current.prs],
  ['Code reviews', recap => recap.current.reviews],
  ['Repositories', recap => recap.current.repoCount],
  ['Languages sampled', recap => recap.stats.languages.length || null],
  ['Weekend commits', recap => recap.current.timestamps.length ? recap.stats.schedule.weekdays[0] + recap.stats.schedule.weekdays[6] : null],
]

type Outcome = 'left' | 'right' | 'Tie' | 'Unavailable'

export function battleRows(left: Recap, right: Recap) {
  return categories.map(([label, read]) => {
    const a = read(left)
    const b = read(right)
    const mixed = !!left.current.searchMetrics !== !!right.current.searchMetrics
    const incompatible = mixed && ['Commits', 'Pull requests', 'Languages sampled'].includes(label)
    const win: Outcome = incompatible || a == null || b == null ? 'Unavailable' : a === b ? 'Tie' : a > b ? 'left' : 'right'
    return { label, a, b, win }
  })
}

export function battlePoints(rows: ReturnType<typeof battleRows>) {
  return {
    left: rows.filter(row => row.win === 'left').length,
    right: rows.filter(row => row.win === 'right').length,
    tied: rows.filter(row => row.win === 'Tie').length,
  }
}
