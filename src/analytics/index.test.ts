import { describe, expect, it } from 'vitest'
import type { Dataset, Repo, YearData } from '../types'
import { analyze } from './index'

function year(overrides: Partial<YearData> = {}): YearData {
  return {
    year: 2024, through: '2024-12-31', days: [],
    commits: null, prs: null, merged: null, issues: null, closed: null, reviews: null,
    repos: [], repoCount: null, timestamps: [], contacts: [], notes: [], source: 'demo',
    ...overrides,
  }
}

function dataset(current: Partial<YearData> = {}, previous: Partial<YearData> | null = null): Dataset {
  return {
    profile: { login: 'Sample', name: null, avatar: '', createdAt: '2020-01-01' },
    current: year(current),
    previous: previous ? year({ year: 2023, through: '2023-12-31', ...previous }) : null,
    privateIncluded: false,
  }
}

function repo(name: string, count: number, languages: Repo['languages'] = {}): Repo {
  return { name, count, language: Object.keys(languages)[0] ?? null, languages }
}

const activity = (date: string, count: number) => ({ date, count })
const sampleAt = (utc: string, count = 40) => Array<string>(count).fill(utc)

describe('calendar', () => {
  it('fills calendar gaps, sorts sparse days and ignores duplicate or out-of-range input', () => {
    const recap = analyze(dataset({
      through: '2024-03-02',
      days: [
        activity('2024-03-01', 7), activity('2024-02-29', 4), activity('2024-02-29', 2),
        activity('2024-03-03', 9), activity('2023-12-31', 8), activity('2024-02-30', 27),
        activity('2024-01-17', 0), activity('2024-03-02', 1),
      ],
    }), 'UTC')
    expect(recap.stats).toMatchObject({
      total: 12, active: 3, average: 4, activePercent: 3 / 62 * 100,
      busiestMonth: 2, months: [0, 4, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      streak: { longest: 3, start: '2024-02-29', end: '2024-03-02', current: 3, inactive: 59 },
      records: {
        bestDay: activity('2024-03-01', 7), bestWeek: activity('2024-02-25', 12),
        first: '2024-02-29', last: '2024-03-02',
      },
    })
  })

  it('ends an active run at the through date, breaking ties in favor of earlier days', () => {
    const recap = analyze(dataset({
      through: '2024-01-06',
      days: [
        activity('2024-01-01', 2), activity('2024-01-02', 2),
        activity('2024-01-04', 2), activity('2024-01-05', 2),
      ],
    }), 'UTC')
    expect(recap.stats.streak).toEqual({ longest: 2, start: '2024-01-01', end: '2024-01-02', current: 0, inactive: 1 })
    expect(recap.stats.records.bestDay).toEqual(activity('2024-01-01', 2))
    expect(recap.stats.records.bestWeek).toEqual(activity('2024-01-01', 8))
  })

  it('distinguishes unavailable calendars from a measured zero across a leap year', () => {
    const empty = analyze(dataset(), 'UTC').stats
    const unavailable = analyze(dataset({ days: null }), 'UTC').stats
    expect(empty).toMatchObject({ total: 0, active: 0, average: 0, busiestMonth: null, trait: null })
    expect(empty.streak).toEqual({ longest: 0, start: null, end: null, current: 0, inactive: 366 })
    expect(unavailable).toMatchObject({ total: null, active: null, average: null, activePercent: null, streak: null })
    expect(empty.dna).not.toBe(unavailable.dna)
  })
})

describe('schedule and repositories', () => {
  it('buckets UTC instants using the chosen local weekday, DST and half-hour offsets', () => {
    const input = dataset({
      timestamps: [
        '2024-01-01T01:00:00Z', '2024-03-10T09:59:00Z', '2024-03-10T10:00:00Z',
        '2024-03-12T02:35:00Z', '2024-12-31T23:59:59Z', '2025-01-01T00:00:00Z', 'invalid',
      ],
    })
    const pacific = analyze(input, 'America/Los_Angeles').stats.schedule
    expect(pacific.heat[0][17]).toBe(1)
    expect(pacific.heat[0][1]).toBe(1)
    expect(pacific.heat[0][3]).toBe(1)
    expect(pacific).toMatchObject({ weekend: 60, evening: 40, morning: 0, peakDay: 0, peakHour: 1 })
    const india = analyze(input, 'Asia/Kolkata').stats.schedule
    expect(india.heat[1][6]).toBe(1)
    expect(india.heat[2][8]).toBe(1)
    expect(india.heat[3][5]).toBe(1)
    expect(india.hours.reduce((a, b) => a + b, 0)).toBe(5)
    expect(analyze(input, 'invalid/timezone').timezone).toBe('UTC')
  })

  it('totals available repository bytes and compares public owners case-insensitively', () => {
    const recap = analyze(dataset({
      repos: [
        repo('sample/mine', 7, { JavaScript: 20, TypeScript: 60 }),
        repo('SAMPLE/MINE', 3, { JavaScript: 20, TypeScript: 60 }),
        repo('other/open', 4, { TypeScript: 20 }),
        repo('other/missing', 1),
      ],
    }), 'UTC')
    expect(recap.stats.externalRepos).toBe(2)
    expect(recap.stats.externalContributions).toBe(5)
    expect(recap.stats.languages).toEqual([
      { name: 'TypeScript', bytes: 80, percent: 80, color: '#73b6ff' },
      { name: 'JavaScript', bytes: 20, percent: 20, color: '#f1df59' },
    ])
  })
})

describe('year-over-year comparisons', () => {
  it('clips a wider prior to Feb 28 when the selected year is cut off on Feb 29', () => {
    const recap = analyze(dataset({
      through: '2024-02-29', commits: 4, days: [activity('2024-02-29', 3)],
    }, {
      commits: 100, days: [activity('2023-02-28', 4), activity('2023-03-01', 100)],
    }), 'UTC')
    expect(recap.previous?.through).toBe('2023-02-28')
    expect(recap.changes[0]).toEqual({ label: 'Contributions', value: 3, previous: 4, delta: -1, percent: -25 })
    expect(recap.changes[2]).toEqual({ label: 'Commits', value: 4, previous: null, delta: null, percent: null })
  })

  it('preserves known same-window zeroes and has no percent change from a zero baseline', () => {
    const recap = analyze(dataset({
      through: '2024-02-29', commits: 4, days: [activity('2024-02-29', 3)],
      repos: [repo('Sample/a', 4, { TypeScript: 100 })],
    }, {
      through: '2023-02-28', commits: 0, days: [],
      repos: [repo('Sample/b', 1, { JavaScript: 25, TypeScript: 75 })],
    }), 'UTC')
    expect(recap.changes[0]).toEqual({ label: 'Contributions', value: 3, previous: 0, delta: 3, percent: null })
    expect(recap.changes[2]).toEqual({ label: 'Commits', value: 4, previous: 0, delta: 4, percent: null })
    expect(recap.changes[7]).toMatchObject({ label: 'TypeScript share', value: 100, previous: 75, delta: 25 })
  })

  it('does not compare differently sourced or shorter prior years', () => {
    const current = { through: '2024-09-01', commits: 6 }
    expect(analyze(dataset(current, { source: 'public' }), 'UTC').prior).toBeNull()
    expect(analyze(dataset(current, { through: '2023-08-29' }), 'UTC').prior).toBeNull()
    expect(analyze(dataset(current), 'UTC').changes.every(change => change.previous === null)).toBe(true)
  })

  it('does not treat years before the account existed as measured zeroes', () => {
    const input = dataset({}, { commits: 0, days: [] })
    input.profile.createdAt = '2024-01-01T03:00:00Z'
    const recap = analyze(input, 'UTC')
    expect(recap.prior).toBeNull()
    expect(recap.changes.every(change => change.previous === null)).toBe(true)
  })
})

describe('archetypes and Coding DNA', () => {
  const scenarios: [string, Partial<YearData>][] = [
    ['The Builder', { commits: 350 }],
    ['The Maintainer', { merged: 40, closed: 11 }],
    ['The Night Owl', { timestamps: sampleAt('2024-01-02T23:00:00Z') }],
    ['The Explorer', { repoCount: 25 }],
    ['The Early Bird', { timestamps: sampleAt('2024-01-02T05:00:00Z') }],
    ['The Collaborator', { reviews: 30, contacts: [{ avatar: '', login: 'other', count: 37 }] }],
    ['The Consistency King', { days: Array.from({ length: 90 }, (_, i) => activity(new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10), 1)) }],
    ['The Weekend Warrior', { timestamps: sampleAt('2024-01-07T15:00:00Z') }],
    ['The Polymath', { repos: [repo('Sample/a', 4, { CSS: 20, HTML: 20, TypeScript: 20 })] }],
    ['The Open Source Champion', { repos: Array.from({ length: 9 }, (_, i) => repo(`other/repo-${i}`, 10)) }],
  ]
  it.each(scenarios)('can select %s using measured signals', (name, stats) => {
    const trait = analyze(dataset(stats), 'UTC').stats.trait
    expect(trait).toMatchObject({ name, score: expect.any(Number), artwork: expect.stringMatching(/^<svg/) })
    expect(trait?.reason).toMatch(/\d/)
  })

  it('uses distinct emblem artwork and assigns a close secondary trait', () => {
    const artwork = scenarios.map(([, stats]) => analyze(dataset(stats), 'UTC').stats.trait?.artwork)
    expect(new Set(artwork).size).toBe(10)
    const stats = analyze(dataset({ commits: 320, timestamps: sampleAt('2024-01-02T01:00:00Z', 35) }), 'UTC').stats
    expect(stats.trait).toMatchObject({ name: 'The Night Owl', score: 88 })
    expect(stats.secondary).toMatchObject({ name: 'The Builder', score: 80 })
  })

  it('ignores tiny timing samples and generates stable, distinct SVG from actual data', () => {
    const current = {
      days: [activity('2024-01-02', 2), activity('2024-01-03', 3)],
      timestamps: sampleAt('2024-01-02T23:00:00Z', 11),
    }
    const recap = analyze(dataset(current), 'UTC')
    expect(recap.stats.trait).toBeNull()
    expect(recap.stats.dna).toContain('viewBox="0 0 900 900"')
    expect(recap.stats.dna).toBe(analyze(dataset({ ...current, days: [...current.days].reverse() }), 'UTC').stats.dna)
    expect(recap.stats.dna).not.toBe(analyze(dataset({ ...current, days: [activity('2024-01-02', 12)] }), 'UTC').stats.dna)
    expect(recap.stats.dna).not.toBe(analyze(dataset(current), 'America/Los_Angeles').stats.dna)
    expect(recap.stats.dna).not.toMatch(/NaN|Infinity|<script|<image/)
  })
})
