# GitRecapped privacy policy

GitRecapped serves the web app and API through Cloudflare. We use no advertising trackers or analytics. Cloudflare processes network information, including IP addresses used for rate limits. GitHub hosts the source repository and supplies profile and activity data.

## Public lookups

A lookup sends the username and year to the API. The Worker reads the public GitHub profile and activity history. When a complete public calendar is unavailable, the Worker can send only the username and year to [Jo Gruber's GitHub Contributions API](https://github.com/grubersjoe/github-contributions-api). If the Worker cannot read GitHub activity because of an upstream limit, outage or incomplete repository metadata, your browser may request public data directly from the GitHub REST API and the calendar mirror. Those services then receive your IP address, the public account name and query dates. The browser loads public avatars from GitHub.

Public API responses and README images are normally cached for 15 minutes for the current year or six hours for earlier years. Incomplete results can expire after one minute. GitHub can separately cache images shown in a README. Public contribution totals may include anonymous private counts the account owner publishes. Review [GitHub's contribution settings](https://docs.github.com/en/account-and-profile/how-tos/contribution-settings/manage-visibility-settings-for-private-contributions-and-achievements) to change profile visibility.

## Optional sign-in

When enabled, GitHub handles authorization. A short-lived verifier and opaque session ID use the browser tab's session storage. The Worker stores the encrypted GitHub token and account login for up to one hour. Login state expires after ten minutes and exchange tickets after two minutes. Sign-out removes the local session, consumes the server session and requests token revocation. You can [revoke authorization on GitHub](https://github.com/settings/apps/authorizations).

Private activity requires explicit opt-in. The API requests only aggregate counts for the authorized viewer, keeps private responses out of shared caches and does not use the calendar mirror for private lookups. It uses public sources for repository names, language readings, collaborators and timestamps. The client holds private results in memory. The public URL contains no authorization state, so reopening it loads public data. Private recaps have no export or battle controls.

## Downloads and external services

PNG and MP4 generation runs in the browser. Downloaded files stay on the device unless you share them. Shared links contain public usernames and a year. Opening a social sharing link sends that service the URL and, where supported, the suggested text. That service decides how to handle the request.

[Cloudflare privacy policy](https://www.cloudflare.com/privacypolicy/) · [GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) · [Report a privacy issue privately](https://github.com/p0oru/GitRecapped/security/advisories/new)
