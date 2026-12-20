import type { Repo, Stats, YearData } from '../types'

export type Emblem = 'builder' | 'maintainer' | 'owl' | 'explorer' | 'bird' | 'collaborator'
  | 'consistency' | 'weekend' | 'polymath' | 'champion'

type Signals = Omit<Stats, 'trait' | 'secondary' | 'dna'>
type Point = [number, number]

const TURN = Math.PI * 2
const PALETTE = ['#c1fc43', '#a184ff', '#ff793e', '#ff8bc2', '#66b6ff', '#ffda77', '#67e4c4']
const BACKGROUND = '#0d0d12'
const INK = '#efeee6'
const round = (value: number) => Math.round(value * 10) / 10
const range = (size: number, draw: (index: number) => string) => Array.from({ length: size }, (_, index) => draw(index)).join('')
const point = (center: number, radius: number, angle: number): Point =>
  [round(center + Math.cos(angle) * radius), round(center + Math.sin(angle) * radius)]
const coordinates = ([x, y]: Point) => `${x} ${y}`
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const path = (points: Point[], closed = false) => `M${points.map(coordinates).join('L')}${closed ? 'Z' : ''}`

function arc(center: number, radius: number, start: number, sweep: number) {
  return `M${coordinates(point(center, radius, start))}A${radius} ${radius} 0 ${sweep > Math.PI ? 1 : 0} 1 ${coordinates(point(center, radius, start + sweep))}`
}

function texture(size: number) {
  return `<defs><pattern id="dot" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".65" fill="#8e8999"/></pattern></defs>
    <path d="M0 0h${size}v${size}H0z" fill="${BACKGROUND}"/>
    <path d="M0 0h${size}v${size}H0z" fill="url(#dot)" opacity=".21"/>`
}

function register(size: number, color: string) {
  const far = size - 36
  return `<g fill="none" stroke="${color}" opacity=".65"><rect x="18" y="18" width="${size - 36}" height="${size - 36}" opacity=".24"/>
    <path d="M36 59V36h23m${far - 82} 0h23v23m0 ${far - 82}v23h-23m-${far - 82} 0H36v-23"/>
    <path d="M30 42h24M42 30v24M${far - 18} 42h24M${far - 6} 30v24M30 ${far - 6}h24M42 ${far - 18}v24M${far - 18} ${far - 6}h24M${far - 6} ${far - 18}v24" opacity=".38"/>
  </g>`
}

