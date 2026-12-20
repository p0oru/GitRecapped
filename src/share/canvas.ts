import { MONTHS, STORY_SLIDES, storyFrame } from '../story/model'
import { SITE, type Recap } from '../types'
import { battlePoints, battleRows } from './battle'
import { formatCount, logoBranches, logoNodes, svgImage } from './card'

export const IMAGE_SIZES = [
  { label: 'Square (1080 × 1080)', width: 1080, height: 1080 },
  { label: 'Vertical (1080 × 1920)', width: 1080, height: 1920 },
  { label: 'Landscape (1920 × 1080)', width: 1920, height: 1080 },
  { label: 'Social preview (1200 × 630)', width: 1200, height: 630 },
] as const

export const VIDEO_SIZES = [
  { label: 'Landscape (1280 × 720)', width: 1280, height: 720 },
  { label: 'Vertical (720 × 1280)', width: 720, height: 1280 },
  IMAGE_SIZES[2], IMAGE_SIZES[1], IMAGE_SIZES[0],
] as const

export type ImageKind = 'summary' | 'dna' | 'slide' | 'battle'
export interface ImageSize { width: number; height: number }
export interface FramePhase { progress: number; reveal: number; chart: number }
type Context = CanvasRenderingContext2D
interface Assets {
  avatar?: HTMLImageElement
  dna?: HTMLImageElement
  trait?: HTMLImageElement
  contacts: Record<string, HTMLImageElement | undefined>
}
interface Box { x: number; y: number; width: number; height: number }

const decimal = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })
const INK = '#f6f5ee'
const MUTED = '#c4c1cc'
const LIME = '#c1fc43'
const PURPLE = '#b29aff'
const URL_LABEL = SITE.replace(/^https:\/\//, '').replace(/\/$/, '')
const DISPLAY = '"Bricolage Grotesque Variable", system-ui, sans-serif'
const BODY = '"Space Grotesk Variable", system-ui, sans-serif'
const MONO = '"JetBrains Mono Variable", monospace'
const STILL: FramePhase = { progress: 1, reveal: 1, chart: 1 }
const assetCache = new WeakMap<Recap, Promise<Assets>>()
const calendarCache = new WeakMap<Recap, number[]>()

const userLabel = (recap: Recap) => `${recap.current.source === 'demo' ? 'DEMO · ' : ''}@${recap.profile.login}`

function loadImage(src: string) {
  return new Promise<HTMLImageElement | undefined>(resolve => {
    if (!src) return resolve(undefined)
    const image = new Image()
    const timeout = window.setTimeout(() => finish(undefined), 5000)
    function finish(result: HTMLImageElement | undefined) {
      window.clearTimeout(timeout)
      image.onload = null
      image.onerror = null
      resolve(result)
    }
    if (!src.startsWith('data:')) image.crossOrigin = 'anonymous'
    image.onload = () => finish(image)
    image.onerror = () => finish(undefined)
    image.src = src
  })
}

export async function waitForExportFonts() {
  await Promise.allSettled([document.fonts.load(`800 80px ${DISPLAY}`), document.fonts.load(`600 25px ${BODY}`), document.fonts.load(`500 17px ${MONO}`)])
}

export function loadRecapAssets(recap: Recap) {
  const cached = assetCache.get(recap)
  if (cached) return cached
  const art = (svg: string | undefined) => loadImage(svg ? svgImage(svg) : '')
  const pending = Promise.all([
    loadImage(recap.profile.avatar), art(recap.stats.dna), art(recap.stats.trait?.artwork),
    Promise.all(recap.current.contacts.slice(0, 6).map(async contact => [contact.login, await loadImage(contact.avatar)] as const)),
  ]).then(([avatar, dna, trait, contacts]) => ({ avatar, dna, trait, contacts: Object.fromEntries(contacts) }))
  assetCache.set(recap, pending)
  return pending
}

export function newCanvas(size: ImageSize) {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('The browser could not prepare the export canvas.')
  return { canvas, ctx }
}

function rect(ctx: Context, x: number, y: number, width: number, height: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, width, height)
}

