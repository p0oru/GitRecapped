import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Landing } from './design'
import { analyze } from './analytics'
import { getSession, signIn, signOut } from './auth'
import { apiBase, currentYear, loadUser, years } from './client'
import { SITE, type Dataset, type ShareProps } from './types'
import { demo } from './demo'

const Story = lazy(() => import('./story').then((m) => ({ default: m.Story })))
const Share = lazy(() => import('./share').then((m) => ({ default: m.Share })))
const Battle = lazy(() => import('./Battle'))
const Info = lazy(() => import('./Info'))

type Page = 'home' | 'privacy' | 'methodology' | 'battle' | 'story'
type Route = {
  page: Page
  year: number
  login: string
  vs: string
  demo?: boolean
  private?: boolean
  error?: string
}
type Overlay = { slide: number; mode?: ShareProps['mode'] } | 'info' | null

function locationRoute(): Route {
  const params = new URLSearchParams(location.search)
  const login = params.get('user') || ''
  const vs = params.get('vs') || ''
  const example = params.get('demo') === '1'
  const view = params.get('page')
  const page =
    view === 'privacy' || view === 'methodology'
      ? view
      : vs || view === 'battle'
        ? 'battle'
        : login || example
          ? 'story'
          : 'home'
  const requested = Number(params.get('year') ?? currentYear)
  const year = years.includes(requested) ? requested : currentYear
  if (requested !== year)
    return { page: 'home', year, login: '', vs: '', error: 'Choose an available GitHub year.' }
  return { page, year, login: example ? '' : login, vs: example ? '' : vs, demo: example }
}
function query(r: Route) {
  const params = new URLSearchParams()
  if (r.page === 'privacy' || r.page === 'methodology') params.set('page', r.page)
  if (r.page === 'battle' && !r.vs) params.set('page', 'battle')
  if (r.demo) params.set('demo', '1')
  else if (r.page === 'story' || r.vs) {
    params.set('user', r.login)
    if (r.vs) params.set('vs', r.vs)
  }
  if (r.page === 'story' || r.page === 'battle') params.set('year', String(r.year))
  return params.size ? '?' + params.toString() : ''
}
function Loading({ message, onCancel }: { message: string; onCancel?: () => void }) {
  return (
    <main className="gr-center" aria-live="polite">
      <div aria-hidden className="gr-loading">
        {Array.from({ length: 28 }, (_, i) => (
          <i key={i} style={{ animationDelay: (i % 7) * 0.13 + 's' }} />
        ))}
      </div>
      <h1>{message}</h1>
      {onCancel && (
        <button className="gr-quiet" onClick={onCancel}>
          Cancel
        </button>
      )}
    </main>
  )
}

