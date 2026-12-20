import { SITE, type Recap } from '../types'

export type CardTheme = 'dark' | 'light'
export type CardVariant = 'full' | 'compact'

const integer = new Intl.NumberFormat('en-US')
export const logoBranches = 'M9 23V9m7 10v-2a5 5 0 0 1 5-5h2'
export const logoNodes = [[9, 8.5], [9, 23.5], [16, 21], [23.5, 12]]

export function formatCount(value: number | null | undefined) {
  return value == null ? '—' : integer.format(value)
}

export function xmlText(value: string | number) {
  return Array.from(String(value)).filter(char => {
    const point = char.codePointAt(0) ?? 0
    return [9, 10, 13].includes(point) || (point >= 32 && point <= 0xd7ff)
      || (point >= 0xe000 && point <= 0xfffd) || point >= 0x10000
  }).join('').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!)
}

export function svgImage(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function shorten(value: string, length: number) {
  const characters = Array.from(value)
  return characters.length > length ? `${characters.slice(0, length - 1).join('')}…` : value
}

function fittedSize(value: string, width: number, maximum: number) {
  return Math.min(maximum, width / Math.max(1, Array.from(value).length * 0.84))
}

export function renderCard(recap: Recap, theme: CardTheme, variant: CardVariant): string {
  if (recap.privateIncluded) throw new Error('Private recaps cannot be exported.')
  const compact = variant === 'compact'
  const dark = theme === 'dark'
  const width = compact ? 460 : 720
  const height = compact ? 204 : 388
  const background = dark ? '#141417' : '#f1efe7'
  const ink = dark ? '#f6f5ee' : '#18181c'
  const muted = dark ? '#c6c4ce' : '#48464f'
  const accent = dark ? '#c1fc43' : '#314c03'
  const line = dark ? '#515159' : '#b6b4aa'
  const { current, profile, stats } = recap
  const title = current.source === 'demo' ? `${current.year} GitRecapped demo` : `${profile.login}'s ${current.year} GitRecapped`
  const handle = shorten(`@${profile.login}`, 40)
  const languages = shorten(stats.languages.slice(0, 3).map(language => language.name).join(' · ') || 'Unavailable', 46)
  const repo = shorten(current.repos[0]?.name ?? 'Unavailable', 46)
  const numberSize = compact ? 24 : 29
  const metricY = compact ? 134 : 191
  const metrics = [[formatCount(stats.total), 'Contributions'], [formatCount(stats.active), 'Active days'], [formatCount(stats.streak?.longest), 'Longest streak']]
  const columns = metrics.map(([value, label], index) => {
    const x = 26 + (compact ? 145 : 138) * index
    return `<text x="${x}" y="${metricY}" fill="${accent}" font-size="${numberSize}" font-weight="800">${xmlText(value)}</text>
      <text x="${x}" y="${metricY + 21}" fill="${muted}" font-size="12">${label}</text>`
  }).join('')
  const detailed = compact ? '' : `
    <text x="26" y="258" fill="${muted}" font-size="12">TOP LANGUAGES</text>
    <text x="26" y="281" fill="${ink}" font-size="${fittedSize(languages, 418, 17)}" font-weight="700">${xmlText(languages)}</text>
    <text x="26" y="313" fill="${muted}" font-size="12">TOP REPOSITORY</text>
    <text x="26" y="336" fill="${ink}" font-size="${fittedSize(repo, 418, 17)}" font-weight="700">${xmlText(repo)}</text>
    ${stats.dna ? `<image x="468" y="92" width="225" height="225" href="${xmlText(svgImage(stats.dna))}"/>` : ''}
    <text x="693" y="337" text-anchor="end" fill="${muted}" font-size="12">CODING DNA</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title">
    <title id="title">${xmlText(title)}</title>
    <rect width="${width}" height="${height}" rx="16" fill="${background}"/>
    <g font-family="Arial, Helvetica, sans-serif">
      <g transform="translate(26 22) scale(.72)">
        <rect width="32" height="32" rx="8" fill="${accent}"/>
        <path d="${logoBranches}" fill="none" stroke="${background}" stroke-width="2" stroke-linecap="round"/>
        ${logoNodes.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="${background}"/>`).join('')}
      </g>
      <text x="58" y="41" fill="${ink}" font-size="19" font-weight="800">GitRecapped</text>
      <text x="${width - 26}" y="41" text-anchor="end" fill="${accent}" font-size="20" font-weight="800">${current.source === 'demo' ? 'Demo / ' : ''}${current.year}</text>
      <path d="M26 56H${width - 26}" stroke="${line}"/>
      <text x="26" y="${compact ? 91 : 112}" fill="${ink}" font-size="${fittedSize(handle, 408, compact ? 25 : 37)}" font-weight="800">${xmlText(handle)}</text>
      ${compact ? '' : `<text x="26" y="141" fill="${muted}" font-size="16">${xmlText(stats.trait?.name ?? 'Year on GitHub')}</text>`}
      ${columns}
      ${detailed}
      <path d="M26 ${height - 38}H${width - 26}" stroke="${line}"/>
      <text x="26" y="${height - 16}" fill="${muted}" font-size="12">${new URL(SITE).host}</text>
    </g>
  </svg>`
}

export function cardEndpoint(apiBase: string, recap: Recap, theme: CardTheme, variant: CardVariant) {
  const params = new URLSearchParams({ user: recap.profile.login, year: `${recap.current.year}`, theme, variant })
  return `${apiBase.replace(/\/$/, '')}/api/card?${params}`
}

export function cardMarkdown(recap: Recap, image: string, recapUrl: string) {
  return `[![${recap.profile.login}'s ${recap.current.year} GitRecapped](<${image}>)](<${recapUrl}>)`
}
