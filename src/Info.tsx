import { useEffect, useRef } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { REPO, type Dataset } from './types'

function Privacy() {
  return (
    <>
      <h1>Privacy</h1>
      <p>
        GitRecapped uses GitHub account names and activity to build recaps. You can look up a public profile
        without signing in.
      </p>
      <h2>Public profiles</h2>
      <p>
        Cloudflare serves this site. A Cloudflare Worker sends your lookup to GitHub and returns public
        profile details, activity and sample data. If GitHub’s calendar is unavailable, the Worker may send
        the public username and year to{' '}
        <a href="https://github.com/grubersjoe/github-contributions-api">
          Jo Gruber’s GitHub Contributions API
        </a>
        . If GitHub limits the Worker, your browser can request public data directly from GitHub and this
        mirror. Private requests never use the mirror. Public results and README images can be cached for 15
        minutes for the current year and six hours for earlier years.
      </p>
      <p>
        GitHub may already display anonymous counts of private or restricted contributions on your public
        calendar. Anyone opening a public link can see those counts. You can change{' '}
        <a href="https://docs.github.com/en/account-and-profile/how-tos/contribution-settings/manage-visibility-settings-for-private-contributions-and-achievements">
          your contribution settings on GitHub
        </a>
        .
      </p>
      <h2>Signing in</h2>
      <p>
        When sign-in is available, GitHub handles authorization. Your browser stores a temporary session ID in
        this tab. The Worker holds an encrypted GitHub token for up to one hour. Sign out to remove the
        session and request token revocation. You can also{' '}
        <a href="https://github.com/settings/apps/authorizations">revoke access on GitHub</a>.
      </p>
      <p>
        Private activity is opt-in and limited to your own account. The Worker requests aggregate statistics.
        Private repository names, messages and organization details stay out of the recap. The app keeps
        private results in memory, skips shared caches and disables exports and comparisons for those results.
        Reloading a link requests the public version.
      </p>
      <h2>Downloads and sharing</h2>
      <p>
        Images and video are created in your browser. Public recap and battle links include usernames and a
        year. A social service receives the link and any suggested text when you open its sharing page. GitHub
        may proxy and cache README images.
      </p>
      <h2>Hosting and requests</h2>
      <p>
        We use no advertising trackers or analytics. Cloudflare uses your IP address for rate limits. GitHub
        and Cloudflare handle network data under their own{' '}
        <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">
          GitHub
        </a>{' '}
        and <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a> privacy policies.
      </p>
      <p>
        Use <a href={REPO + '/security/advisories/new'}>private security reporting</a> for sensitive concerns.
        Keep credentials and private activity out of public issues.
      </p>
    </>
  )
}

function Method({ datasets }: { datasets?: Dataset[] }) {
  return (
    <>
      <h1>How we count</h1>
      {datasets?.map((d) => (
        <section key={d.profile.login}>
          <h2>
            @{d.profile.login} through {d.current.through}
          </h2>
          <ul>
            {d.current.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          {!!d.previous?.notes.length && (
            <details>
              <summary>Coverage for {d.previous.year}</summary>
              <ul>
                {d.previous.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}
      <h2>Contributions and active days</h2>
      <p>
        We sum the dates on{' '}
        <a href="https://docs.github.com/en/account-and-profile/concepts/contributions-on-your-profile">
          GitHub’s contribution calendar
        </a>
        . It includes qualifying commits, issues, pull requests and reviews, and may include anonymous private
        counts the user makes public. Signing in and opting in requests authorized totals through GitHub
        GraphQL.
      </p>
      <p>
        An active day has at least one contribution. We divide contributions by active days for the daily
        average, and active days by covered dates for the activity rate. A streak continues across consecutive
        active dates. The current streak ends on the last covered day. Inactive runs include the edges of the
        year.
      </p>
      <h2>Records and comparisons</h2>
      <p>
        A week is a rolling seven-day window. Monthly shares divide monthly counts by the calendar total. Ties
        go to the earliest period. The current year compares through the same month and day last year, using
        February 28 when needed. Percentage change is the difference divided by the previous value. Missing
        values and zero baselines have no percentage change.
      </p>
      <h2>Projects and languages</h2>
      <p>
        Public project counts come from GitHub’s monthly activity rows. Some projects may be missing.
        Languages are each language’s share of current bytes across sampled repositories. These percentages
        can change when a project changes. They cannot measure a person’s historical output.
      </p>
      <h2>Commit schedule</h2>
      <p>
        We group sampled commit author dates by the selected time zone. Morning runs from 5 am to noon and
        evening from 5 pm to midnight. Saturday and Sunday count as weekends. These timestamps show when
        commits were recorded. They cannot measure hours spent coding.
      </p>
      <h2>Pull requests and people</h2>
      <p>
        We count public commits, opened issues, opened pull requests and reviews from available profile
        activity. If a month is missing, GitHub search can supply counts by author date for commits and by
        creation date for issues and pull requests. Its index can differ from GitHub’s contribution rules.
        Merged pull requests use the merge date from GitHub search. Issue closures require a verified closing
        event. The recent events feed has limited history.
      </p>
      <p>
        External means the repository owner differs from the profile. It may belong to an employer or team.
        Coding circle counts come from verifiable interactions such as reviews on a pull request. Sharing a
        repository alone never qualifies.
      </p>
      <h2>Archetypes and Coding DNA</h2>
      <p>
        Each trait has an activity threshold and a score out of 100. For example, the Builder needs 12 commits
        and gets up to 80 points for commits and 20 for activity in the leading repository. The highest
        eligible score wins. Your calendar, language mix, schedule and interactions shape your artwork.
        Identical inputs produce the same design.
      </p>
      <p>
        <a href={REPO + '/blob/main/docs/analytics.md'}>See the formulas for every trait</a> or{' '}
        <a href={REPO + '/blob/main/docs/data.md'}>check the data sources and limits</a>.
      </p>
    </>
  )
}

export default function Info({
  page,
  onClose,
  datasets,
}: {
  page: 'methodology' | 'privacy'
  onClose: () => void
  datasets?: Dataset[]
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const body = page === 'methodology' ? <Method datasets={datasets} /> : <Privacy />
  return datasets ? (
    <dialog ref={ref} className="gr-banner" aria-label="Data coverage and methodology" onCancel={onClose}>
      <button aria-label="Close methodology" onClick={onClose}>
        <X size={20} />
      </button>
      <article className="gr-article">{body}</article>
    </dialog>
  ) : (
    <main className="gr-article">
      <button onClick={onClose} className="gr-quiet">
        <ArrowLeft size={18} /> GitRecapped
      </button>
      {body}
      <nav>
        <a href="?page=methodology">Methodology</a>
        <a href="?page=privacy">Privacy</a>
        <a href={REPO}>Source code</a>
      </nav>
    </main>
  )
}