function label(ctx: Context, value: string, x: number, y: number, size: number, color = MUTED, maxWidth?: number) {
  write(ctx, value, x, y, size, color, 500, MONO, maxWidth)
}

function write(ctx: Context, value: string, x: number, y: number, size: number, color = INK, weight = 600, font = BODY, maxWidth?: number) {
  ctx.font = `${weight} ${size}px ${font}`
  if (maxWidth) {
    const textWidth = ctx.measureText(value).width
    if (textWidth > maxWidth) ctx.font = `${weight} ${Math.max(size * 0.63, size * maxWidth / textWidth)}px ${font}`
  }
  ctx.fillStyle = color
  ctx.fillText(value, x, y, maxWidth)
}

function wrap(ctx: Context, value: string, x: number, y: number, size: number, width: number, maxLines: number, color = INK, font = DISPLAY, weight = 800) {
  ctx.font = `${weight} ${size}px ${font}`
  const lines: string[] = []
  let line = ''
  for (const word of value.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word
    if (line && ctx.measureText(candidate).width > width) {
      lines.push(line)
      line = word
    } else line = candidate
  }
  if (line) lines.push(line)
  const visible = lines.slice(0, maxLines)
  if (visible.length < lines.length) visible[visible.length - 1] += '…'
  visible.forEach((part, index) => write(ctx, part, x, y + index * size * 1.02, size, color, weight, font, width))
  return Math.max(visible.length, 1) * size * 1.02
}

function imageInBox(ctx: Context, image: HTMLImageElement | undefined, box: Box, radius = 0) {
  if (!image) return
  const ratio = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight)
  const width = image.naturalWidth * ratio
  const height = image.naturalHeight * ratio
  const x = box.x + (box.width - width) / 2
  const y = box.y + (box.height - height) / 2
  ctx.save()
  if (radius) {
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, radius)
    ctx.clip()
  }
  ctx.drawImage(image, x, y, width, height)
  ctx.restore()
}

function artwork(ctx: Context, image: HTMLImageElement, box: Box, kind: 'archetype' | 'dna', accent: string, chart: number) {
  const side = Math.min(box.width, box.height)
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  ctx.save()
  ctx.translate(x, y)
  if (kind === 'archetype') ctx.rotate((5 - chart * 8) * Math.PI / 180)
  else ctx.scale((0.9 + chart * 0.1) * Math.cos(0.244 * (1 - chart)), 0.9 + chart * 0.1)
  imageInBox(ctx, image, { x: -side / 2, y: -side / 2, width: side, height: side })
  if (kind === 'dna' && chart < 1) {
    ctx.globalAlpha *= 0.5 * (1 - chart)
    rect(ctx, -0.45 * side, (chart - 0.5) * side, side * 0.9, Math.max(1, side * 0.003), accent)
  }
  ctx.restore()
}

function mark(ctx: Context, name: string, avatar: HTMLImageElement | undefined, x: number, y: number, size: number, color: string) {
  if (avatar) return imageInBox(ctx, avatar, { x, y, width: size, height: size }, size * 0.5)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.textAlign = 'center'
  write(ctx, name.charAt(0).toUpperCase(), x + size / 2, y + size * 0.67, size * 0.53, '#101015', 800, DISPLAY)
  ctx.restore()
}

function rule(ctx: Context, x: number, y: number, width: number, height: number, color: string) {
  ctx.save()
  ctx.globalAlpha *= 0.35
  rect(ctx, x, y, width, height, color)
  ctx.restore()
}

