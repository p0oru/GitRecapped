# Cloudflare Worker

Cloudflare serves the frontend at [gitrecapped.puru.live](https://gitrecapped.puru.live/). The `gitrecapped-api` Worker handles GitHub requests, sign-in and dynamic README cards. Public recaps and cards work with no GitHub credentials.

## Deploy the Worker

1. Sign in to Cloudflare with `npx wrangler login` and choose a domain in a zone on your account. Replace the project-specific hostname and `SITE_URL` in `wrangler.jsonc` if you are deploying your own copy. The configuration uses a SQLite Durable Object and Workers Rate Limiting bindings. The first deploy creates the Durable Object through the migration in `wrangler.jsonc`.
2. Run `npx wrangler deploy` from the repository root. Set the frontend build variable `VITE_API_BASE` to the Worker origin, for example `https://gitrecapped-api.example.workers.dev`, with no trailing slash.
3. Check `/api/recap?user=p0oru&year=2025` for JSON and `/api/card?user=p0oru&year=2025&theme=dark&variant=full` for an SVG image. Check `/api/auth/session` for the configured sign-in status.

The Worker allows the browser app's origin from `SITE_URL`, which also sets the browser destination after sign-in. Use an HTTPS URL for a public frontend. A README uses the Worker image URL directly, so it needs no browser session or CORS setup.

## Enable GitHub sign-in

For the production account, run `npm run setup:github` in this repository after signing in to Wrangler. Open the loopback link on the same machine, click **Continue to GitHub**, and register the app as **p0oru**. If the name is taken, choose a unique name. The [GitHub App manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) supplies the callback URL and requests no write permissions. The helper exchanges GitHub's one-time code, checks the app owner and permissions, and sets the three Worker secrets below. It discards the generated app private key. The local listener closes after one callback or 20 minutes. If any of the three secrets already exist, the helper stops before registration.

Visit [the session endpoint](https://gitrecapped-api.puru.live/api/auth/session) and check that `available` is true. Reload the site to see the sign-in button. Install the app only on repositories you want to authorize. Organization policies can require a separate installation approval. Verify the private results against GitHub while signed in.

### Manual setup for another account or an existing app

1. [Register a GitHub App](https://github.com/settings/apps/new) and set its homepage to the deployed frontend URL. Set the callback URL to `https://gitrecapped-api.puru.live/api/auth/callback`. Use the exact Worker origin that the frontend uses.
2. Turn off the webhook and leave **Request user authorization (OAuth) during installation** unchecked. Enable expiring user authorization tokens and choose **Any account** for installability. Leave repository, organization and account permissions unset. GitHub Apps have read-only Metadata permission by default. No app private key is needed.
3. Add the app's client ID, generated client secret and a separate high-entropy session secret through Wrangler. Generate the session secret with at least 32 random bytes and encode it as hex or base64.

   ```sh
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put SESSION_SECRET
   ```

4. Confirm `/api/auth/session` returns `{"available":true,"login":null}` outside a session. Sign in from the frontend and opt in to private activity. Sign out and check that another private request requires a new sign-in.

GitHub controls what a GitHub App user access token can see. Its access is limited to resources available to both the app and the signed-in user. Installation and organization policies may affect contribution coverage. GitRecapped requests the signed-in viewer's contribution calendar and aggregate counts and uses public sources for details such as repository names and commit times. GitHub can also include anonymous private counts in public calendars if a profile owner enables that setting. [GitHub App user access](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) · [Data sources](./data.md)

## Run locally

Start the API and the frontend in separate terminals.

```sh
npx wrangler dev --port 8787 --var SITE_URL:http://127.0.0.1:5173/
npm run dev
```

Set `VITE_API_BASE=http://127.0.0.1:8787` in the frontend's `.env.local` and open `http://127.0.0.1:5173/`. For real sign-in, use a development GitHub App with callback `http://127.0.0.1:8787/api/auth/callback` and put the three Worker secrets in a local `.dev.vars` file. Leave this file out of version control.

## API behavior

| Method and path | Purpose |
| --- | --- |
| `GET /api/recap?user=login&year=2025` | Public dataset for the selected year and its comparison period. |
| `GET /api/recap?user=login&year=2025&private=1` | Private aggregates for the account in the bearer session. |
| `GET /api/card?user=login&year=2025&theme=light&variant=compact` | Public SVG image. Defaults are `dark` and `full`. Supports `HEAD`. |
| `GET /api/auth/begin`, `GET /api/auth/callback` | Top-level GitHub authorization and callback. |
| `POST /api/auth/exchange` | Exchanges a single-use sign-in ticket and tab proof for a short-lived app session. |
| `GET /api/auth/session` | Returns sign-in availability and the signed-in login, if any. |
| `POST /api/auth/signout` | Deletes the session and asks GitHub to revoke its access token. |

Years range from 2007 to the current UTC year. Omitting the year uses the current UTC year. Errors return JSON with an `error` message. Workers Rate Limiting applies per IP at the Cloudflare location handling the request. The budgets are 30 public cache misses and 20 authentication or private requests per minute. Rate-limited requests return HTTP 429 and `Retry-After`.

The public Worker cache uses the normalized username, year and card options. Current-year responses have a 15-minute lifetime and completed-year responses have a six-hour lifetime. If the daily calendar or commit totals are unavailable, the Worker caches the partial response for one minute. GitHub's image proxy can retain its own copy of a README image. Change the linked year when you want to feature a different recap.

## Session and privacy

The Worker uses OAuth state, a short-lived HttpOnly callback cookie and PKCE for the GitHub redirect. The site receives a two-minute, single-use ticket in the URL fragment. It removes the fragment and exchanges the ticket with a proof stored in the same tab. The browser keeps a random app bearer credential in session storage. This flow works without third-party session cookies.

GitHub access tokens stay in the Worker and are encrypted in Durable Object storage. The Worker discards refresh tokens. An app session expires after one hour or when its GitHub token expires, whichever comes first. Durable Object alarms clean up expired records. Sign-out invalidates the app session before the Worker attempts GitHub token revocation.

Private responses use `Cache-Control: private, no-store`. The Worker does not write them to the edge cache. GitHub API errors in private mode return a generic message. Worker observability is disabled in the Wrangler configuration. README cards and ordinary recap URLs use the public data path regardless of the visitor's session.
