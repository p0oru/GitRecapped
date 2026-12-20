import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Crown, Share2 } from 'lucide-react'
import { Logo } from './design'
import { validLogin, years } from './client'
import type { Recap } from './types'
import { battleRows, battlePoints } from './share/battle'
import './battle.css'

interface BattleProps {
  initialLogin: string
  year: number
  error?: string
  left?: Recap
  right?: Recap
  onClose: () => void
  onCompare?: (first: string, second: string, year: number) => void
  onEdit?: () => void
  onInfo?: () => void
  onShare?: () => void
}

function Contender({ recap }: { recap: Recap }) {
  const { profile, stats } = recap
  return (
    <div className="duel-profile">
      <div className="duel-orbit">
        <img
          className="duel-dna"
          alt={profile.login + ' Coding DNA'}
          src={'data:image/svg+xml,' + encodeURIComponent(stats.dna)}
        />
        <img className="duel-avatar" alt="" src={profile.avatar} />
      </div>
      <h2>@{profile.login}</h2>
      <p>{stats.trait?.name ?? 'No matching trait'}</p>
      {recap.current.repos[0] && (
        <a href={'https://github.com/' + recap.current.repos[0].name} target="_blank" rel="noreferrer">
          {recap.current.repos[0].name}
        </a>
      )}
    </div>
  )
}
function Results({ left, right, onEdit, onShare, onInfo }: BattleProps & { left: Recap; right: Recap }) {
  const rows = battleRows(left, right)
  const { left: a, right: b, tied } = battlePoints(rows)
  return (
    <main className="duel-results">
      <p className="duel-label">Recap battles / {left.current.year}</p>
      <h1>Head to head</h1>
      <div className="duel-profiles">
        <Contender recap={left} />
        <div className="duel-points">
          <span>VS</span>
          <strong>
            {a} : {b}
          </strong>
          <small>
            {tied} {tied === 1 ? 'tie' : 'ties'}
          </small>
        </div>
        <Contender recap={right} />
      </div>
      <div className="gr-actions">
        <button className="gr-action" onClick={onShare}>
          <Share2 size={18} /> Share battle
        </button>
        <button className="gr-quiet" onClick={onEdit}>
          New battle
        </button>
      </div>
      <p className="duel-rules">
        One point for each higher count. Ties, missing data and incompatible sources score zero. These numbers
        describe public activity and can’t tell you who writes better code.
      </p>
      <ol>
        {rows.map(({ label, a, b, win }, i) => {
          const winner = win === 'left' ? left.profile.login : win === 'right' ? right.profile.login : null
          const max = Math.max(a ?? 0, b ?? 0, 1)
          return (
            <li key={label} style={{ animationDelay: i * 50 + 'ms' }}>
              <div className="duel-row">
                <strong>
                  {win === 'left' && <Crown size={17} aria-hidden />}
                  {a?.toLocaleString() ?? '—'}
                </strong>
                <div>
                  {label}
                  <small>{winner ? '@' + winner + ' leads' : win}</small>
                </div>
                <strong>
                  {b?.toLocaleString() ?? '—'}
                  {win === 'right' && <Crown size={17} aria-hidden />}
                </strong>
              </div>
              <div className="duel-bars" aria-hidden>
                {[a, b].map((v, k) => (
                  <div key={k}>
                    <i style={{ width: (100 * (v ?? 0)) / max + '%', animationDelay: i * 60 + 'ms' }} />
                  </div>
                ))}
              </div>
            </li>
          )
        })}
      </ol>
      <p className="duel-rules">
        Language counts cover sampled repositories. Weekend counts use UTC and the available commit samples (
        {left.current.timestamps.length.toLocaleString()} for @{left.profile.login},{' '}
        {right.current.timestamps.length.toLocaleString()} for @{right.profile.login}). Coverage can differ
        between profiles.
      </p>
      <button className="gr-quiet" onClick={onInfo}>
        See data coverage
      </button>
    </main>
  )
}

export default function Battle(props: BattleProps) {
  const [error, setError] = useState('')
  const { left, right, onClose, initialLogin, year, onCompare } = props
  function compare(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const [a, b] = ['first', 'second'].map((key) =>
      String(fields.get(key) || '')
        .trim()
        .replace(/^@/, ''),
    )
    if (!validLogin(a) || !validLogin(b)) return setError('Enter two valid GitHub usernames.')
    if (a.toLowerCase() === b.toLowerCase()) return setError('Choose two different profiles.')
    onCompare?.(a, b, Number(fields.get('year')))
  }
  return (
    <div className="duel">
      <header>
        <Logo />
        <button className="gr-quiet" onClick={onClose}>
          <ArrowLeft size={17} /> Home
        </button>
      </header>
      {left && right ? (
        <Results {...props} left={left} right={right} />
      ) : (
        <main className="duel-start">
          <p className="duel-label">Recap battles</p>
          <h1>
            Two profiles.
            <br />
            <em>One year.</em>
          </h1>
          <p>Compare public activity, from longest streaks to Coding DNA.</p>
          <form onSubmit={compare} noValidate>
            <div className="duel-names">
              <label>
                First username
                <input
                  name="first"
                  placeholder="octocat"
                  defaultValue={initialLogin}
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
              </label>
              <span>VS</span>
              <label>
                Second username
                <input name="second" placeholder="p0oru" autoCapitalize="none" spellCheck={false} required />
              </label>
            </div>
            <div className="duel-submit">
              <label>
                <span className="sr-only">Year</span>
                <select name="year" defaultValue={year}>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="gr-action">
                Compare profiles <ArrowRight size={18} />
              </button>
            </div>
            {(error || props.error) && <p role="alert">{error || props.error}</p>}
          </form>
        </main>
      )}
    </div>
  )
}
