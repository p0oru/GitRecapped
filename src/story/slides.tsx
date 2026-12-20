import { useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDownToLine, ArrowUpRight, GitBranch, Globe2, RotateCcw, Swords, Share2 } from 'lucide-react'
import { SITE, type Profile, type Recap, type StoryProps } from '../types'
import { MONTHS, WEEKDAYS, day, num, pct, repoHref, signed, storyFrame, svgSource, type StoryFact } from './model'

type Frame = ReturnType<typeof storyFrame>

type Options = Pick<StoryProps, 'recap' | 'onTimezone' | 'onShare' | 'onBattle'> & {
  frame: Frame
  onReplay: () => void
  onInteraction: () => void
}

function Avatar({ profile, className }: { profile: Pick<Profile, 'login' | 'avatar'>; className?: string }) {
  const [failed, setFailed] = useState(false)
  return <span className={`story-avatar ${className || ''}`} aria-hidden="true">
    {profile.avatar && !failed ? <img alt="" src={profile.avatar} onError={() => setFailed(true)} /> : profile.login[0]?.toUpperCase()}
  </span>
}

function Title({ frame, children }: { frame: Frame; children?: ReactNode }) {
  return <header className="story-title">
    <p className="story-kicker">{frame.kicker}</p>
    <h1 id="story-title">{frame.headline}</h1>
    {children}
  </header>
}

function Note({ children }: { children: ReactNode }) {
  return children ? <p className="story-note">{children}</p> : null
}

function Counter({ value }: { value: number | null | undefined }) {
  if (value == null) return <span className="story-unavailable">Unavailable</span>
  return <span data-counter={value}><span className="story-sr">{num(value)}</span><span aria-hidden="true">{num(value)}</span></span>
}

function Facts({ facts, className = '' }: { facts: StoryFact[]; className?: string }) {
  return <dl className={`story-facts ${className}`}>{facts.map((fact) =>
    <div key={fact.label}>
      <dt>{fact.label}</dt>
      <dd>{fact.number != null ? <Counter value={fact.number} /> : fact.value === 'Unavailable' ? <span className="story-fact-unavailable">{fact.value}</span> : fact.value}</dd>
      {fact.detail && <dd className="story-fact-detail">{fact.detail}</dd>}
    </div>
  )}</dl>
}

function Welcome({ recap, frame }: Options) {
  return <div className="story-welcome">
    <div className="story-welcome-copy">
      <Title frame={frame} />
      <p className="story-lede">{frame.note}</p>
      <p className="story-profile-name">{recap.profile.name && <span>{recap.profile.name}</span>} <span>@{recap.profile.login}</span></p>
    </div>
    <div className="story-welcome-art">
      <div className="story-welcome-orbit" aria-hidden="true"><div /><div /><div /><div /></div>
      <span className="story-welcome-year" aria-hidden="true">{recap.current.year}</span>
      <Avatar profile={recap.profile} />
      <GitBranch className="story-welcome-branch" aria-hidden="true" />
    </div>
  </div>
}

const MS_PER_DAY = 86_400_000