function background(ctx: Context, color: string, accent: string, progress = 0) {
  const { width, height } = ctx.canvas
  rect(ctx, 0, 0, width, height, color)
  const unit = Math.min(width, height)
  ctx.save()
  ctx.globalAlpha = 0.09
  ctx.strokeStyle = accent
  ctx.lineWidth = unit * 0.001
  for (let ring = 0; ring < 9; ring += 1) {
    ctx.beginPath()
    ctx.ellipse(width * (0.94 + progress * 0.025), height * 0.15, unit * (0.18 + ring * 0.038), unit * (0.15 + ring * 0.038), -0.33, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

function branding(ctx: Context, accent: string, x: number, year: number, footer: string) {
  const { width, height } = ctx.canvas
  const unit = Math.min(width, height)
  const top = height * 0.065
  const size = unit * 0.032
  ctx.save()
  ctx.translate(x, top - size * 0.83)
  ctx.scale(size / 32, size / 32)
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.roundRect(0, 0, 32, 32, 8)
  ctx.fill()
  ctx.strokeStyle = '#111013'
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.stroke(new Path2D(logoBranches))
  ctx.fillStyle = '#111013'
  for (const [nodeX, nodeY] of logoNodes) {
    ctx.beginPath()
    ctx.arc(nodeX, nodeY, 2.4, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  write(ctx, 'GitRecapped', x + unit * 0.046, top, unit * 0.029, INK, 800, DISPLAY)
  ctx.save()
  ctx.textAlign = 'right'
  label(ctx, String(year), width - x, top, unit * 0.022, accent)
  label(ctx, URL_LABEL, width - x, height * 0.962, unit * 0.015)
  ctx.restore()
  rule(ctx, x, height * 0.089, width - x * 2, unit * 0.0015, INK)
  rule(ctx, x, height * 0.928, width - x * 2, unit * 0.0015, INK)
  label(ctx, footer, x, height * 0.962, unit * 0.017, MUTED, width * 0.5)
}

function bars(ctx: Context, box: Box, rows: { label: string; value: number; display?: string; color?: string }[], color: string, phase: number) {
  const { x, y, width, height } = box
  if (!rows.length) return
  const rowHeight = height / rows.length
  const font = Math.min(rowHeight * 0.37, width * 0.043)
  const max = Math.max(1, ...rows.map(row => row.value))
  rows.forEach((row, index) => {
    const top = y + index * rowHeight
    const amount = Math.min(1, Math.max(0, phase * 1.5 - index * 0.06))
    write(ctx, row.label, x, top + rowHeight * 0.29, font, INK, 700, BODY, width * 0.7)
    ctx.textAlign = 'right'
    label(ctx, row.display ?? formatCount(row.value), x + width, top + rowHeight * 0.29, font * 0.85)
    ctx.textAlign = 'left'
    rect(ctx, x, top + rowHeight * 0.52, width, rowHeight * 0.13, '#34343b')
    rect(ctx, x, top + rowHeight * 0.52, width * row.value / max * amount, rowHeight * 0.13, row.color || color)
  })
}

function cells(ctx: Context, box: Box, values: number[], columns: number, rows: number, color: string, phase: number, columnMajor = false) {
  if (!values.length) return
  const step = Math.min(box.width / columns, box.height / rows)
  const max = Math.max(1, ...values)
  const x = box.x + (box.width - columns * step) / 2
  const y = box.y + (box.height - rows * step) / 2
  values.forEach((value, index) => {
    if (value < 0) return
    const col = columnMajor ? Math.floor(index / rows) : index % columns
    const row = columnMajor ? index % rows : Math.floor(index / columns)
    const reveal = Math.max(0, Math.min(1, phase * 1.6 - col / columns * 0.6))
    rect(ctx, x + col * step, y + row * step, step * 0.77, step * 0.77, '#34343b')
    if (value > 0) {
      ctx.save()
      ctx.globalAlpha *= (0.27 + Math.sqrt(value / max) * 0.73) * reveal
      rect(ctx, x + col * step, y + row * step, step * 0.77, step * 0.77, color)
      ctx.restore()
    }
  })
}

function calendarValues(recap: Recap) {
  const cached = calendarCache.get(recap)
  if (cached) return cached
  const { year, days, through } = recap.current
  const date = Date.UTC(year, 0, 1)
  const periodDays = Math.max(0, Math.floor((Date.parse(`${through}T00:00:00Z`) - date) / 86_400_000) + 1)
  const offset = new Date(date).getUTCDay()
  const values = Array<number>(periodDays + offset).fill(0)
  values.fill(-1, 0, offset)
  days?.forEach(day => {
    const index = Math.floor((Date.parse(`${day.date}T00:00:00Z`) - date) / 86_400_000) + offset
    if (index >= offset && index < values.length) values[index] = day.count
  })
  calendarCache.set(recap, values)
  return values
}

function streakTrail(ctx: Context, recap: Recap, box: Box, color: string, chart: number) {
  const length = recap.stats.streak?.longest ?? 0
  const step = Math.min(box.width / 12, box.height / 9)
  const count = Math.min(length, 60)
  const x = box.x + (box.width - step * 12) * 0.5
  const y = box.y + box.height * 0.51
  write(ctx, formatCount(Math.round(length * chart)), x, y - step * 0.21, step * 5.5, color, 800, DISPLAY)
  for (let i = 0; i < count; i += 1) {
    ctx.save()
    ctx.globalAlpha *= (0.28 + i / count * 0.72) * Math.min(1, Math.max(0, chart * 1.5 - i / count * 0.5))
    rect(ctx, x + i % 12 * step, y + Math.floor(i / 12) * step, step * 0.7, step * 0.7, color)
    ctx.restore()
  }
}

function languageWheel(ctx: Context, recap: Recap, box: Box, chart: number) {
  const languages = recap.stats.languages.slice(0, 6)
  const other = recap.stats.languages.slice(6).reduce((sum, language) => sum + language.percent, 0)
  const size = Math.min(box.width, box.height)
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const radius = size * 0.33
  ctx.lineWidth = size * 0.155
  ctx.strokeStyle = '#34343b'
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.stroke()
  let offset = 0
  for (const language of [...languages, { percent: other, color: '#a4a2b1' }]) {
    const start = (offset * 0.02 - 0.5) * Math.PI
    const share = Math.max(0, Math.min(language.percent - 0.65, 100 * chart - offset))
    offset += language.percent
    if (!share) continue
    ctx.strokeStyle = language.color
    ctx.beginPath()
    ctx.arc(x, y, radius, start, start + share * 0.02 * Math.PI)
    ctx.stroke()
  }
  ctx.save()
  ctx.textAlign = 'center'
  write(ctx, `${decimal.format(languages[0].percent)}%`, x, y, size * 0.11, INK, 800, DISPLAY)
  label(ctx, 'TOP LANGUAGE', x, y + size * 0.075, size * 0.036)
  ctx.restore()
}

function repoDistribution(ctx: Context, frame: ReturnType<typeof storyFrame>, box: Box, color: string, chart: number) {
  const top = frame.repos.slice(0, 5)
  const total = frame.repos.reduce((sum, repo) => sum + repo.count, 0)
  const other = total - top.reduce((sum, repo) => sum + repo.count, 0)
  let x = box.x
  for (const [index, count] of [...top.map(repo => repo.count), other].entries()) {
    const width = count / Math.max(1, total) * box.width * chart
    ctx.save()
    ctx.globalAlpha *= 1 - index * 0.13
    rect(ctx, x, box.y, Math.max(0, width - box.width * 0.006), box.height * 0.09, color)
    ctx.restore()
    x += width
  }
  const row = box.height * 0.83 / (top.length + Number(other > 0))
  const font = Math.min(row * 0.5, box.width * 0.048)
  for (const [index, repo] of (other ? [...top, { name: 'Other sampled repositories', count: other }] : top).entries()) {
    const y = box.y + box.height * 0.15 + index * row
    write(ctx, repo.name, box.x, y + row * 0.58, font, INK, 700, BODY, box.width * 0.78)
    ctx.save()
    ctx.textAlign = 'right'
    label(ctx, formatCount(Math.round(repo.count * chart)), box.x + box.width, y + row * 0.58, font * 0.83, color)
    ctx.restore()
    rule(ctx, box.x, y + row * 0.78, box.width, 1, INK)
  }
}

function monthBars(ctx: Context, recap: Recap, box: Box, color: string, phase: number) {
  const width = box.width / 12
  const max = Math.max(1, ...recap.stats.months)
  recap.stats.months.forEach((count, index) => {
    const bar = box.height * 0.82 * count / max * Math.max(0, Math.min(1, phase * 1.5 - index * 0.038))
    const x = box.x + index * width
    rect(ctx, x, box.y + box.height * 0.83 - bar, width * 0.68, bar, recap.stats.busiestMonth === index ? color : '#777681')
    label(ctx, MONTHS[index].slice(0, 3), x, box.y + box.height * 0.96, width * 0.29, MUTED, width * 0.9)
  })
}

function contactRows(ctx: Context, frame: ReturnType<typeof storyFrame>, assets: Assets, box: Box, color: string, chart: number) {
  const contacts = frame.contacts.slice(0, 5)
  const step = box.height / Math.max(contacts.length, 1)
  contacts.forEach((contact, index) => {
    const size = Math.min(step * 0.67, box.width * 0.135)
    const y = box.y + step * index + step * 0.12 + (1 - chart) * step * 0.3
    mark(ctx, contact.login, assets.contacts[contact.login], box.x, y, size, color)
    write(ctx, `@${contact.login}`, box.x + size * 1.2, y + size * 0.65, size * 0.44, INK, 700, BODY, box.width - size * 2.7)
    ctx.save()
    ctx.textAlign = 'right'
    label(ctx, formatCount(contact.count), box.x + box.width, y + size * 0.65, size * 0.38, color)
    ctx.restore()
  })
}

function storyVisual(ctx: Context, box: Box, recap: Recap, assets: Assets, frame: ReturnType<typeof storyFrame>, chart: number) {
  const { stats, current } = recap
  const { id, color } = frame
  if (id === 'welcome') {
    const size = Math.min(box.width, box.height) * 0.86
    const x = box.x + (box.width - size) / 2
    const y = box.y + (box.height - size) / 2
    ctx.lineWidth = size * 0.014
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.arc(x + size / 2, y + size / 2, size * 0.54, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chart)
    ctx.stroke()
    mark(ctx, recap.profile.login, assets.avatar, x, y, size, color)
  } else if (id === 'year' && current.days != null) {
    const values = calendarValues(recap)
    cells(ctx, box, values, Math.ceil(values.length / 7), 7, color, chart, true)
  } else if (id === 'month' && current.days != null) monthBars(ctx, recap, box, color, chart)
  else if (id === 'streak' && stats.streak) streakTrail(ctx, recap, box, color, chart)
  else if (id === 'languages' && stats.languages.length) languageWheel(ctx, recap, box, chart)
  else if (id === 'schedule' && frame.sample) cells(ctx, box, stats.schedule.heat.flat(), 24, 7, color, chart)
  else if (id === 'projects' && frame.repos.length) repoDistribution(ctx, frame, box, color, chart)
  else if (id === 'circle' && frame.contacts.length) contactRows(ctx, frame, assets, box, color, chart)
  else if (id === 'archetype' && assets.trait) artwork(ctx, assets.trait, box, id, color, chart)
  else if (id === 'dna' && assets.dna) artwork(ctx, assets.dna, box, id, color, chart)
  else if (id === 'summary' && assets.dna) imageInBox(ctx, assets.dna, box)
  else if (id === 'comparison' && recap.prior) {
    const now = current.year
    bars(ctx, box, [
      { label: `${now - 1} contributions`, value: recap.prior.total ?? 0, display: formatCount(recap.prior.total), color: PURPLE },
      { label: `${now} contributions`, value: stats.total ?? 0, display: formatCount(stats.total), color },
    ], color, chart)
  } else {
    ctx.save()
    ctx.globalAlpha *= 0.26
    ctx.strokeStyle = color
    ctx.lineWidth = Math.min(box.width, box.height) * 0.015
    const size = Math.min(box.width, box.height) * 0.5
    for (let i = 0; i < 5; i += 1) {
      ctx.beginPath()
      ctx.roundRect(box.x + box.width / 2 - size * 0.5, box.y + box.height / 2 - size * 0.5, size, size, size * i * 0.12)
      ctx.stroke()
    }
    ctx.restore()
  }
}

const frameCache = new WeakMap<Recap, ReturnType<typeof storyFrame>[]>()

function frameFor(recap: Recap, index: number) {
  let frames = frameCache.get(recap)
  if (!frames) {
    frames = STORY_SLIDES.map((_, slide) => storyFrame(recap, slide))
    frameCache.set(recap, frames)
  }
  return frames[index] ?? frames[0]
}

function storyFacts(ctx: Context, facts: ReturnType<typeof storyFrame>['facts'], box: Box, color: string, phase: FramePhase) {
  if (!facts.length) return
  const columns = facts.length > 6 ? 4 : 3
  const rows = Math.ceil(facts.length / columns)
  const width = box.width / columns
  const height = box.height / rows
  const unit = Math.min(ctx.canvas.width, ctx.canvas.height)
  const labelSize = Math.min(unit * 0.016, height * 0.2)
  const textSize = Math.min(unit * 0.039, height * 0.38)
  facts.forEach((fact, index) => {
    const x = box.x + width * (index % columns)
    const y = box.y + height * Math.floor(index / columns)
    const value = fact.number == null || phase.chart === 1 ? fact.value :
      Number.isInteger(fact.number) ? formatCount(Math.round(fact.number * phase.chart)) : decimal.format(fact.number * phase.chart)
    rule(ctx, x, y, width * 0.89, unit * 0.0012, INK)
    label(ctx, fact.label.toUpperCase(), x, y + labelSize * 1.55, labelSize, MUTED, width * 0.89)
    write(ctx, value, x, y + labelSize * 2.0 + textSize * 0.74, textSize, color, 800, DISPLAY, width * 0.89)
    if (fact.detail) write(ctx, fact.detail, x, y + labelSize * 3.4 + textSize * 0.74, labelSize, INK, 600, BODY, width * 0.89)
  })
}

export function drawStory(ctx: Context, recap: Recap, assets: Assets, index: number, phase = STILL) {
  const { width, height } = ctx.canvas
  const frame = frameFor(recap, index)
  const color = frame.id === 'archetype' ? recap.stats.trait?.color || frame.color : frame.color
  const unit = Math.min(width, height)
  const margin = width * 0.065
  const wide = width / height > 1.22
  const textWidth = wide ? width * 0.47 : width - margin * 2
  const factsLead = frame.id === 'impact' || frame.id === 'records'
  const factTop = factsLead ? (wide ? 0.535 : 0.4) : (wide ? 0.68 : 0.705)
  const visualBox = wide
    ? { x: width * 0.59, y: height * 0.19, width: width * 0.345, height: height * 0.43 }
    : { x: margin, y: height * 0.32, width: width - margin * 2, height: height * 0.325 }
  const pageNumber = String(index + 1).padStart(2, '0')
  background(ctx, frame.background, color, phase.progress)
  branding(ctx, color, margin, recap.current.year, `${userLabel(recap)} · ${pageNumber}/${STORY_SLIDES.length}`)
  const segment = (width - margin * 2) / STORY_SLIDES.length
  STORY_SLIDES.forEach((_, position) => {
    const segmentX = margin + position * segment
    rect(ctx, segmentX, height * 0.107, segment * 0.90, unit * 0.003, '#494850')
    const progress = position < index ? 1 : position === index ? phase.progress : 0
    rect(ctx, segmentX, height * 0.107, segment * 0.90 * progress, unit * 0.003, color)
  })
  ctx.save()
  ctx.globalAlpha = phase.reveal
  ctx.translate(0, (1 - phase.reveal) * unit * 0.03)
  const isSummary = index === STORY_SLIDES.length - 1
  const avatarSize = unit * 0.043
  if (isSummary) mark(ctx, recap.profile.login, assets.avatar, margin, height * 0.132, avatarSize, color)
  const kickerX = isSummary ? margin + avatarSize * 1.3 : margin
  label(ctx, frame.kicker.toUpperCase(), kickerX, height * 0.168, unit * 0.022, color, textWidth - (kickerX - margin))
  const headlineSize = unit * (wide ? 0.11 : 0.076)
  const contentTop = height * (wide ? 0.289 : 0.235)
  const accentedTitle = ['impact', 'archetype', 'dna'].includes(frame.id)
  const headingHeight = wrap(ctx, frame.headline, margin, contentTop, headlineSize, factsLead ? width - margin * 2 : textWidth, !factsLead && wide ? 3 : 2, accentedTitle ? color : INK)
  if (frame.note) {
    const size = unit * 0.023
    const y = factsLead ? height * 0.889 : wide ? Math.min(height * 0.6, contentTop + headingHeight + size) : height * 0.669
    wrap(ctx, frame.note, margin, y, size, textWidth, 2, MUTED, BODY, 600)
  }
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = phase.reveal
  ctx.translate((1 - phase.chart) * unit * 0.04, 0)
  if (!factsLead) storyVisual(ctx, visualBox, recap, assets, frame, phase.chart)
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = phase.reveal
  const facts = frame.id === 'languages' ? frame.facts.slice(0, 6) : frame.facts
  const factBottom = factsLead && frame.note ? 0.867 : 0.92
  storyFacts(ctx, facts, { x: margin, y: height * factTop, width: width - margin * 2, height: height * (factBottom - factTop) }, color, phase)
  ctx.restore()
}

function drawDna(ctx: Context, recap: Recap, assets: Assets) {
  const { width, height } = ctx.canvas
  const unit = Math.min(width, height)
  const x = width * 0.065
  const wide = width / height > 1.22
  const accent = '#9cd8ff'
  background(ctx, '#101822', accent)
  branding(ctx, accent, x, recap.current.year, userLabel(recap))
  label(ctx, 'ACTIVITY FINGERPRINT', x, height * 0.16, unit * 0.022, accent)
  wrap(ctx, 'Coding DNA', x, height * (wide ? 0.298 : 0.237), unit * 0.092, wide ? width * 0.39 : width * 0.86, 2)
  const art = wide
    ? { x: width * 0.45, y: height * 0.115, width: width * 0.485, height: height * 0.8 }
    : { x, y: height * 0.25, width: width - x * 2, height: height * 0.59 }
  imageInBox(ctx, assets.dna, art)
  if (wide) {
    const size = unit * 0.14
    mark(ctx, recap.profile.login, assets.avatar, x, height * 0.51, size, accent)
    write(ctx, `@${recap.profile.login}`, x, height * 0.75, unit * 0.048, INK, 800, DISPLAY, width * 0.37)
  }
  write(ctx, recap.stats.trait?.name ?? 'Year on GitHub', x, height * 0.875, unit * 0.03, accent, 700, BODY, width * 0.37)
}

function drawBattle(ctx: Context, recap: Recap, opponent: Recap, assets: Assets, second: Assets) {
  const { width, height } = ctx.canvas
  const unit = Math.min(width, height)
  const x = width * 0.065
  const innerWidth = width - x * 2
  const center = width / 2
  const rows = battleRows(recap, opponent)
  const points = battlePoints(rows)
  background(ctx, '#17141f', PURPLE)
  branding(ctx, LIME, x, recap.current.year, recap.current.source === 'demo' ? 'DEMO BATTLE' : 'RECAP BATTLE')
  const wide = width / height > 1.22
  const lead = height * 0.163
  const cardWidth = innerWidth * 0.43
  const imageSize = Math.min(unit * (wide ? 0.132 : 0.155), cardWidth * 0.35)
  for (const [index, contender] of [{ recap, assets, color: LIME }, { recap: opponent, assets: second, color: PURPLE }].entries()) {
    const left = index === 0 ? x : width - x - cardWidth
    mark(ctx, contender.recap.profile.login, contender.assets.avatar, left, lead, imageSize * 0.6, contender.color)
    imageInBox(ctx, contender.assets.dna, { x: left + cardWidth - imageSize, y: lead, width: imageSize, height: imageSize })
    const available = Math.max(25, cardWidth - imageSize - unit * 0.02)
    write(ctx, `@${contender.recap.profile.login}`, left, lead + imageSize * 0.96, unit * 0.036, contender.color, 800, DISPLAY, available)
    write(ctx, contender.recap.stats.trait?.name ?? 'Archetype unavailable', left, lead + imageSize * 1.18, unit * 0.021, INK, 600, BODY, available)
  }
  ctx.save()
  ctx.textAlign = 'center'
  write(ctx, `${points.left} : ${points.right}`, center, height * 0.15, unit * 0.037, INK, 800, DISPLAY)
  label(ctx, `${points.tied} ${points.tied === 1 ? 'TIE' : 'TIES'}`, center, height * 0.178, unit * 0.015)
  ctx.restore()
  const top = height * 0.374
  const rowHeight = height * 0.51 / rows.length
  const number = Math.min(unit * 0.031, rowHeight * 0.69)
  rows.forEach(({ label: name, a, b, win }, index) => {
    const y = top + rowHeight * index
    rule(ctx, x, y, innerWidth, unit * 0.0011, INK)
    ctx.save()
    ctx.textAlign = 'center'
    label(ctx, name.toUpperCase(), center, y + rowHeight * 0.65, number * 0.59, MUTED)
    ctx.restore()
    write(ctx, formatCount(a), x, y + rowHeight * 0.69, number, win === 'left' ? LIME : INK, 800, DISPLAY)
    ctx.save()
    ctx.textAlign = 'right'
    write(ctx, formatCount(b), width - x, y + rowHeight * 0.69, number, win === 'right' ? PURPLE : INK, 800, DISPLAY)
    ctx.restore()
  })
  label(ctx, '1 POINT PER HIGHER COUNT · TIES AND MISSING DATA SCORE 0', x, height * 0.909, unit * 0.015, MUTED, innerWidth)
}

export function toPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The browser could not create the PNG.')), 'image/png')
  })
}

export async function exportImage(recap: Recap, size: ImageSize, kind: ImageKind, slide: number, opponent?: Recap) {
  if (recap.privateIncluded || opponent?.privateIncluded) throw new Error('Private recaps cannot be exported.')
  const [assets, other] = await Promise.all([loadRecapAssets(recap), opponent ? loadRecapAssets(opponent) : undefined, waitForExportFonts()])
  const { canvas, ctx } = newCanvas(size)
  if (kind === 'battle' && opponent && other) drawBattle(ctx, recap, opponent, assets, other)
  else if (kind === 'dna') drawDna(ctx, recap, assets)
  else drawStory(ctx, recap, assets, kind === 'summary' ? STORY_SLIDES.length - 1 : slide)
  return toPng(canvas)
}

export async function svgToPng(svg: string) {
  const image = await loadImage(svgImage(svg))
  if (!image) throw new Error('The browser could not draw the README card.')
  const { canvas, ctx } = newCanvas({ width: image.naturalWidth * 2, height: image.naturalHeight * 2 })
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return toPng(canvas)
}

export function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

