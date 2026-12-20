import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, ChevronDown, CircleHelp, Maximize, Minimize, Pause, Play, SkipForward, X } from 'lucide-react'
import type { StoryProps } from '../types'
import { num, SLIDE_OFFSETS, STORY_SLIDES, storyFrame, timelineAt, TOTAL_STORY_MS } from './model'
import { Slide } from './slides'
import './story.css'

const SUMMARY = STORY_SLIDES.length - 1
const MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const isInteractive = (target: EventTarget | null) =>
  target instanceof Element && target.closest('button, a, input, select, textarea, summary, label, [role="button"], [contenteditable]')

export function Story({ recap, onClose, onBattle, onTimezone, onShare, onInfo }: StoryProps) {
  const [index, setIndex] = useState(0)
  const [reduced, setReduced] = useState(() => window.matchMedia(MOTION_QUERY).matches)
  const [playing, setPlaying] = useState(() => !window.matchMedia(MOTION_QUERY).matches)
  const [expanded, setExpanded] = useState(false)
  const [nativeFullscreen, setNativeFullscreen] = useState(false)
  const [canScrollDown, setCanScrollDown] = useState(false)
  const shell = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLElement>(null)
  const elapsed = useRef(0)
  const gestureFrame = useRef(0)
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const touchNav = useRef<{ id: number; x: number; y: number } | null>(null)
  const title = storyFrame(recap, index)

  function measureOverflow(element: HTMLElement) {
    setCanScrollDown(element.scrollHeight - element.clientHeight - element.scrollTop > 8)
  }

  useLayoutEffect(() => {
    const element = stage.current
    if (!element) return
    const observer = new ResizeObserver(() => measureOverflow(element))
    observer.observe(element)
    if (element.firstElementChild) observer.observe(element.firstElementChild)
    measureOverflow(element)
    return () => observer.disconnect()
  }, [index])

  useEffect(() => {
    const preference = window.matchMedia(MOTION_QUERY)
    function handlePreference(event: MediaQueryListEvent) {
      setReduced(event.matches)
      if (event.matches) setPlaying(false)
    }
    function updateFullscreen() {
      setNativeFullscreen(document.fullscreenElement === shell.current)
    }
    preference.addEventListener('change', handlePreference)
    document.addEventListener('fullscreenchange', updateFullscreen)
    return () => {
      cancelAnimationFrame(gestureFrame.current)
      preference.removeEventListener('change', handlePreference)
      document.removeEventListener('fullscreenchange', updateFullscreen)
    }
  }, [])

  function seek(next: number) {
    const clamped = Math.min(SUMMARY, Math.max(0, next))
    if (clamped === index) return
    elapsed.current = SLIDE_OFFSETS[clamped]
    setIndex(clamped)
    if (clamped === SUMMARY) setPlaying(false)
  }

  function replay() {
    elapsed.current = 0
    setIndex(0)
    setPlaying(!reduced)
  }

  function toggle() {
    if (elapsed.current >= TOTAL_STORY_MS) {
      replay()
      return
    }
    setPlaying((running) => !running)
  }

  function exitFullscreen() {
    if (document.fullscreenElement === shell.current) void document.exitFullscreen().catch(() => {})
    setExpanded(false)
  }

  async function fullscreen() {
    if (nativeFullscreen || expanded) {
      exitFullscreen()
      return
    }
    const element = shell.current
    if (element?.requestFullscreen) {
      try {
        await element.requestFullscreen()
        return
      } catch {
        setExpanded(true)
      }
    } else {
      setExpanded(true)
    }
  }

  function handleShare(slide: number, mode?: 'dna' | 'summary' | 'slide' | 'embed') {
    if (recap.privateIncluded) return
    setPlaying(false)
    exitFullscreen()
    onShare(slide, mode)
  }

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return
      if (document.querySelector('dialog[open], [aria-modal="true"]')) return
      if (event.key === 'Escape' && expanded) {
        setExpanded(false)
        return
      }
      if (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]')) return
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault()
          seek(index - 1)
          break
        case 'ArrowRight':
          event.preventDefault()
          seek(index + 1)
          break
        case 'Home':
          event.preventDefault()
          seek(0)
          break
        case 'End':
          event.preventDefault()
          seek(SUMMARY)
          break
        case ' ':
          if (isInteractive(event.target)) return
          event.preventDefault()
          toggle()
          break
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  useLayoutEffect(() => {
    const element = shell.current
    const article = stage.current
    if (!element || !article) return
    const counters = Array.from(article.querySelectorAll<HTMLElement>('[data-counter]')).map((node) => ({
      value: Number(node.dataset.counter), target: node.querySelector<HTMLSpanElement>('[aria-hidden]'),
    }))
    let request = 0
    let lastTime: number | undefined
    const draw = () => {
      const timeline = timelineAt(elapsed.current)
      const atRest = reduced || (!playing && timeline.localMs === 0)
      const chart = atRest ? 1 : timeline.chart
      element.style.setProperty('--story-progress', String(timeline.progress))
      article.style.setProperty('--story-reveal', String(atRest ? 1 : timeline.reveal))
      article.style.setProperty('--story-chart', String(chart))
      for (const { target, value } of counters) {
        const current = num(Number.isInteger(value) ? Math.round(value * chart) : value * chart)
        if (target && target.textContent !== current) target.textContent = current
      }
    }
    const advance = (now: number) => {
      if (lastTime != null && !document.hidden) elapsed.current += Math.min(100, now - lastTime)
      lastTime = now
      const timeline = timelineAt(elapsed.current)
      if (timeline.index !== index) {
        setIndex(timeline.index)
        return
      }
      draw()
      if (elapsed.current >= TOTAL_STORY_MS) {
        elapsed.current = TOTAL_STORY_MS
        setPlaying(false)
      } else {
        request = requestAnimationFrame(advance)
      }
    }
    draw()
    if (playing) request = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(request)
  }, [index, playing, recap, reduced])

  function pointerDown(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || isInteractive(event.target)) return
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  function pointerUp(event: PointerEvent<HTMLElement>) {
    const start = pointer.current
    pointer.current = null
    if (!start || start.id !== event.pointerId || isInteractive(event.target)) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    const move = (next: number) => {
      if (event.pointerType === 'touch') {
        cancelAnimationFrame(gestureFrame.current)
        gestureFrame.current = requestAnimationFrame(() => seek(next))
      } else {
        seek(next)
      }
    }
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      move(index + (dx < 0 ? 1 : -1))
      return
    }
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8 || window.getSelection()?.toString()) return
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const fraction = (event.clientX - left) / width
    if (fraction <= 0.36) move(index - 1)
    if (fraction >= 0.64) move(index + 1)
  }

  function slideButton(next: number) {
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (event.pointerType === 'touch') touchNav.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        if (event.pointerType !== 'touch') return
        const start = touchNav.current
        touchNav.current = null
        if (start?.id === event.pointerId && Math.hypot(start.x - event.clientX, start.y - event.clientY) < 10) seek(next)
      },
      onClick(event: MouseEvent<HTMLButtonElement>) {
        if (!(event.nativeEvent instanceof window.PointerEvent) || event.nativeEvent.pointerType !== 'touch') seek(next)
      },
    }
  }

  const fullscreenLabel = (nativeFullscreen || expanded) ? 'Exit full screen' : 'Enter full screen'
  const theme = { '--story-accent': title.id === 'archetype' ? recap.stats.trait?.color || title.color : title.color, '--story-bg': title.background } as CSSProperties
  return <div ref={shell} className="story-shell" data-expanded={expanded} style={theme}>
    <header className="story-top">
      <div className="story-top-row">
        <button className="story-control story-close" type="button" aria-label="Close recap" onClick={() => { exitFullscreen(); onClose() }}><X size={21} aria-hidden="true" /></button>
        <div className="story-top-identity"><strong>GitRecapped</strong><span>{recap.current.source === 'demo' ? 'Demo' : recap.privateIncluded ? 'Private' : recap.current.year} <i /> @{recap.profile.login}</span></div>
        <div className="story-top-actions">
          {!recap.privateIncluded && <button className="story-control" type="button" aria-label="Export slide" title="Export slide" onClick={() => handleShare(index, 'slide')}><ArrowDownToLine size={18} aria-hidden="true" /></button>}
          <button className="story-control" type="button" aria-label={fullscreenLabel} title={fullscreenLabel} onClick={() => void fullscreen()}>
            {nativeFullscreen || expanded ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <nav className="story-progress" aria-label="Recap slides">
        {STORY_SLIDES.map((slide, step) => <button
          key={slide.id}
          type="button"
          aria-label={`Slide ${step + 1} of ${STORY_SLIDES.length}: ${slide.title}`}
          aria-current={index === step ? 'step' : undefined}
          title={slide.title}
          data-completion={step < index ? 'complete' : step === index ? 'current' : 'future'}
          onClick={() => seek(step)}
        ><span /></button>)}
      </nav>
    </header>
    <span className="story-sr" aria-live="polite">{`Slide ${index + 1} of ${STORY_SLIDES.length}. ${title.title}`}</span>
    <main
      key={index}
      ref={stage}
      className="story-stage"
      data-slide={title.id}
      data-slide-index={index}
      aria-labelledby="story-title"
      onFocusCapture={() => setPlaying(false)}
      onScroll={(event) => {
        measureOverflow(event.currentTarget)
        if (event.currentTarget.scrollTop) setPlaying(false)
      }}
      onPointerDown={pointerDown}
      onPointerUp={pointerUp}
      onPointerCancel={() => { pointer.current = null }}
    >
      <Slide recap={recap} frame={title} onTimezone={onTimezone} onShare={handleShare}
        onReplay={replay} onInteraction={() => setPlaying(false)} onBattle={() => { exitFullscreen(); onBattle() }} />
    </main>
    <footer className="story-bottom">
      {canScrollDown && <button className="story-scroll-hint" type="button" onClick={() => {
        setPlaying(false)
        const element = stage.current
        if (element) element.scrollBy({ top: element.clientHeight * .7, behavior: reduced ? 'instant' : 'smooth' })
      }}>Scroll for more <ChevronDown size={15} aria-hidden="true" /></button>}
      <button className="story-control story-method" type="button" onClick={() => { setPlaying(false); exitFullscreen(); onInfo() }} aria-label="Methodology" title="Methodology">
        <CircleHelp size={17} aria-hidden="true" /><span>Methodology</span>
      </button>
      <div className="story-nav" aria-label="Playback controls" role="group">
        <button className="story-control" type="button" aria-label="Previous slide" {...slideButton(index - 1)} disabled={index === 0}><ArrowLeft size={19} aria-hidden="true" /></button>
        <button className="story-control story-play" type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
          {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
        </button>
        <button className="story-control" type="button" aria-label="Next slide" {...slideButton(index + 1)} disabled={index === SUMMARY}><ArrowRight size={19} aria-hidden="true" /></button>
      </div>
      <button className="story-control story-skip" type="button" aria-label="Skip to summary" title="Skip to summary" onClick={() => seek(SUMMARY)} disabled={index === SUMMARY}>
        <span>Skip to summary</span><SkipForward size={17} aria-hidden="true" />
      </button>
    </footer>
  </div>
}
