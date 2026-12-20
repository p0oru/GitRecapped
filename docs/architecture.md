# Architecture and releases

## Request flow

1. The Cloudflare Worker at `gitrecapped.puru.live` serves the Vite build. React reads the route from the query string. A shared recap or battle can load directly at the site root. The site Worker strips query parameters before retrieving a file.
2. The client requests one or two normalized datasets from `gitrecapped-api.puru.live`. The API validates the login and year, selects public or private access and consults the public cache only for public requests. [Data sources](data.md) describes coverage and fallback behavior.
3. The browser derives the [statistics and artwork](analytics.md) from the normalized data. React renders the story using a shared timeline. SVG and CSS handle charts and motion. Changing the time zone recalculates the schedule in memory.
4. Image and video exports draw on Canvas. The MP4 renderer uses the same 14 chapters and 9.5-second clock at 24 frames per second. WebCodecs and Mediabunny handle encoding and muxing where supported. A browser offering native MP4 recording can encode the canvas in real time. No screen capture permission is needed.
5. The README endpoint renders an SVG with escaped text. It reuses the cached public recap when available or reads the requested year. The image requires no JavaScript. The [backend guide](backend.md) covers private sessions and the API contract.

## Release from main

[GitHub Actions](../.github/workflows/pages.yml) installs locked dependencies, checks lint and types, runs Vitest, builds the site, bundles both Workers and exercises Chromium desktop and mobile flows with Playwright. Pull requests run checks without publishing.

A successful main build sends the static files to the site Worker's `PUT /publish` endpoint. Only that step receives the repository's `PUBLISH_KEY`. This random secret is specific to the GitRecapped site. The workflow has no Cloudflare account token. It checks the returned revision against the live homepage before updating the [old Pages redirect](../redirect/index.html).

The site Worker validates the file paths, sizes and entry point before replacing files in a SQLite Durable Object transaction. Content-hashed assets use a long-lived edge cache. HTML is revalidated on every navigation. The previous build's chunks stay available for open tabs during the next release. To roll back, revert the affected commit on main and let the checks run again.

## Deploying your own copy

Use Node.js 24. Sign in with Wrangler, select an account on the free plan and set your own hostnames in [the API configuration](../wrangler.jsonc) and [the site configuration](../site/wrangler.jsonc). Update the site constants, social preview, API origin, Content Security Policy, publishing URL and redirect target for your deployment. The two Worker names refer to separate services.

```sh
npm ci
npx wrangler deploy
npx wrangler deploy -c site/wrangler.jsonc
```

Generate a unique random 32-byte value in a password manager and provision the same value both times when prompted.

```sh
npx wrangler secret put PUBLISH_KEY -c site/wrangler.jsonc
gh secret set PUBLISH_KEY
```

Set the repository variable `VITE_API_BASE` to the HTTPS API origin. Enable GitHub Actions and select Actions as the source for GitHub Pages if retaining the legacy redirect. Run the workflow on main. The frontend release needs only the site key. Changes to Worker code or bindings require a separate Wrangler deploy for the affected service. Keep any OAuth credentials in Worker secrets as described in [backend configuration](backend.md).

The production setup uses Cloudflare's free quotas and SQLite-backed Durable Objects. Free quotas apply to Worker requests, CPU time and storage operations. The project does not provision a paid plan.
