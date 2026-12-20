import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { env, execPath } from 'node:process'
import { fileURLToPath } from 'node:url'

const token = () => randomBytes(32).toString('hex')
const origin = 'http://127.0.0.1:18787'
const production = 'https://gitrecapped.puru.live/'
const callback = 'https://gitrecapped-api.puru.live/api/auth/callback'
const names = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'SESSION_SECRET']

export function registration(redirect) {
  return {
    name: 'GitRecapped',
    url: production,
    redirect_url: redirect,
    callback_urls: [callback],
    description: 'Build an optional private activity recap with your GitHub contribution totals.',
    public: true,
    default_permissions: {},
    default_events: [],
    hook_attributes: { active: false },
    request_oauth_on_install: false,
  }
}

async function cloudflare() {
  const cli = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))
  const raw = execFileSync(execPath, [cli, 'auth', 'token'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...env, WRANGLER_HIDE_BANNER: 'true' },
  })
  const key = raw.trim().split(/\r?\n/).at(-1)
  async function call(resource, body) {
    const response = await fetch('https://api.cloudflare.com/client/v4/accounts' + resource, {
      method: body ? 'PUT' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw new Error('Cloudflare did not accept the request.')
    return (await response.json()).result
  }
  const accounts = await call('')
  const account =
    accounts.length === 1 ? accounts[0] : accounts.find((a) => a.id === env.CLOUDFLARE_ACCOUNT_ID)
  if (!account) throw new Error('Select a Cloudflare account.')
  const path = '/' + account.id + '/workers/scripts/gitrecapped-api/secrets'
  const current = await call(path)
  if (current.some((item) => names.includes(item.name)))
    throw new Error('Existing sign-in configuration detected.')
  return async (id, secret) => {
    for (const [i, text] of [id, secret, token()].entries())
      await call(path, { name: names[i], text, type: 'secret_text' })
  }
}

export async function finish(code, save) {
  const r = await fetch('https://api.github.com/app-manifests/' + encodeURIComponent(code) + '/conversions', {
    method: 'POST',
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'GitRecapped setup' },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  if (!r.ok) throw new Error('GitHub could not complete registration.')
  const app = await r.json()
  if (
    app.owner?.login?.toLowerCase() !== 'p0oru' ||
    !app.client_id ||
    !app.client_secret ||
    Object.entries(app.permissions ?? {}).some(([name, level]) => name !== 'metadata' || level !== 'read')
  ) {
    throw new Error('Check the app owner and permissions.')
  }
  await save(app.client_id, app.client_secret)
}

export function start(save) {
  const state = token()
  const manifest = JSON.stringify(registration(origin + '/finish'))
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
  let used = false
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; form-action https://github.com; frame-ancestors 'none'",
    )
    const url = new URL(req.url, origin)
    if (req.headers.host !== new URL(origin).host || req.method !== 'GET' || url.origin !== origin)
      return res.writeHead(403).end()
    if (url.pathname === '/')
      return res.end(`<!doctype html><title>Connect GitRecapped</title>
      <style>body{background:#100f14;color:#fcfcf5;font:20px/1.5 system-ui;max-width:36em;margin:12vh auto;padding:1em}button{background:#c1fc43;border:none;padding:1em;font:bold 18px system-ui;cursor:pointer;border-radius:9px}</style>
      <h1>Connect GitRecapped</h1><p>Use the p0oru account to register the GitHub App. GitHub will ask you to confirm the name. This app requests no write permissions.</p>
      <p>After registration, this local helper sends the client ID, client secret and a new session key directly to the gitrecapped-api Worker. It saves no credentials on disk.</p>
      <form method="post" action="https://github.com/settings/apps/new?state=${state}">
      <input type="hidden" name="manifest" value="${manifest}"><button>Continue to GitHub</button></form>`)
    const code = url.searchParams.get('code') ?? ''
    if (
      used ||
      url.pathname !== '/finish' ||
      url.searchParams.get('state') !== state ||
      !/^[a-z0-9_-]{8,256}$/i.test(code)
    ) {
      return res.writeHead(400).end('Invalid or expired registration.')
    }
    used = true
    try {
      await finish(code, save)
      res.end('<h1>GitHub App connected</h1><a href="' + production + '">Open GitRecapped to sign in</a>')
      console.log('GitHub App connected. Check sign-in on the production site.')
    } catch {
      res
        .writeHead(502)
        .end(
          'Registration could not finish. Check the GitHub App settings and Worker secrets using docs/backend.md.',
        )
      console.error('Setup incomplete. Check docs/backend.md for manual registration steps.')
    } finally {
      server.close()
    }
  })
  server.setTimeout(30000)
  const timer = setTimeout(() => server.close(), 20 * 60 * 1000)
  server.on('close', () => clearTimeout(timer))
  return server
}

if (import.meta.main) {
  try {
    const server = start(await cloudflare())
    server.on('error', () => {
      console.error('Could not open the setup port. Check for an existing setup window.')
      server.close()
    })
    server.listen(18787, '127.0.0.1', () =>
      console.log('Open ' + origin + '/ to register GitRecapped within 20 minutes.'),
    )
  } catch {
    console.error(
      'Could not start. Check Wrangler sign-in, account selection and existing Worker secrets. See docs/backend.md.',
    )
    process.exitCode = 1
  }
}
