import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, GitCompareArrows, Play } from 'lucide-react'
import { REPO } from '../types'
import type { LandingProps } from '../types'
import './landing.css'

const previews = [
  { label: 'Coding DNA', theme: 'dna', title: 'Coding DNA' },
  { label: 'Activity', theme: 'activity', title: '1,482' },
  { label: 'Longest streak', theme: 'streak', title: '38 days' },
] as const

const loginPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i

function Mark() {
  return (
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <path d="M9 23V9m7 10v-2a5 5 0 0 1 5-5h2" stroke="#111013" strokeWidth="2" strokeLinecap="round" />
      <circle cx="9" cy="8.5" r="2.4" fill="#111013" />
      <circle cx="9" cy="23.5" r="2.4" fill="#111013" />
      <circle cx="16" cy="21" r="2.4" fill="#111013" />
      <circle cx="23.5" cy="12" r="2.4" fill="#111013" />
    </svg>
  )
}

export function Logo() {
  return <span className="gr-logo"><Mark /><span>GitRecapped</span></span>
}

function GitHubIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
      <path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.08c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.64-1.25-1.64-1.02-.7.08-.68.08-.68 1.13.08 1.73 1.15 1.73 1.15 1.01 1.72 2.65 1.22 3.29.93.1-.73.4-1.22.72-1.5-2.5-.28-5.12-1.25-5.12-5.56 0-1.23.44-2.23 1.15-3.02-.12-.28-.5-1.42.11-2.96 0 0 .95-.3 3.09 1.15a10.73 10.73 0 0 1 5.62 0c2.15-1.45 3.09-1.15 3.09-1.15.62 1.54.23 2.68.12 2.96.72.79 1.15 1.79 1.15 3.02 0 4.32-2.63 5.27-5.14 5.55.41.35.77 1.03.77 2.08v3.08c0 .3.21.65.77.54A11.25 11.25 0 0 0 12 .75Z" />
    </svg>
  )
}

