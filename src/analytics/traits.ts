import type { Repo, Stats, Trait, YearData } from '../types'
import { traitArtwork, type Emblem } from './artwork'

type Signals = Omit<Stats, 'trait' | 'secondary' | 'dna'>
type Candidate = Omit<Trait, 'artwork'> & { emblem: Emblem; eligible: boolean }

const percentScale = (value: number, maximum: number) => Math.min(100, Math.max(0, value) / maximum * 100)
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const count = new Intl.NumberFormat('en-US').format
const percentText = (value: number) => `${Math.round(value)}%`
const twoSignals = (first: number, second: number) => Math.max(first, second) * 0.72 + Math.min(first, second) * 0.28

export function traits(data: YearData, stats: Signals, repos: Repo[]): [Trait | null, Trait | null] {
  const commits = data.commits ?? 0
  const merged = data.merged ?? 0
  const closed = data.closed ?? 0
  const reviews = data.reviews ?? 0
  const interactions = sum(data.contacts.map(contact => contact.count))
  const { hours, weekend } = stats.schedule
  const sample = sum(hours)
  const timingWeight = Math.min(1, sample / 40)
  const night = sample ? (sum(hours.slice(0, 5)) + sum(hours.slice(22))) / sample * 100 : 0
  const early = sample ? sum(hours.slice(5, 10)) / sample * 100 : 0
  const repoCount = data.repoCount ?? repos.length
  const repoActivity = repos.map(repo => repo.count)
  const highestRepo = repoActivity.reduce((maximum, value) => Math.max(maximum, value), 0)
  const sampledRepoTotal = sum(repoActivity)
  const spread = sampledRepoTotal ? (1 - highestRepo / sampledRepoTotal) * 100 : 0
  const streak = stats.streak?.longest ?? 0
  const activePercent = stats.activePercent ?? 0
  const languagesAtFivePercent = stats.languages.filter(language => language.percent >= 5).length
  const entropy = -sum(stats.languages.map(language => {
    const fraction = language.percent / 100
    return fraction * Math.log(fraction)
  }))

  const candidates: Candidate[] = [
    {
      emblem: 'builder', name: 'The Builder', color: '#ff793e',
      description: 'You leave a trail of changes people can build on.',
      score: percentScale(commits, 320) * 0.8 + percentScale(highestRepo, 180) * 0.2,
      eligible: commits >= 12,
      reason: highestRepo
        ? `${count(commits)} commits and ${count(highestRepo)} recorded contributions to your most active public repository.`
        : `${count(commits)} commits in the available GitHub data.`,
    },
    {
      emblem: 'maintainer', name: 'The Maintainer', color: '#c1fc43',
      description: 'You stay with the work long enough to move it forward.',
      score: twoSignals(percentScale(merged, 36), percentScale(closed, 20)),
      eligible: merged + closed >= 6,
      reason: [
        ...(data.merged === null ? [] : [`${count(merged)} of your pull requests merged`]),
        ...(data.closed === null ? [] : [`${count(closed)} issues you closed`]),
      ].join(' and ') + '.',
    },
    {
      emblem: 'owl', name: 'The Night Owl', color: '#a184ff',
      description: 'The quietest hours are some of your busiest.',
      score: percentScale(night, 80) * timingWeight,
      eligible: sample >= 12 && night >= 35,
      reason: `${percentText(night)} of ${count(sample)} sampled commits landed from 10 p.m. through 4:59 a.m. in this time zone.`,
    },
    {
      emblem: 'explorer', name: 'The Explorer', color: '#66b6ff',
      description: 'You find your way into new corners of GitHub.',
      score: percentScale(repoCount, 18) * 0.8 + spread * 0.2,
      eligible: repoCount >= 4,
      reason: `${count(repoCount)} repositories in the activity data.`,
    },
    {
      emblem: 'bird', name: 'The Early Bird', color: '#ffd565',
      description: 'You get changes out the door before the day fills up.',
      score: percentScale(early, 80) * timingWeight,
      eligible: sample >= 12 && early >= 35,
      reason: `${percentText(early)} of ${count(sample)} sampled commits landed between 5 a.m. and 9:59 a.m. in this time zone.`,
    },
    {
      emblem: 'collaborator', name: 'The Collaborator', color: '#ff8bc2',
      description: 'You spend part of your GitHub year in other people’s pull requests and conversations.',
      score: twoSignals(percentScale(reviews, 27), percentScale(interactions, 35)),
      eligible: reviews >= 4 || interactions >= 8,
      reason: [
        ...(data.reviews === null ? [] : [`${count(reviews)} submitted reviews`]),
        ...(interactions === 0 ? [] : [`${count(interactions)} recorded public interactions`]),
      ].join(' and ') + '.',
    },
    {
      emblem: 'consistency', name: 'The Consistency King', color: '#67e4c4',
      description: 'You keep showing up, one day at a time.',
      score: percentScale(streak, 75) * 0.55 + percentScale(activePercent, 60) * 0.45,
      eligible: streak >= 7 || (stats.active ?? 0) >= 30,
      reason: `${count(streak)} days in your longest streak and activity on ${percentText(activePercent)} of the calendar days in this recap.`,
    },
    {
      emblem: 'weekend', name: 'The Weekend Warrior', color: '#ff9866',
      description: 'Saturday and Sunday are prime time for your commits.',
      score: percentScale(weekend, 80) * timingWeight,
      eligible: sample >= 12 && weekend >= 40,
      reason: `${percentText(weekend)} of ${count(sample)} sampled commits landed on Saturday or Sunday in this time zone.`,
    },
    {
      emblem: 'polymath', name: 'The Polymath', color: '#b9a7ff',
      description: 'The repositories you touched draw on several languages.',
      score: percentScale(entropy, Math.log(5)),
      eligible: languagesAtFivePercent >= 3,
      reason: `${count(languagesAtFivePercent)} languages each account for at least 5% of the measured public repository bytes.`,
    },
    {
      emblem: 'champion', name: 'The Open Source Champion', color: '#94ed8a',
      description: 'Your changes travel beyond repositories under your own login.',
      score: percentScale(stats.externalRepos, 9) * 0.5 + percentScale(stats.externalContributions, 80) * 0.5,
      eligible: stats.externalRepos >= 2 && stats.externalContributions >= 7,
      reason: `${count(stats.externalContributions)} recorded contributions across ${count(stats.externalRepos)} public repositories owned by other accounts.`,
    },
  ]

  const [primary, next] = candidates
    .filter(candidate => candidate.eligible)
    .sort((a, b) => b.score - a.score)
  if (!primary) return [null, null]

  const secondary = next && next.score >= 35 && next.score >= primary.score * 0.7 && primary.score - next.score <= 16
    ? next
    : null
  return [completeTrait(primary), secondary ? completeTrait(secondary) : null]
}

function completeTrait({ name, color, description, score, reason, emblem }: Candidate): Trait {
  return { name, color, description, score: Math.round(score), reason, artwork: traitArtwork(emblem, color) }
}