function Calendar({ recap }: { recap: Recap }) {
  const { days, year, through } = recap.current
  if (days == null) return null
  const start = Date.UTC(year, 0, 1)
  const end = Date.parse(`${through}T00:00:00Z`)
  const length = Math.max(0, Math.floor((end - start) / MS_PER_DAY) + 1)
  const offset = new Date(start).getUTCDay()
  const cells = new Map(days.map((point) => [point.date, point.count]))
  const max = Math.max(1, ...days.map((point) => point.count))
  const weeks = Math.ceil((length + offset) / 7)
  const gap = 12
  const monthLabels = MONTHS.map((month, index) => ({
    month,
    offset: Math.floor(((Date.UTC(year, index, 1) - start) / MS_PER_DAY + offset) / 7),
  })).filter(({ offset: monthOffset }) => monthOffset < weeks)
  return <figure className="story-calendar">
    <svg viewBox="0 0 660 115" role="img" aria-label={`Contribution calendar for ${year} through ${day(through)}`}>
      {monthLabels.map(({ month, offset: monthOffset }) =>
        <text key={month} x={monthOffset * gap + 3} y="12">{month.slice(0, 3)}</text>
      )}
      {Array.from({ length }, (_, index) => {
        const date = new Date(start + index * MS_PER_DAY).toISOString().slice(0, 10)
        const count = cells.get(date) || 0
        const weekday = (index + offset) % 7
        const week = Math.floor((index + offset) / 7)
        const opacity = count ? 0.37 + Math.sqrt(count / max) * 0.63 : 0.09
        return <rect key={date} x={week * gap + 3} y={21 + weekday * gap} width="9" height="9" rx="2" fillOpacity={opacity} className="story-calendar-cell" style={{ '--cell-base': count ? 0.13 : 0.75, '--cell-order': week / 170 } as CSSProperties}>
          <title>{date} · {num(count)} contributions</title>
        </rect>
      })}
    </svg>
    <figcaption><span>GitHub contribution calendar</span><span>Less <i /><i /><i /><i /> More</span></figcaption>
  </figure>
}

function Year({ recap, frame }: Options) {
  return <div className="story-year">
    <Title frame={frame} />
    <div className="story-big-metric"><strong><Counter value={recap.stats.total} /></strong><span>contributions</span></div>
    <Calendar recap={recap} />
    <Facts facts={frame.facts.slice(1)} />
    <Note>{frame.note}</Note>
  </div>
}

function Month({ recap, frame, onInteraction }: Options) {
  const [selected, setSelected] = useState(recap.stats.busiestMonth)
  const { months, busiestMonth, total } = recap.stats
  const max = Math.max(1, ...months)
  const elapsedMonths = Number(recap.current.through.slice(5, 7))
  const currentCount = selected == null ? null : months[selected]
  const currentShare = total && currentCount != null ? (currentCount / total) * 100 : null
  return <div className="story-month">
    <Title frame={frame} />
    {busiestMonth != null && <div className="story-month-metric story-big-metric">
      <strong><Counter value={currentCount} /></strong><span>contributions in {selected == null ? '' : MONTHS[selected]}<small>{pct(currentShare)} of this year's contributions</small></span>
    </div>}
    {recap.current.days != null && <div className="story-month-chart" role="group" aria-label="Monthly contributions">
      {months.map((count, index) => <button
        type="button"
        key={MONTHS[index]}
        aria-label={`${MONTHS[index].slice(0, 3)}, ${num(count)} contributions`}
        title={MONTHS[index]}
        aria-pressed={selected === index}
        disabled={index >= elapsedMonths}
        style={{ '--bar-height': Math.max(0.02, count / max), '--bar-delay': index / 50 } as CSSProperties}
        onClick={() => { onInteraction(); setSelected(index) }}
      ><span className="story-month-bar" /><span>{MONTHS[index].slice(0, 3)}</span></button>)}
    </div>}
    <Note>{frame.note}</Note>
  </div>
}

function Streak({ recap, frame }: Options) {
  const streak = recap.stats.streak
  const longest = streak?.longest || 0
  const marks = Array.from({ length: Math.min(longest, 60) })
  return <div className="story-streak">
    <div>
      <Title frame={frame} />
      <p className="story-lede">{frame.note}</p>
      <Facts facts={frame.facts.slice(streak?.longest ? 1 : 0)} />
    </div>
    <div className="story-streak-art" aria-hidden="true">
      <span className="story-streak-number">{num(longest)}</span>
      <div className="story-streak-trail">{marks.map((_, index) =>
        <i key={index} style={{ '--step': index, '--step-alpha': 0.28 + index / marks.length * 0.72 } as CSSProperties} />)}
      </div>
    </div>
  </div>
}

