# GitHub data

Public requests run without a GitHub token. The worker reads the public profile, its contribution calendar and dated contribution activity, then enriches those records with public REST responses. Dates are inclusive through the selected UTC day. A completed year ends on December 31. The prior year uses the same month and day, or February 28 if the current cutoff is February 29. GitHub has calendars dating to 2007. A comparison can be absent if the account had yet to be created.

| Measure | Source and coverage |
| --- | --- |
| Contributions, active days, monthly totals and streaks | Exact day counts from GitHub's public calendar fragment. When an account owner publishes anonymized private or restricted activity, GitHub includes those counts in the public calendar. The daily fragment can include dates beyond the cutoff, which GitRecapped filters out. |
| Commits, pull requests opened, issues opened and reviews | The public profile's monthly activity headings. GitRecapped includes promoted items that GitHub lists separately from the monthly rollup. These measures describe publicly visible activity shown on the profile. Calendar contributions also include categories such as repository creation and can include anonymized activity. |
| Public repository activity | Counts shown in monthly profile rows for commits, opened items, reviews and created repositories. GitHub can shorten the list of rows or limit their counts. In those cases, known rows remain available and the total repository count is unavailable. External repositories have an owner different from the developer's login, which can include their employer, school or team. |
| Languages | Current language bytes from up to two of the highest-activity public repositories. Each share divides a language's measured bytes by all bytes available in that sample. Language mix can be different from the language mix during the selected year and says nothing about who wrote the code. |
| Commit times | Up to two REST pages from the current default branch of the public repository with the highest recorded commit count. If the REST history is unavailable, GitRecapped checks the first public GitHub commit history page. The schedule uses author dates from commits GitHub attributes to the requested account, filtered to the selected UTC period and deduplicated by commit SHA. Older commits may be absent from the current branch. |
| Pull requests merged | GitHub search counts public pull requests authored by the developer with merge dates inside the selected period. A pull request can be opened in an earlier year. Incomplete search responses leave this measure unavailable. |
| Issues closed | Recent `IssuesEvent` records can attribute a public closure to its actor. GitHub retains up to 300 events and up to 30 days. When the available events reach the start of a recap period, GitRecapped counts the distinct public issues that the developer closed. Otherwise the aggregate is unavailable, with any verified closures noted as a recent sample. |
| Coding circle | A sample of public comments and reviews from recent attributable events, reviewers on sampled pull requests authored by the developer, and authors of sampled pull requests the developer reviewed. The sample cannot cover every historical interaction. |

[GitHub contribution rules](https://docs.github.com/en/account-and-profile/concepts/contributions-on-your-profile) · [Repository languages REST API](https://docs.github.com/en/rest/repos/repos#list-repository-languages) · [Commits REST API](https://docs.github.com/en/rest/commits/commits#list-commits) · [Searching issues and pull requests](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests) · [Events REST API](https://docs.github.com/en/rest/activity/events#list-public-events-for-a-user)

## Fallback sources

If GitHub does not return a complete calendar, the public Worker can request the username and year from [Jo Gruber’s GitHub Contributions API](https://github.com/grubersjoe/github-contributions-api). It accepts a result only when every required date has an integer count. The mirror may lag behind GitHub. Private requests never use this service.

When the monthly profile timeline is incomplete, [GitHub REST search](https://docs.github.com/en/rest/search/search) can supply public commit counts by author date and issue and pull request counts by creation date. Incomplete search responses do not count. GitHub indexes commits under different rules from the contribution calendar. The app marks these results and avoids comparing search counts to profile counts. Review totals remain unavailable. This path samples the first 100 results per category for repository activity, checks the author's login and date for the schedule, and deduplicates matching commit IDs. The repository total remains unavailable when coverage is incomplete.

When the Worker returns an upstream GitHub rate limit or gateway error, the public client can use a direct JSON fallback. It verifies the profile through the GitHub REST API, reads a complete calendar from the mirror and requests public search data. These requests omit credentials and referrers. The fallback skips private requests, invalid profiles and GitRecapped’s own rate limits.

## Private activity

If a signed-in developer opts in, the worker queries the GraphQL `viewer` and checks the login. It requests only daily counts and period totals for commits, opened pull requests and issues, and reviews. GitHub decides which contributions the authorization can see. Activity in a repository may be restricted by the app's access to it and by GitHub's privacy settings.

The response uses public sources for repository names, languages, timestamps, contacts, merges and closures. Authorized GraphQL aggregates are available only to the account's private recap and bypass shared caches. The public share and README paths independently read the unauthenticated profile. Anonymized counts already published on that profile can appear there.

[GraphQL contributions collection](https://docs.github.com/en/graphql/reference/users#object-contributionscollection) · [GitHub App user access tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)

## Fetching and failure handling

The calendar defines the date range and tells the worker which months have activity. The worker reads only those months when the calendar is complete. The README path reads one year. Within each request, identical public reads share a response, with at most five active upstream reads and at most 44 attempts. Commit and event pages follow GitHub's next-page links within those bounds. Essential transient reads retry once with a short backoff. Rate limits for web pages, REST search and other REST endpoints are tracked separately so that one limit does not stop unrelated reads.

The worker caches completed public responses and uses a shorter lifetime when calendar or activity data is missing. If a month fails, period totals derived from the monthly activity headings are unavailable. Present repository rows remain usable as a sample. If the public profile REST endpoint is rate-limited, the worker can read the public profile page. GitHub can change its fragment markup. An unrecognized date or calendar shape leaves the affected figures unavailable.

[GitHub REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) · [GitHub REST pagination](https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api) · [Worker limits](https://developers.cloudflare.com/workers/platform/limits/)

When language data is incomplete, the browser requests missing readings for up to two sampled public repositories. If commit timestamps are also missing, it checks the most active sampled repository for attributable author dates. The README image can have less detail because it uses only server data.
