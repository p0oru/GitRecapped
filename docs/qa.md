# Testing GitRecapped

Run the static checks and unit tests from the repository root.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## Browser tests

```sh
npx playwright install chromium firefox webkit
npm run e2e
```

Playwright starts Vite and opens the application at the site root. Its projects use desktop Chromium, Firefox and WebKit, plus Chromium with a 360-pixel touch viewport. The suite uses deterministic API fixtures for lookups, errors, empty years and authentication, and runs the real UI and download code. The desktop Chromium run audits all 14 slides with axe. Test artifacts under `test-results/` include desktop and mobile screenshots, with a second view for slides that scroll. Open `npx playwright show-report` to inspect results and failure traces.

## Built site and live services

Start `npm run preview` after building. To test that output, set `GITRECAPPED_TEST_URL` to `http://127.0.0.1:4173/` and run `npm run e2e`. The mobile performance check measures first contentful paint and transferred assets on a throttled Chromium connection. It also verifies that the landing page leaves the sharing and encoding chunks unloaded.

To check live integration, set `GITRECAPPED_TEST_URL` to the frontend URL with its trailing `/`, `GITRECAPPED_TEST_API` to the Worker origin, and `GITRECAPPED_TEST_LIVE=1`. Run `npx playwright test e2e/live.spec.ts --project=chromium --project=mobile`. These tests use real GitHub data for `p0oru`, `octocat` and `torvalds`, reload a public recap in the browser, and check the README image and GitHub's Markdown output. If the Markdown API rate-limits unauthenticated requests, `GITRECAPPED_TEST_GH_CLI=1` lets this test use an existing GitHub CLI session. For a local Worker, set `SITE_URL` to the preview URL when starting Wrangler so browser requests use the configured origin.

Playwright simulates an OAuth callback and tests session exchange, private opt-in, export restrictions and sign-out. To verify the real GitHub OAuth flow after configuring the backend, sign in, opt in to private activity on your own profile, check that the recap offers neither exports nor comparison, then sign out. Reload the URL to verify that it opens a public recap.

## MP4 verification

Install `ffprobe`, ensure it is on your `PATH`, and set `GITRECAPPED_TEST_VIDEO=1`. Run `npx playwright test e2e/exports.spec.ts --project=chromium --grep 'MP4 export'`. The test cancels an export, downloads the full video, checks the container, codec, dimensions and duration, then decodes, seeks and plays the file in Chromium. The downloaded file is kept in the test output directory. Recording support depends on the browser, OS and encoder.
