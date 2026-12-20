import type { Dataset, YearData } from './types'

function avatar(hue: string, accent: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${hue}"/><path d="M18 256Q20 164 120 159T238 256" fill="${accent}"/><path d="M67 85q0-59 62-59t62 59v48q0 58-62 58t-62-58Z" fill="#ffb799"/><path d="M50 112Q18 45 76 42 60-1 133 10t81 56q-28 28-99 10l-30 36-10-20Z" fill="#17141f"/><path d="M117 113v11m42-11v11m-36 23q12 14 27 0" fill="none" stroke="#17141f" stroke-width="8" stroke-linecap="round"/></svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

function demoYear(year: number, intensity: number): YearData {
  const start = Date.UTC(year, 0, 1)
  const last = Math.min(Date.UTC(year, 11, 31), Date.now())
  let seed = year
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const timestamps: string[] = []
  const days = Array.from({ length: Math.floor((last - start) / 86400000) + 1 }, (_, i) => {
    const date = new Date(start + i * 86400000)
    const weekend = [0, 6].includes(date.getUTCDay())
    const burst = i > 96 && i < 135
    const count =
      burst || random() < (weekend ? 0.29 : 0.75) * intensity
        ? 1 + Math.floor(random() * (burst ? 20 : 10) * intensity)
        : 0
    for (let n = 0; n < count; n++)
      if (random() < 0.73) {
        date.setUTCHours(Math.floor(8 + random() * 15), Math.floor(random() * 60))
        timestamps.push(date.toISOString())
      }
    return { date: date.toISOString().slice(0, 10), count }
  })
  const total = days.reduce((t, d) => t + d.count, 0)
  const remaining = total - timestamps.length
  const ps = Math.floor(remaining * 0.46)
  const issues = Math.floor(remaining * 0.18)
  const repositories = [
    ['pixel-loop/mixkit', 'TypeScript', 0.43],
    ['pixel-loop/radio', 'Rust', 0.27],
    ['spectrum/echo', 'Python', 0.16],
    ['pixel-loop/sprout', 'CSS', 0.08],
    ['canvas/chroma', 'JavaScript', 0.06],
  ] as const
  const repos = repositories.map(([name, language, share]) => ({
    name,
    language,
    count: Math.floor(total * share),
    languages: { [language]: Math.floor(share * 100000 * random() + 5000) },
  }))
  return {
    year,
    through: days.at(-1)!.date,
    days,
    commits: timestamps.length,
    prs: ps,
    merged: Math.floor(ps * 0.81),
    issues,
    closed: Math.floor(issues * 0.55),
    reviews: remaining - ps - issues,
    repoCount: repos.length,
    repos,
    timestamps,
    contacts: ['maple', 'juno', 'sol'].map((login, i) => ({
      login,
      avatar: avatar(['#fc7', '#6bf', '#ff7ca0'][i], '#b1f452'),
      count: Math.round((23 - 7 * i) * intensity),
    })),
    notes: ['Demo profile. All names, dates and activity in this example are fictional.'],
    source: 'demo',
  }
}

export function demo(year: number): Dataset {
  return {
    profile: {
      login: 'pixel-loop',
      name: 'Alex',
      avatar: avatar('#c1fc43', '#8655ff'),
      createdAt: '2018-01-01T00:00:00Z',
    },
    current: demoYear(year, 1),
    previous: demoYear(year - 1, 0.76),
    privateIncluded: false,
  }
}