function framedEmblem(art: string, color: string) {
  const rose = range(120, i => {
    const angle = i / 120 * TURN
    const highlighted = i % 10 === 0
    return `M${coordinates(point(360, highlighted ? 275 : 282, angle))}L${coordinates(point(360, 290, angle))}`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="720" viewBox="0 0 720 720">
    ${texture(720)}
    <circle cx="360" cy="360" r="279" fill="${color}" opacity=".055"/>
    <g fill="none" stroke="${color}">
      <circle cx="360" cy="360" r="267" opacity=".32"/>
      <circle cx="360" cy="360" r="229" stroke-dasharray="1 8" opacity=".42"/>
      <circle cx="360" cy="360" r="186" opacity=".17"/>
      <path d="${rose}" opacity=".55"/>
      <path d="M360 53v56m0 502v56M53 360h56m502 0h56" opacity=".5"/>
      <path d="M124 124l50 50m372 372 50 50M124 596l50-50m372-372 50-50" opacity=".18"/>
    </g>
    ${art}
    ${register(720, color)}
  </svg>`
}

const LAYOUT: Record<Emblem, (color: string) => string> = {
  builder: color => {
    const cube = '<path d="M360 204l117 65v142l-117 66-117-66V269Z"/><path d="m243 269 117 67 117-67m-117 67v141"/>'
    const hatch = range(12, i => `M${248 + i * 9} ${286 + i * 5}v114`)
    return `<g stroke="${color}" fill="none"><g transform="translate(0 -34)" opacity=".35">${cube}</g>
      <g transform="translate(0 38)" opacity=".4">${cube}</g>
      <path d="M360 204l117 65v142l-117 66-117-66V269Z" fill="${BACKGROUND}"/>
      <g stroke-width="3">${cube}</g><path d="${hatch}" opacity=".32"/>
      <path d="M360 204l117 65-117 67-117-67Z" fill="${color}" opacity=".82"/>
      <path d="m360 221 84 48-84 48-84-48Z" stroke="${BACKGROUND}" stroke-width="2"/>
      <path d="m360 234 61 35-61 35-61-35Z" fill="${INK}" stroke="none"/>
      <path d="M378 367l79-45v79l-79 44Z" stroke-width="1.5"/>
      <path d="m394 375 47-27v15l-47 27Z" fill="${color}"/><path d="m394 405 47-27v8l-47 26Z" fill="${color}" opacity=".58"/>
    </g>`
  },
  maintainer: color => {
    const teeth = Array.from({ length: 96 }, (_, index) => point(360, index % 4 < 2 ? 170 : 155, index / 96 * TURN))
    const contacts = range(12, i => {
      const angle = i / 12 * TURN - Math.PI / 2
      const [x, y] = point(360, 195, angle)
      return `<circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 6 : 3}" fill="${i % 3 === 0 ? INK : color}"/>`
    })
    return `<g stroke="${color}" fill="none">
      <path d="${path(teeth, true)}" fill="${color}" fill-opacity=".22" stroke-width="3"/>
      <circle cx="360" cy="360" r="141" fill="${BACKGROUND}" stroke-width="2"/>
      <circle cx="360" cy="360" r="129" stroke-dasharray="7 3" opacity=".55"/>
      <circle cx="360" cy="360" r="110" opacity=".38"/>
      ${contacts}<path d="m296 317h128l32 54-32 53H296l-32-53Z" fill="${color}"/>
      <path d="m296 367 47 4 16-21 22 42 16-23h26" stroke="${BACKGROUND}" stroke-width="9"/>
      <path d="M334 288h52m-26-26v52m-13 138h26" stroke="${color}" stroke-width="3"/>
    </g>`
  },
  owl: color => `<g fill="none" stroke="${color}">
    <path d="M360 185A175 175 0 1 1 185 360 138 138 0 0 0 360 185Z" fill="${color}" opacity=".21"/>
    <path d="M211 271l54 28 95-20 95 20 54-28-18 133c-20 36-60 65-131 95-71-30-111-59-131-95Z" fill="${BACKGROUND}" stroke-width="2.5"/>
    <path d="m221 287 66 36 73-21 72 21 67-36-24 100-47 40-68 33-68-33-47-40Z" fill="${color}" fill-opacity=".27"/>
    <path d="M256 345c34-35 64-25 91 13-25 30-67 31-91-13Zm208 0c-34-35-64-25-91 13 25 30 67 31 91-13Z" fill="${color}"/>
    <circle cx="304" cy="348" r="12" fill="${BACKGROUND}" stroke="none"/><circle cx="416" cy="348" r="12" fill="${BACKGROUND}" stroke="none"/>
    <circle cx="308" cy="344" r="3" fill="${INK}"/><circle cx="420" cy="344" r="3" fill="${INK}"/>
    <path d="m360 394 16-13-16 45-16-45Z" fill="${INK}" stroke="none"/>
    <path d="m296 400 44 40m84-40-44 40M360 201v48m-24-24h48" stroke-width="2"/>
  </g>`,
  explorer: color => {
    const orbits = range(9, i => `<ellipse cx="360" cy="360" rx="${40 + 15 * i}" ry="152" transform="rotate(34 360 360)" opacity="${i % 2 ? '.28' : '.65'}"/>`)
    return `<g fill="none" stroke="${color}">
      <circle cx="360" cy="360" r="176" fill="${color}" fill-opacity=".10" stroke-width="2"/>
      ${orbits}<path d="M244 427c63 32 133 25 204-33m-191-35c44 25 136 17 201-48m-176-22c49 5 90-9 133-46" opacity=".55"/>
      <path d="m451 226-62 169-136 75 70-147Z" fill="${BACKGROUND}" stroke-width="2"/>
      <path d="m451 226-62 169-29-35Z" fill="${INK}" stroke="none"/>
      <path d="m451 226-91 134-37-37Z" fill="${color}" stroke="none"/>
      <path d="m253 470 107-110 29 35Z" fill="${color}" opacity=".5" stroke="none"/>
      <circle cx="360" cy="360" r="9" fill="${BACKGROUND}"/>
      <path d="M420 203l42 36m-18-70v39m-20-19h39m-214 324h39m-20-20v40" opacity=".74"/>
    </g>`
  },
  bird: color => {
    const sun = range(12, i => {
      const y = 327 + i * 9
      const halfWidth = Math.sqrt(142 ** 2 - (y - 350) ** 2)
      return `M${360 - round(halfWidth)} ${y}h${round(halfWidth * 2)}`
    })
    return `<g fill="none" stroke="${color}">
      <path d="M220 326a142 142 0 0 1 280 0Z" fill="${color}" opacity=".84"/>
      <path d="${sun}" stroke-width="5"/><path d="M202 442h316m-282 18h248m-220 18h191m-157 18h121" opacity=".54"/>
      <path d="m216 312 108 24 59 64-109 3 64 31 119-21 62-64-74-2-38-46-24 34-38-80-52-29 31 70Z" fill="${BACKGROUND}" stroke-width="2"/>
      <path d="m336 352 59 57 62 4 62-64-72-2-40-46-24 34-39-80-51-29Z" fill="${INK}" stroke="none"/>
      <path d="m338 434 119-21-64-4-119-6Z" fill="${color}" stroke="none"/>
      <path d="m216 312 108 24 69 73-22-48-47-65Z" fill="${color}" stroke="none"/>
      <path d="M198 215h34m-17-17v34m272-1h24m-12-12v24" stroke-width="2"/>
    </g>`
  },
  collaborator: color => {
    const forks = range(3, i => {
      const angle = i * 120
      return `<g transform="rotate(${angle} 360 360)"><path d="M360 213v67q0 23-20 43l-18 18m38-61q0 23 20 43l18 18" stroke="${BACKGROUND}" stroke-width="23"/>
      <path d="M360 213v67q0 23-20 43l-18 18m38-61q0 23 20 43l18 18" stroke-width="12"/>
      <circle cx="360" cy="211" r="17" fill="${BACKGROUND}" stroke-width="4"/>
      <circle cx="360" cy="211" r="5" fill="${INK}" stroke="none"/></g>`
    })
    return `<g fill="none" stroke="${color}">
      <path d="m360 175 162 92v185l-162 93-162-93V267Z" opacity=".35"/>
      <circle cx="360" cy="360" r="118" fill="${color}" fill-opacity=".19"/>
      <circle cx="360" cy="360" r="104" stroke-dasharray="2 6"/>
      ${forks}
      <path d="m360 324 31 18v36l-31 18-31-18v-36Z" fill="${color}"/>
      <path d="m348 360 8 8 16-18" stroke="${BACKGROUND}" stroke-width="4"/>
    </g>`
  },
  consistency: color => {
    const loops = range(8, i => {
      const size = 73 + 11 * i
      return `<rect x="${360 - size}" y="${360 - size}" width="${size * 2}" height="${size * 2}" rx="25" transform="rotate(${i * 7} 360 360)" opacity="${1 - i / 12}"/>`
    })
    return `<g fill="none" stroke="${color}" stroke-width="2">
      ${loops}
      <rect x="298" y="298" width="124" height="124" rx="20" fill="${BACKGROUND}"/>
      ${range(25, i => `<rect x="${311 + (i % 5) * 20}" y="${311 + Math.floor(i / 5) * 20}" width="16" height="16" rx="2" fill="${i % 4 === 0 ? INK : color}" opacity="${i % 7 === 0 ? '.35' : '.9'}"/>`)}
    </g>`
  },
  weekend: color => `<g fill="none" stroke="${color}">
    ${range(10, i => `<path d="M${203 + i * 8} ${257 + i * 5}h${157 - i * 15}m-${157 - i * 15} 207h${157 - i * 15}" opacity="${.25 + i * .055}"/>`)}
    <path d="M242 265h211l62 63-62 129H242l-38-66Z" fill="${color}" fill-opacity=".13" stroke-width="2"/>
    <path d="m376 219-106 156h76l-30 124 142-171h-86l37-109Z" fill="${BACKGROUND}" stroke-width="4"/>
    <path d="m375 239-80 118h73l-26 92 93-108h-83l33-102Z" fill="${color}" stroke="none"/>
    <path d="m368 357-26 92 93-108-50 9Z" fill="${INK}" stroke="none"/>
    <path d="M461 278h32m-16-16v32M230 466h32m-16-16v32" stroke-width="2"/>
  </g>`,
  polymath: color => {
    const triangles = range(6, i => `<path d="M360 189l148 256H212Z" transform="rotate(${i * 60} 360 360)" fill="${PALETTE[i]}" fill-opacity=".18" stroke="${PALETTE[i]}" stroke-width="1.5"/>`)
    return `<g fill="none" stroke="${color}">
      <circle cx="360" cy="360" r="171" stroke-width="2"/>${triangles}
      <path d="M360 289l61 35v72l-61 35-61-35v-72Z" fill="${BACKGROUND}" stroke-width="3"/>
      <path d="m360 308 45 26v52l-45 26-45-26v-52Z" fill="${color}"/>
      <path d="m360 308 45 26-45 26-45-26Zm0 52 45 26-45 26Z" fill="${INK}" stroke="none"/>
    </g>`
  },
  champion: color => {
    const branches = range(7, i => {
      const x = 298 - i * 9
      const y = 500 - i * 22
      return `<path d="M${x} ${y}q-43 ${-17 - i} -57 -47 54 18 57 47Z" fill="${i % 2 ? color : INK}" fill-opacity=".78"/>`
    })
    return `<g fill="none" stroke="${color}"><path d="M305 508Q198 447 209 305m206 203q107-61 96-203" stroke-width="3"/>
      ${branches}<g transform="translate(720) scale(-1 1)">${branches}</g>
      <path d="M360 207q53 43 108 48v93q-1 96-108 140-107-44-108-140v-93q55-5 108-48Z" fill="${BACKGROUND}" stroke-width="3"/>
      <path d="M360 230q49 34 89 42v72q-2 85-89 123-87-38-89-123v-72q40-8 89-42Z" fill="${color}" fill-opacity=".2"/>
      <path d="M360 277v55m0 39v55m-57-107 38 21m38 0 38-21m-114 73 38-22m38 0 38 22" stroke-width="6"/>
      <path d="m360 322 28 16v33l-28 16-28-16v-33Z" fill="${color}"/>
      <circle cx="360" cy="355" r="11" fill="${INK}" stroke="none"/>
    </g>`
  },
}