function Languages({ recap, frame }: Options) {
  const { languages } = recap.stats
  const top = languages.slice(0, 6)
  const other = languages.slice(6).reduce((sum, language) => sum + language.percent, 0)
  const displayed = other > 0 ? [...top, { name: 'Other languages', color: '#a4a2b1', percent: other }] : top
  let offset = 0
  return <div className="story-languages">
    <div>
      <Title frame={frame} />
      {!!languages.length && <ul className="story-language-key">
        {displayed.map((language) => <li key={language.name}>
          <i style={{ backgroundColor: language.color }} /><span>{language.name}</span><strong>{pct(language.percent)}</strong>
        </li>)}
      </ul>}
      <Note>{frame.note}</Note>
    </div>
    {!!languages.length && <figure className="story-language-wheel" aria-hidden="true">
      <svg viewBox="0 0 240 240">
        <circle cx="120" cy="120" r="83" fill="none" stroke="#ffffff15" strokeWidth="39" />
        {displayed.map((language) => {
          const start = offset
          offset += language.percent
          return <circle key={language.name} cx="120" cy="120" r="83" pathLength="100" fill="none" stroke={language.color}
            strokeWidth="39" strokeDasharray={`${Math.max(0, language.percent - 0.65)} 100`} strokeDashoffset={-start}
            transform="rotate(-90 120 120)" />
        })}
        <circle cx="120" cy="120" r="112" fill="none" stroke="currentColor" strokeWidth=".4" />
        <circle cx="120" cy="120" r="47" fill="none" stroke="currentColor" strokeWidth=".4" />
        <text x="120" y="119" textAnchor="middle">{pct(languages[0].percent)}</text>
        <text className="story-language-core-label" x="120" y="136" textAnchor="middle">top language</text>
      </svg>
    </figure>}
  </div>
}

const ZONES = [...new Set(['UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? [
  'America/Chicago', 'America/Los_Angeles', 'America/New_York', 'America/Phoenix', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney', 'Europe/London',
])])]

