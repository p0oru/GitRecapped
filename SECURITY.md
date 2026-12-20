# Security

[Report a vulnerability privately](https://github.com/p0oru/GitRecapped/security/advisories/new). Include the affected URL or version, the browser, and steps that reproduce the issue using an account you control. Redact cookies, session IDs, tokens, repository names and any other private details.

The maintained release is the current main branch. The Worker checks account ownership for private requests. Private responses use no-store, and the frontend disables comparisons and exports for those results. Report any failure of those controls privately.

If a credential leaks, revoke it at the issuing service immediately. Rotating the Worker's session encryption secret invalidates existing encrypted sessions.

