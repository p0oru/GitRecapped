import { describe, expect, it } from 'vitest'
import { analyze } from '../analytics'
import { demo } from '../demo'
import { cardEndpoint, cardMarkdown, renderCard, xmlText } from './card'

const recap = analyze(demo(2025), 'UTC')

describe('README recap cards', () => {
  it('renders distinct dimensions and palettes with the recap metrics', () => {
    const full = renderCard(recap, 'dark', 'full')
    const compact = renderCard(recap, 'light', 'compact')
    expect(full).toContain('viewBox="0 0 720 388"')
    expect(full).toContain('fill="#141417"')
    expect(full).toContain('data:image/svg+xml')
    expect(compact).toContain('viewBox="0 0 460 204"')
    expect(compact).toContain('fill="#f1efe7"')
    for (const card of [full, compact]) {
      expect(card).toContain('@pixel-loop')
      expect(card).toContain('Contributions')
      expect(card).toContain('gitrecapped.puru.live')
    }
  })

  it('escapes dynamic XML text and disallows private recap exports', () => {
    expect(xmlText('<&>\'"\u0000')).toBe('&lt;&amp;&gt;&apos;&quot;')
    const svg = renderCard({ ...recap, profile: { ...recap.profile, login: '<i>&' } }, 'dark', 'full')
    expect(svg).toContain('@&lt;i&gt;&amp;')
    expect(svg).not.toContain('<i>')
    expect(() => renderCard({ ...recap, privateIncluded: true }, 'dark', 'full')).toThrow('Private recaps')
  })

  it('creates a linked card using the public image and recap URLs', () => {
    const image = cardEndpoint('https://api.example.net/', recap, 'light', 'compact')
    const url = 'https://gitrecapped.puru.live/?user=pixel-loop&year=2025'
    expect(image).toBe('https://api.example.net/api/card?user=pixel-loop&year=2025&theme=light&variant=compact')
    expect(cardMarkdown(recap, image, url)).toBe(`[![pixel-loop's 2025 GitRecapped](<${image}>)](<${url}>)`)
  })
})