export default function App() {
  const [route, setRoute] = useState(locationRoute)
  const [year, setYear] = useState(route.year)
  const [session, setSession] = useState<{ available: boolean; login: string | null; error?: string }>({
    available: false,
    login: null,
  })
  const [data, setData] = useState<Dataset[]>([])
  const [zone, setZone] = useState('UTC')
  const [status, setStatus] = useState('Reading GitHub activity…')
  const [overlay, setOverlay] = useState<Overlay>(null)
  const pending = useRef<AbortController | null>(null)
  const results = useMemo(() => data.map((d) => analyze(d, zone)), [data, zone])
  const [recap, opponent] = results

  function navigate(next: Route, method: 'push' | 'replace' | 'pop' = 'push') {
    pending.current?.abort()
    setData([])
    setOverlay(null)
    setZone('UTC')
    setYear(next.year)
    setRoute(next)
    setStatus('Reading GitHub activity…')
    if (method !== 'pop')
      history[method === 'replace' ? 'replaceState' : 'pushState'](null, '', location.pathname + query(next))
    window.scrollTo(0, 0)
  }
  const home = () => navigate({ page: 'home', year, login: route.login, vs: '' })
  const battle = (login = '') => navigate({ page: 'battle', year, login, vs: '' })
  useEffect(() => {
    const back = () => navigate(locationRoute(), 'pop')
    const failure = () =>
      setSession((s) => ({
        ...s,
        error: 'GitHub sign-in couldn’t finish. Check that this tab can store a session and try again.',
      }))
    window.addEventListener('popstate', back)
    window.addEventListener('gitrecapped:auth-error', failure)
    void getSession(apiBase).then(setSession)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('gitrecapped:auth-error', failure)
    }
  }, [])
  useEffect(() => {
    document.title =
      (route.demo
        ? 'Demo'
        : route.page === 'story'
          ? '@' + route.login + ' · ' + route.year
          : route.page === 'battle'
            ? 'Recap battles'
            : route.page === 'privacy'
              ? 'Privacy'
              : route.page === 'methodology'
                ? 'Methodology'
                : 'Your year on GitHub') + ' | GitRecapped'
    if (route.page !== 'story' && !(route.page === 'battle' && route.vs)) return
    const control = new AbortController()
    pending.current = control
    if (route.demo) {
      setData([demo(route.year)])
      return
    }
    const users = [route.login, ...(route.vs ? [route.vs] : [])]
    Promise.all(
      users.map(async (login) => {
        const result = await loadUser(login, route.year, !!route.private, control.signal)
        if (!control.signal.aborted)
          setStatus(users.length > 1 ? 'Comparing profiles…' : 'Drawing your Coding DNA…')
        return result
      }),
    )
      .then((batch) => {
        if (!control.signal.aborted) setData(batch)
      })
      .catch((error) => {
        if (control.signal.aborted) return
        navigate(
          { ...route, page: route.vs ? 'battle' : 'home', vs: '', private: false, error: error.message },
          'replace',
        )
      })
    return () => control.abort()
  }, [route])
  const openBattle = () => battle(route.demo ? '' : route.login)
  const close = () => setOverlay(null)
  const showInfo = () => setOverlay('info')
  const loading = <Loading message={status} onCancel={home} />
  return (
    <Suspense fallback={loading}>
      {route.page === 'home' ? (
        <Landing
          year={year}
          years={years}
          onYear={setYear}
          initialLogin={route.login || session.login || ''}
          onGenerate={(login, year, includePrivate) =>
            navigate({ page: 'story', login, year, vs: '', private: includePrivate })
          }
          onDemo={() => navigate({ page: 'story', demo: true, year, login: '', vs: '' })}
          onBattle={openBattle}
          onLogin={() => signIn(apiBase)}
          onLogout={() => {
            void signOut(apiBase)
            setSession({ available: session.available, login: null })
            navigate({ page: 'home', login: '', year, vs: '' }, 'replace')
          }}
          user={session.login}
          authAvailable={session.available}
          error={route.error || session.error || null}
          onInfo={(page) => navigate({ page, year, login: '', vs: '' })}
        />
      ) : route.page === 'methodology' || route.page === 'privacy' ? (
        <Info page={route.page} onClose={home} />
      ) : route.page === 'battle' && !route.vs ? (
        <Battle
          initialLogin={route.login}
          year={year}
          error={route.error}
          onClose={home}
          onCompare={(login, vs, year) => navigate({ page: 'battle', login, vs, year })}
        />
      ) : !recap ? (
        loading
      ) : opponent ? (
        <Battle
          year={year}
          initialLogin={route.login}
          onClose={home}
          onEdit={openBattle}
          left={recap}
          right={opponent}
          onShare={() => setOverlay({ slide: 13, mode: 'summary' })}
          onInfo={showInfo}
        />
      ) : (
        <Story
          recap={recap}
          onClose={home}
          onBattle={openBattle}
          onTimezone={setZone}
          onShare={(slide, mode) => setOverlay({ slide, mode })}
          onInfo={showInfo}
        />
      )}
      <Suspense fallback={null}>
        {overlay === 'info' && recap && <Info page="methodology" onClose={close} datasets={data} />}
        {overlay && overlay !== 'info' && recap && !recap.privateIncluded && !opponent?.privateIncluded && (
          <Share
            recap={recap}
            opponent={opponent}
            {...overlay}
            apiBase={apiBase}
            url={SITE + query(route)}
            onClose={close}
          />
        )}
      </Suspense>
    </Suspense>
  )
}