function Schedule({ recap, frame, onTimezone, onInteraction }: Options) {
  const { schedule } = recap.stats
  const max = Math.max(1, ...schedule.heat.flat())
  return <div className="story-schedule">
    <div className="story-schedule-head">
      <Title frame={frame} />
      <label className="story-zone">
        <Globe2 size={16} aria-hidden="true" /><span>Time zone</span>
        <select value={recap.timezone} onChange={(event) => { onInteraction(); onTimezone(event.target.value) }}>
          {!ZONES.includes(recap.timezone) && <option value={recap.timezone}>{recap.timezone}</option>}
          {ZONES.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
        </select>
      </label>
    </div>
    {frame.sample > 0 && <figure className="story-heat">
      <svg viewBox="0 0 560 178" role="img" aria-label="Activity heatmap of sampled public commits by weekday and hour">
        {[0, 6, 12, 18, 23].map((h) => <text key={h} x={48 + h * 21} y="13">{String(h).padStart(2, '0')}:00</text>)}
        {schedule.heat.map((row, weekday) => <g key={WEEKDAYS[weekday]}>
          <text x="1" y={34 + weekday * 21}>{WEEKDAYS[weekday].slice(0, 3)}</text>
          {row.map((value, h) => <rect key={h} x={48 + h * 21} y={21 + weekday * 21} width="17" height="17" rx="3" fillOpacity={value ? 0.2 + 0.8 * Math.sqrt(value / max) : 0.09}>
            <title>{WEEKDAYS[weekday]}, {h}:00 · {num(value)} commits</title>
          </rect>)}
        </g>)}
      </svg>
    </figure>}
    <Facts facts={frame.facts} />
    <Note>{frame.note} {frame.sample > 0 && 'Morning is 05:00–11:59. Evening is 17:00–23:59.'}</Note>
  </div>
}

function Projects({ recap, frame }: Options) {
  const projectTotal = frame.repos.reduce((sum, repo) => sum + repo.count, 0)
  const top = frame.repos.slice(0, 5)
  const other = projectTotal - top.reduce((sum, repo) => sum + repo.count, 0)
  return <div className="story-projects">
    <Title frame={frame} />
    <div className="story-big-metric"><strong><Counter value={recap.current.repoCount} /></strong><span>repositories contributed to</span></div>
    {!!top.length && <div className="story-repo-track" role="img" aria-label="Share of recorded activity by sampled repository">
      {top.map((repo, index) => <i key={repo.name} style={{ flexGrow: repo.count, background: `color-mix(in srgb, var(--story-accent) ${100 - 13 * index}%, #151715)` }} />)}
      {other > 0 && <i style={{ flexGrow: other, background: '#59633a' }} />}
    </div>}
    <ol className="story-project-list">
      {top.map((repo) => <li key={repo.name}>
        {recap.current.source==='demo'?<span>{repo.name}</span>:<a href={repoHref(repo.name)} target="_blank" rel="noreferrer">{repo.name}<ArrowUpRight size={14} aria-hidden="true" /></a>}
        <span>{repo.language || 'Language unavailable'}</span><strong><Counter value={repo.count} /></strong>
      </li>)}
      {other > 0 && <li><span>Other sampled repositories</span><span /><strong><Counter value={other} /></strong></li>}
    </ol>
    <Note>{frame.note}</Note>
  </div>
}

function Impact({ frame }: Options) {
  return <div className="story-impact">
    <Title frame={frame} />
    <Facts facts={frame.facts} />
    <Note>{frame.note} Independently maintained open-source work requires separate verification.</Note>
  </div>
}

function Circle({ recap, frame }: Options) {
  const contacts = frame.contacts.slice(0, 5)
  return <div className="story-circle">
    <Title frame={frame} />
    {!!contacts.length && <ul className="story-contact-list">
      {contacts.map((contact, index) => <li key={contact.login} style={{ '--contact-step': index } as CSSProperties}>
        <Avatar profile={contact} />
        {recap.current.source==='demo'?<span>@{contact.login}</span>:<a href={repoHref(contact.login)} target="_blank" rel="noreferrer">@{contact.login}<ArrowUpRight size={13} aria-hidden="true" /></a>}
        <span><Counter value={contact.count} /> {contact.count===1?'interaction':'interactions'}</span>
      </li>)}
    </ul>}
    <Note>{frame.note}</Note>
  </div>
}

function Archetype({ recap, frame }: Options) {
  const { trait, secondary } = recap.stats
  return <div className="story-archetype">
    <div>
      <Title frame={frame} />
      <p className="story-lede">{frame.note}</p>
      {trait && <div className="story-archetype-scoring">
        <h2>What shaped your score</h2><p>{trait.reason}</p>
        {secondary && <><h2>Secondary trait · {secondary.name}</h2><p>{secondary.reason}</p></>}
      </div>}
    </div>
    {trait?.artwork && <img className="story-archetype-art" src={svgSource(trait.artwork)} alt="" />}
  </div>
}

function Dna({ recap, frame, onShare }: Options) {
  return <div className="story-dna">
    <div>
      <Title frame={frame} />
      <p className="story-lede">{frame.note}</p>
      {recap.stats.dna && !recap.privateIncluded && <button className="story-action story-action-primary" type="button" onClick={() => onShare(10, 'dna')}><ArrowDownToLine size={17} aria-hidden="true" />Download Coding DNA</button>}
    </div>
    {recap.stats.dna && <figure className="story-dna-art">
      <img src={svgSource(recap.stats.dna)} alt={`Coding DNA activity fingerprint for @${recap.profile.login}`} />
    </figure>}
  </div>
}

function Comparison({ recap, frame }: Options) {
  const counts = recap.changes.filter((change) => !change.label.endsWith(' share'))
  const languages = recap.changes.filter((change) => change.label.endsWith(' share'))
  return <div className="story-comparison">
    <Title frame={frame} />
    {recap.previous && <div className="story-comparison-content">
      {!!counts.length && <table>
        <thead><tr><th scope="col">Metric</th><th scope="col">{recap.previous.year}</th><th scope="col">{recap.current.year}</th><th scope="col">Change</th></tr></thead>
        <tbody>{counts.map(({ label, previous, value, delta, percent }) => <tr key={label}>
          <th scope="row">{label}</th><td>{previous == null ? '—' : num(previous)}</td><td>{value == null ? '—' : num(value)}</td>
          <td data-direction={delta == null ? 'none' : Math.sign(delta)}>{delta == null ? '—' : signed(delta)}{percent != null && <small>{signed(percent)}%</small>}</td>
        </tr>)}</tbody>
      </table>}
      <div className="story-comparison-side">
        <h2>Developer archetype</h2>
        <p>{recap.prior?.trait?.name || 'Unavailable'} <span aria-hidden="true">→</span><span className="story-sr">to</span> {recap.stats.trait?.name || 'Unavailable'}</p>
        <h2>Sampled language bytes</h2>
        {languages.length ? <ul>{languages.map(({ label, previous, value, delta, percent }) => <li key={label}>
          <span>{label.slice(0, -6)}</span><span>{pct(previous)} → {pct(value)}{delta == null ? '' : ` · ${signed(delta)} pp`}{percent == null ? '' : ` (${signed(percent)}%)`}</span>
        </li>)}</ul> : <p>Comparable language samples are unavailable.</p>}
      </div>
    </div>}
    <Note>{frame.note} {recap.previous && 'A dash marks an unavailable value.'}</Note>
  </div>
}

function Records({ frame }: Options) {
  return <div className="story-records">
    <Title frame={frame} />
    <ol className="story-record-list">
      {frame.facts.map((fact) => <li key={fact.label}>
        <span className="story-record-icon" aria-hidden="true">✦</span>
        <dl><dt>{fact.label}</dt><dd>{fact.value}</dd>{fact.detail && <dd>{fact.detail}</dd>}</dl>
      </li>)}
    </ol>
  </div>
}

function Summary({ recap, frame, onShare, onReplay, onBattle }: Options) {
  return <div className="story-summary">
    <div className="story-summary-card">
      <div>
        <div className="story-summary-head"><Avatar profile={recap.profile} /><Title frame={frame} /></div>
        <Facts facts={frame.facts} />
        <a className="story-summary-brand" href={SITE}>GitRecapped <span>p0oru.github.io/GitRecapped</span></a>
      </div>
      {recap.stats.dna && <img src={svgSource(recap.stats.dna)} alt="Coding DNA activity fingerprint" />}
    </div>
    <div className="story-summary-actions">
      {!recap.privateIncluded && <button type="button" className="story-action story-action-primary" onClick={() => onShare(13, 'summary')}><Share2 size={16} aria-hidden="true" />Share recap</button>}
      {!recap.privateIncluded && <button type="button" className="story-action" onClick={() => onShare(13, 'embed')}><GitBranch size={16} aria-hidden="true" />Embed card</button>}
      {!recap.privateIncluded && <button type="button" className="story-action" onClick={onBattle}><Swords size={16} aria-hidden="true" />Compare developers</button>}
      <button type="button" className="story-action" onClick={onReplay}><RotateCcw size={16} aria-hidden="true" />Replay</button>
    </div>
  </div>
}

const compositions = {
  welcome: Welcome, year: Year, month: Month, streak: Streak, languages: Languages,
  schedule: Schedule, projects: Projects, impact: Impact, circle: Circle, archetype: Archetype,
  dna: Dna, comparison: Comparison, records: Records, summary: Summary,
} as const

export function Slide(options: Options) {
  const Composition = compositions[options.frame.id]
  return <Composition {...options} />
}