export function traitArtwork(emblem: Emblem, color: string) {
  return framedEmblem(LAYOUT[emblem](color), color)
}

function signature(year: YearData, stats: Signals, repos: Repo[]) {
  const signals = [
    year.year, year.through, stats.total, stats.active, stats.streak?.longest,
    year.repoCount ?? repos.length, year.reviews, ...stats.months, ...stats.schedule.hours, ...stats.schedule.weekdays,
    ...stats.languages.flatMap(language => [language.name, language.bytes]),
    ...year.contacts.map(contact => contact.count).sort((a, b) => b - a),
  ].join('|')
  let number = 2166136261
  for (let i = 0; i < signals.length; i += 1) number = Math.imul(number ^ signals.charCodeAt(i), 16777619)
  return number >>> 0
}

export function codingDNA(year: YearData, stats: Signals, repos: Repo[]) {
  const center = 450
  const seed = signature(year, stats, repos)
  const phase = seed / 0x100000000 * TURN
  const palette = stats.languages.length ? stats.languages.slice(0, 6).map(language => language.color) : PALETTE
  const colorAt = (i: number) => palette[i % palette.length]
  const highestMonth = Math.max(1, ...stats.months)
  const highestHour = Math.max(1, ...stats.schedule.hours)
  const activity = Math.min((stats.activePercent ?? 0) / 75, 1)
  const volume = Math.min(Math.log1p(stats.total ?? 0) / Math.log(1501), 1)
  const streak = Math.min((stats.streak?.longest ?? 0) / 90, 1)
  const repositorySample = year.repoCount ?? repos.length
  const conversation = sum(year.contacts.map(contact => contact.count)) + (year.reviews ?? 0)
  const nodes = Math.min(24, repositorySample)
  const spokes = 6 + Math.min(18, Math.ceil(Math.sqrt(conversation)))
  const top = -Math.PI / 2

  const monthArcs = range(12, i => {
    const start = top + (i + 0.08) / 12 * TURN
    const count = stats.months[i]
    const height = count / highestMonth
    const [x, y] = point(center, 393, start)
    const [endX, endY] = point(center, 393 + 17 * height, start)
    return `<path d="${arc(center, 371, start, TURN / 12 * .82)}" stroke="${colorAt(i)}" opacity=".23"/>
      <path d="${arc(center, 381, start, TURN / 12 * Math.max(.012, height * .82))}" stroke="${colorAt(i)}" stroke-width="8"/>
      <path d="M${x} ${y}L${endX} ${endY}" stroke="${INK}" opacity=".5"/>`
  })

  const hours = range(24, i => {
    const angle = top + (i / 24 * TURN)
    const weight = stats.schedule.hours[i] / highestHour
    return `<path d="M${coordinates(point(center, 320, angle))}L${coordinates(point(center, 322 + weight * 35, angle))}" stroke="${colorAt(i)}" opacity="${round(.25 + weight * .75)}" stroke-width="${weight > .5 ? 3 : 1}"/>`
  })

  const threads = range(18, i => {
    const points = Array.from({ length: 120 }, (_, index) => {
      const angle = index / 120 * TURN
      const offset = i / 18 * TURN
      const month = Math.floor(index / 10)
      const annualPattern = (stats.months[month] + (stats.months[(month + 1) % 12] - stats.months[month]) * (index % 10 / 10)) / highestMonth
      const weft = Math.sin(angle * (3 + seed % 3) + offset + phase) * (23 + 54 * volume) * (0.66 + annualPattern * 0.34)
      const warp = Math.cos(angle * (5 + seed % 4) - offset + phase) * (22 + 42 * streak)
      const radius = 144 + i * (3 + 1.7 * activity) + weft + warp
      return point(center, radius, angle + .09 * Math.sin(angle * 4 + offset))
    })
    return `<path d="${path(points, true)}" stroke="${colorAt(i)}" stroke-width="${i % 5 === 0 ? 3.1 : 1.3}" opacity="${i % 5 === 0 ? '.88' : '.61'}"/>`
  })

  const orbit = range(nodes, i => {
    const angle = i / nodes * TURN + phase
    const radius = 274 + (i % 4) * 10
    const [x, y] = point(center, radius, angle)
    return `<path d="M${coordinates(point(center, radius - 13, angle))}L${x} ${y}" stroke="${colorAt(i)}"/>
      <circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 5 : 2.5}" fill="${colorAt(i)}"/>`
  })

  const constellation = range(spokes, i => {
    const angle = i / spokes * TURN + phase
    const start = point(center, 75 + 7 * (i % 4), angle)
    const end = point(center, 77 + 7 * ((i + 3) % 4), angle + TURN * (0.19 + (seed % 5) * 0.026))
    return `<path d="M${coordinates(start)}L${coordinates(end)}" stroke="${colorAt(i)}" opacity=".36"/><circle cx="${start[0]}" cy="${start[1]}" r="2" fill="${INK}"/>`
  })

  const languageMarks = stats.languages.filter(language => language.percent >= .7)
  let cursor = top
  const languageRing = languageMarks.map(language => {
    const width = language.percent / 100 * TURN
    const segment = arc(center, 308, cursor + .012, width - .024)
    cursor += width
    return `<path d="${segment}" stroke="${language.color}" stroke-width="4" opacity=".86"/>`
  }).join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">
    ${texture(900)}
    <circle cx="450" cy="450" r="360" fill="#111017" stroke="#302b38"/>
    <circle cx="450" cy="450" r="352" fill="url(#dot)" opacity=".35"/>
    <g fill="none" stroke="#d5cde2" opacity=".22">
      <circle cx="450" cy="450" r="413"/><circle cx="450" cy="450" r="367"/>
      <circle cx="450" cy="450" r="330" stroke-dasharray="1 7"/>
      <circle cx="450" cy="450" r="308"/><circle cx="450" cy="450" r="266"/>
      <circle cx="450" cy="450" r="93" stroke-dasharray="2 5"/>
      <path d="M38 450h824M450 38v824M159 159l582 582m0-582L159 741"/>
    </g>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">${monthArcs}${hours}${languageRing}${threads}</g>
    ${orbit}${constellation}
    <circle cx="450" cy="450" r="39" fill="${BACKGROUND}" stroke="${colorAt(0)}"/>
    <path d="m450 424 6 20 20 6-20 6-6 20-6-20-20-6 20-6Z" fill="${colorAt(0)}"/>
    <circle cx="450" cy="450" r="4" fill="${INK}"/>
    ${register(900, colorAt(0))}
  </svg>`
}
