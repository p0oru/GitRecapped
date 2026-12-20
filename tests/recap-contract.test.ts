import { describe, expect, it } from 'vitest'
import { dataset, login, opponent, year } from '../e2e/fixtures'
import { analyze } from '../src/analytics'
import { cardEndpoint, cardMarkdown, renderCard } from '../src/share/card'
import { storyFrame, STORY_SLIDES, timelineAt } from '../src/story/model'
import { SITE, SLIDE_MS } from '../src/types'

describe('recap data across story and share formats', () => {
  const analysis = analyze(dataset(login, year), 'UTC')

  it('renders a complete story using the analyzed fixture', () => {
    const frames = STORY_SLIDES.map((_, index) => storyFrame(analysis, index))
    expect(frames).toHaveLength(14)
    expect(frames[0].headline).toContain('Fixture')
    expect(frames[1].facts).toContainEqual(expect.objectContaining({ number: analysis.stats.total }))
    expect(frames[13].facts).toContainEqual(expect.objectContaining({ number: analysis.stats.total }))
    expect(frames.every((frame) => /\S/.test(frame.headline) && frame.headline !== 'undefined')).toBe(true)
  })

  it('keeps the export timeline on the same slide boundaries', () => {
    expect(timelineAt(-1).index).toBe(0)
    for (let index = 1; index < STORY_SLIDES.length; index++) {
      expect(timelineAt(index * SLIDE_MS - 1).index).toBe(index - 1)
      expect(timelineAt(index * SLIDE_MS)).toMatchObject({ index, localMs: 0, progress: 0 })
    }
    expect(timelineAt(STORY_SLIDES.length * SLIDE_MS + 2000)).toMatchObject({ index: 13, progress: 1 })
  })

  it('keeps a profile fingerprint stable and varies it with activity', () => {
    expect(analyze(dataset(login, year), 'UTC').stats.dna).toBe(analysis.stats.dna)
    expect(analyze(dataset(opponent, year), 'UTC').stats.dna).not.toBe(analysis.stats.dna)
    expect(analysis.stats.dna).toMatch(/<svg\b/)
    expect(renderCard(analysis, 'dark', 'full')).toContain(encodeURIComponent(analysis.stats.dna))
  })

  it('embeds valid public parameters and refuses a private dataset', () => {
    const target = `${SITE}?user=${login}&year=${year}`
    const image = cardEndpoint('https://example.test/', analysis, 'light', 'compact')
    const url = new URL(image)
    expect(url.pathname).toBe('/api/card')
    expect(Object.fromEntries(url.searchParams)).toEqual({ user: login, year: String(year), theme: 'light', variant: 'compact' })
    expect(cardMarkdown(analysis, image, target)).toBe(`[![${login}'s ${year} GitRecapped](<${image}>)](<${target}>)`)
    expect(renderCard(analysis, 'light', 'compact')).not.toBe(renderCard(analysis, 'dark', 'full'))
    expect(() => renderCard(analyze(dataset(login, year, true), 'UTC'), 'dark', 'full')).toThrow(/private/i)
  })
})