const wirePaths = Array.from({ length: 34 }, (_, strand) => {
  const phase = strand / 34 * Math.PI * 2
  const points = Array.from({ length: 137 }, (_, step) => {
    const angle = step / 136 * Math.PI * 2
    const shift = phase + 3 * angle
    const radius = 129 + 36 * Math.cos(shift) + 12 * Math.cos(3 * angle - 0.7)
    const x = radius * Math.cos(angle)
    const y = radius * Math.sin(angle) * 0.73 + 36 * Math.sin(shift)
    return `${(220 + x * 0.91 - y * 0.42).toFixed(1)} ${(149 + x * 0.42 + y * 0.91).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
})

function Fingerprint() {
  return (
    <svg className="gr-wire" viewBox="0 -14 440 325" aria-hidden="true" fill="none">
      <g className="gr-wire-guide" stroke="currentColor" strokeWidth=".7" opacity=".45">
        <path d="M44 149h352M220 18v264" strokeDasharray="2 5" />
        <circle cx="220" cy="149" r="129" strokeDasharray="1 5" />
        <path d="M49 76v-9h9m324 0h9v9M49 222v9h9m324 0h9v-9" />
      </g>
      <g className="gr-wire-lines" stroke="currentColor" strokeWidth="1">
        {wirePaths.map((path, index) => (
          <path key={index} d={path} opacity={index % 6 === 0 ? 0.92 : 0.4 + index / 110} />
        ))}
      </g>
      <path d="M313 64v15m-7.5-7.5h15M121 221v10m-5-5h10M352 183v8m-4-4h8" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="220" cy="149" r="10" stroke="currentColor" />
      <circle cx="220" cy="149" r="2.4" fill="currentColor" />
    </svg>
  )
}

const calendar = Array.from({ length: 182 }, (_, index) => {
  const week = Math.floor(index / 7)
  const value = Math.sin(index * 28.459) * 15_338.1
  const spread = Math.sin(week * .414 + 2) * .3 + .48
  return Math.max(0, Math.min(4, Math.floor((value - Math.floor(value) + spread - .6) * 5)))
})

function SampleCalendar() {
  return (
    <div className="gr-sample-grid" aria-hidden="true">
      {calendar.map((level, index) => <span key={index} data-level={level} style={{ animationDelay: `${Math.floor(index / 7) * 16}ms` }} />)}
    </div>
  )
}

function SampleStreak() {
  return (
    <div className="gr-streak-graphic" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <span key={index} style={{ '--index': index, animationDelay: `${index * 24}ms` } as React.CSSProperties} />
      ))}
      <strong>38</strong>
    </div>
  )
}

function RecapPreview({ year, onDemo }: { year: number; onDemo: () => void }) {
  const [active, setActive] = useState(0)
  const poster = previews[active]
  const select = (offset: number) => setActive((index) => (index + offset + previews.length) % previews.length)

  return (
    <section className="gr-preview" aria-label="Animated recap preview">
      <div className="gr-poster-stack">
        <div className={`gr-poster gr-poster--${poster.theme}`} key={poster.theme}>
          <div className="gr-poster-top">
            <span><span className="gr-live-dot" /> Sample recap</span>
            <span>{year} edition</span>
          </div>
          <div className="gr-poster-content">
            {poster.theme === 'dna' && <Fingerprint />}
            {poster.theme === 'activity' && <SampleCalendar />}
            {poster.theme === 'streak' && <SampleStreak />}
            <div className="gr-poster-label">
              <div>
                <strong>{poster.title}</strong>
                <span>{poster.theme === 'dna' ? 'A fingerprint of your year' : poster.theme === 'activity' ? 'Contributions this year' : 'Longest contribution streak'}</span>
              </div>
              <div className="gr-poster-mark"><Mark /></div>
            </div>
          </div>
        </div>
      </div>
      <div className="gr-preview-controls">
        <button className="gr-preview-demo" type="button" onClick={onDemo}><Play size={15} fill="currentColor" /> Watch demo</button>
        <div className="gr-preview-steppers">
          <span className="gr-preview-status" role="status">{active + 1} / {previews.length}<span className="gr-sr-only"> · {poster.label}</span></span>
          <button className="gr-icon-button" type="button" aria-label="Previous preview" onClick={() => select(-1)}><ArrowLeft size={17} /></button>
          <button className="gr-icon-button" type="button" aria-label="Next preview" onClick={() => select(1)}><ArrowRight size={17} /></button>
        </div>
      </div>
    </section>
  )
}

function FeaturePreviews({ onBattle, onDemo }: { onBattle: () => void; onDemo: () => void }) {
  return (
    <section className="gr-features" aria-labelledby="gr-features-title">
      <h2 id="gr-features-title">Compare and share</h2>
      <div className="gr-features-grid">
        <article className="gr-feature gr-feature--battle">
          <div aria-hidden="true" className="gr-feature-art gr-matchup">
            <span><i /><i /><i /><i /><i /></span>
            <GitCompareArrows />
            <span><i /><i /><i /><i /><i /></span>
          </div>
          <div className="gr-feature-copy">
            <h3>Recap battles</h3>
            <p>Compare two GitHub profiles across streaks, languages and contributions.</p>
            <button className="gr-text-button" type="button" onClick={onBattle}>Compare profiles <ArrowUpRight size={17} /></button>
          </div>
        </article>
        <article className="gr-feature gr-feature--share">
          <div aria-hidden="true" className="gr-feature-art gr-share-art">
            <span className="gr-mini-card gr-mini-card--back" />
            <span className="gr-mini-card"><span className="gr-mini-star">✳</span><i /><i /><i /></span>
            <span className="gr-mini-download"><ArrowDown size={19} /></span>
          </div>
          <div className="gr-feature-copy">
            <h3>Share your year</h3>
            <p>Save your story as an image or video, or put a live recap on your GitHub profile.</p>
            <button className="gr-text-button" type="button" onClick={onDemo}>See the demo <ArrowUpRight size={17} /></button>
          </div>
        </article>
      </div>
    </section>
  )
}

export function Landing(props: LandingProps) {
  const { year, years, onYear, onGenerate, onDemo, onBattle, onLogin, onLogout, user, authAvailable, error, initialLogin, onInfo } = props
  const [editedLogin, setEditedLogin] = useState<string | null>(null)
  const [privateOwner, setPrivateOwner] = useState<string | null>(null)
  const [inputError, setInputError] = useState<string | null>(null)
  const includePrivate = user !== null && privateOwner === user
  const input = editedLogin ?? initialLogin
  const inputRef = useRef<HTMLInputElement>(null)
  const loginId = useId()
  const helpId = useId()
  const inputErrorId = useId()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const login = (includePrivate ? user : input).trim().replace(/^@/, '')
    if (!login || login.length > 39 || !loginPattern.test(login)) {
      setInputError(login ? 'Enter a GitHub username with letters, numbers and single hyphens.' : 'Enter a GitHub username.')
      inputRef.current?.focus()
      return
    }
    setInputError(null)
    onGenerate(login, year, includePrivate)
  }

  return (
    <div className="gr-landing">
      <header className="gr-header gr-container">
        <Logo />
        <nav aria-label="Main navigation" className="gr-nav">
          <button type="button" className="gr-nav-link" onClick={onBattle}>Recap battles</button>
          <button type="button" className="gr-nav-link" onClick={() => onInfo('methodology')}>Methodology</button>
        </nav>
        <div className="gr-auth">
          {user ? (
            <button className="gr-auth-button" type="button" onClick={() => { setPrivateOwner(null); onLogout() }}>
              <GitHubIcon /><span>Sign out</span>
            </button>
          ) : !authAvailable ? (
            <a className="gr-auth-button" href={REPO} target="_blank" rel="noreferrer"><GitHubIcon/><span>View on GitHub</span></a>
          ) : (
            <button className="gr-auth-button" type="button" onClick={onLogin}>
              <GitHubIcon /><span>Sign in with GitHub</span>
            </button>
          )}
        </div>
      </header>

      <main className="gr-container">
        <section className="gr-hero" aria-labelledby="gr-hero-title">
          <div className="gr-intro">
            <h1 id="gr-hero-title">Your year<br /><em>in code.</em></h1>
            <p className="gr-description">Replay your GitHub activity in an animated recap, from your longest streak to your Coding DNA.</p>

            <form className="gr-form" onSubmit={submit} noValidate>
              <div className="gr-fields">
                <label className="gr-field gr-field--login" htmlFor={loginId}>
                  <span>GitHub username</span>
                  <span className="gr-field-control">
                    <span className="gr-prefix" aria-hidden="true">@</span>
                    <input
                      ref={inputRef}
                      id={loginId}
                      type="text"
                      value={includePrivate ? user : input}
                      onChange={(event) => { setEditedLogin(event.target.value); setInputError(null) }}
                      placeholder="octocat"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      readOnly={includePrivate}
                      aria-invalid={inputError ? true : undefined}
                      aria-describedby={inputError ? inputErrorId : helpId}
                      required
                    />
                  </span>
                </label>
                <label className="gr-field gr-field--year">
                  <span>Year</span>
                  <span className="gr-field-control">
                    <select value={year} onChange={(event) => onYear(Number(event.target.value))}>
                      {years.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                    <ChevronDown size={14} aria-hidden="true" />
                  </span>
                </label>
              </div>
              {inputError && <p className="gr-form-error" id={inputErrorId} role="alert">{inputError}</p>}
              {user && (
                <label className="gr-private">
                  <input type="checkbox" checked={includePrivate} onChange={(event) => { setPrivateOwner(event.target.checked ? user : null); setInputError(null) }} />
                  Include private activity for @{user}
                </label>
              )}
              <button className="gr-generate" type="submit">Generate recap <ArrowRight size={21} aria-hidden="true" /></button>
              {error && <p className="gr-form-error" role="alert">{error}</p>}
              <p className="gr-form-help" id={helpId}><Check size={14} aria-hidden="true" /> Public recaps are free and require no sign-in.</p>
              
            </form>
          </div>
          <RecapPreview year={year} onDemo={onDemo} />
        </section>

        <FeaturePreviews onBattle={onBattle} onDemo={onDemo} />

        <section className="gr-data" aria-labelledby="gr-data-title">
          <div>
            <h2 id="gr-data-title">Where the numbers come from</h2>
            <p>We use GitHub's contribution calendar and available activity records. A contribution can be a commit, a pull request, an issue or a review. Some detail varies with GitHub's coverage.</p>
            <button className="gr-text-button" type="button" onClick={() => onInfo('methodology')}>Read the methodology <ArrowUpRight size={17} /></button>
          </div>
          <div>
            <h2>Your data and privacy</h2>
            <p>Public recaps use public data. {authAvailable?'If you choose to include private activity, it stays out of shared links, downloads and battles.':'GitHub sign-in for private activity is unavailable on this installation.'}</p>
            <button className="gr-text-button" type="button" onClick={() => onInfo('privacy')}>Read the privacy policy <ArrowUpRight size={17} /></button>
          </div>
        </section>
      </main>

      <footer className="gr-footer gr-container">
        <Logo />
        <p>A year-in-review for GitHub. Open source under the MIT license.</p>
        <a className="gr-text-button" href={REPO}><GitHubIcon /> View the repository <ArrowUpRight size={15} /></a>
      </footer>
    </div>
  )
}
