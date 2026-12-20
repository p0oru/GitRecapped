# GitRecapped

Turn a GitHub profile and year into a 14-slide animated recap. [Build your recap](https://gitrecapped.puru.live/), [watch the fictional demo](https://gitrecapped.puru.live/?demo=1) or [compare two public profiles](https://gitrecapped.puru.live/?page=battle).

[![GitRecapped landing page with a profile lookup and Coding DNA preview](docs/screenshots/landing.png)](https://gitrecapped.puru.live/)

## Explore a year

Enter a public GitHub username and choose a year. No account or access token is needed. The story covers the contribution calendar, busiest month, streaks, repository languages, commit timing, projects, public interactions and personal records. The comparison matches the same dates in the previous year. You can switch time zones on the schedule slide.

The recap assigns a developer archetype when there is enough evidence. Coding DNA turns the same measurements into a repeatable visual fingerprint. [See how the scores work](docs/analytics.md) and [check which sources were available](docs/data.md). Contributions and commits have different counting rules. Repository language bytes describe the current project mix. Commit timestamps cannot establish hours worked.

![Calendar for a public GitHub profile](docs/screenshots/calendar.png)

Swipe, tap the sides or use the arrow keys to move between slides. Space toggles playback. Home and End jump to the first and last slides. Reduced motion starts the story paused.

## Share a recap

The last slide opens PNG and MP4 downloads, share links and a README editor. Export the summary, an individual slide, Coding DNA or a battle in square, portrait, landscape or social preview format. Video encoding runs in the browser. Chromium with H.264 support is the most widely tested option. The video uses the story's timeline with layouts adapted for a fixed canvas.

![Summary with a contribution total, longest streak, top languages and Coding DNA](docs/screenshots/summary.png)

### Add a card to a GitHub profile

Choose **Embed card** on the summary, select a theme and size, and copy the Markdown. GitHub requests a public SVG from the Worker. It can cache that image separately from the site.

[![p0oru's 2025 GitRecapped](<https://gitrecapped-api.puru.live/api/card?user=p0oru&year=2025&theme=dark&variant=compact>)](<https://gitrecapped.puru.live/?user=p0oru&year=2025>)

```md
[![p0oru's 2025 GitRecapped](<https://gitrecapped-api.puru.live/api/card?user=p0oru&year=2025&theme=dark&variant=compact>)](<https://gitrecapped.puru.live/?user=p0oru&year=2025>)
```

Both `light` and `dark` support `compact` and `full`. [Preview the editor](docs/screenshots/sharing.png), [mobile DNA view](docs/screenshots/dna.png) or [mobile battle](docs/screenshots/battle.png).

## Run locally

Use Node.js 24 and npm. Clone this repository and install dependencies.

```sh
git clone https://github.com/p0oru/GitRecapped.git
cd GitRecapped
npm ci
npm run worker
```

In a second terminal in the same directory, run `npm run dev`. Open [127.0.0.1:5173](http://127.0.0.1:5173/). The local frontend uses the Worker at port 8787. The demo also works without a Worker. The production build defaults to the hosted API. Use [.env.example](.env.example) to change the API origin. Worker secrets never belong in Vite variables.

### Test changes

```sh
npm run lint
npm test
npm run build
npx playwright install chromium firefox webkit
npm run e2e
```

The build includes strict TypeScript checking. See [browser and export tests](docs/qa.md) for live lookups, performance checks, and MP4 verification with ffprobe.

## Hosting and privacy

Cloudflare hosts [the site](https://gitrecapped.puru.live/) and [the API](https://gitrecapped-api.puru.live/api/auth/session). GitHub Actions publishes tested builds from `main`. The old Pages address only redirects existing links.

GitHub App sign-in is optional and appears when the Worker has its required credentials. Private mode requests authorized aggregate counts for the signed-in profile. Sharing, downloads, README cards and comparisons use public results only. Public calendars can include anonymous counts the profile owner has already made visible.

- [Architecture and releases](docs/architecture.md)
- [Backend configuration and GitHub App registration](docs/backend.md)
- [Privacy](PRIVACY.md) and [security reporting](SECURITY.md)
- [Contributing](CONTRIBUTING.md) and [MIT license](LICENSE)

GitRecapped is an independent project. GitHub provides the account data.
