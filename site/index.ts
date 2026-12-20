// The build job can replace this site's files without any Cloudflare account permissions.
interface Storage {
  sql: {
    exec: (
      query: string,
      ...args: (ArrayBuffer | string)[]
    ) => Iterable<{ body: ArrayBuffer; revision: string }>
  }
  transactionSync: (fn: () => void) => void
}
interface Env {
  PUBLISH_KEY?: string
  SITE: {
    idFromName: (name: string) => unknown
    get: (id: unknown) => { fetch: (input: Request) => Promise<Response> }
  }
}
const types: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  png: 'image/png',
}
const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://github.com https://avatars.githubusercontent.com https://gitrecapped-api.puru.live; connect-src 'self' data: blob: https://api.github.com https://github-contributions-api.jogruber.de https://github.com https://avatars.githubusercontent.com https://gitrecapped-api.puru.live; font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'",
}
const validPath = (path: string) =>
  /^\/(?:index\.html|social\.png|favicon\.svg|assets\/[\w.-]+\.(?:woff2|css|js|svg|png))$/.test(path)
const error = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
export class SiteFiles {
  private storage: Storage
  constructor(state: { storage: Storage }) {
    this.storage = state.storage
    this.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, revision TEXT NOT NULL, body BLOB NOT NULL)',
    )
  }
  async fetch(request: Request) {
    const db = this.storage.sql
    if (request.method === 'PUT') {
      const revision = request.headers.get('X-Revision') ?? ''
      if (!/^[0-9a-f]{40,64}$/.test(revision)) return error(400)
      const form = await request.formData()
      const files = new Map<string, ArrayBuffer>()
      for (const [path, file] of form) {
        if (
          !validPath(path) ||
          typeof file === 'string' ||
          !file.size ||
          file.size > 1_500_000 ||
          files.has(path)
        )
          return error(400)
        files.set(path, await file.arrayBuffer())
      }
      const html = new TextDecoder().decode(files.get('/index.html'))
      if (!files.has('/favicon.svg') || !files.has('/social.png') || !html.includes('type="module"'))
        return error(400)
      for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g))
        if (!files.has(match[1])) return error(400)
      this.storage.transactionSync(() => {
        // Keep the previous build's chunks for open tabs during a rolling release.
        db.exec(
          "DELETE FROM files WHERE revision NOT IN (SELECT revision FROM files WHERE path='/index.html')",
        )
        for (const [path, body] of files)
          db.exec('INSERT OR REPLACE INTO files VALUES (?, ?, ?)', path, revision, body)
      })
      return Response.json({ revision, files: files.size })
    }
    const path = new URL(request.url).pathname
    const [row] = db.exec('SELECT body, revision FROM files WHERE path=?', path)
    if (!row) return error(404)
    return new Response(request.method === 'HEAD' ? null : row.body, {
      headers: {
        ...headers,
        'Content-Type': types[path.split('.').at(-1)!],
        'Cache-Control': path.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache, no-transform',
        'X-Revision': row.revision,
      },
    })
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }) {
    const url = new URL(req.url)
    const serve = (r: Request) => env.SITE.get(env.SITE.idFromName('production')).fetch(r)
    if (req.method === 'PUT' && url.pathname === '/publish') {
      if (!env.PUBLISH_KEY || req.headers.get('Authorization') !== 'Bearer ' + env.PUBLISH_KEY)
        return error(403)
      if (!req.headers.get('Content-Type')?.startsWith('multipart/form-data;')) return error(415)
      const size = Number(req.headers.get('Content-Length'))
      if (!size || size > 4_000_000) return error(413)
      return serve(req)
    }
    if (!['GET', 'HEAD'].includes(req.method)) return error(405)
    if (url.pathname === '/') url.pathname = '/index.html'
    if (!validPath(url.pathname)) return error(404)
    url.search = ''
    const asset = req.method === 'GET' && url.pathname.startsWith('/assets/')
    const cache = (globalThis.caches as CacheStorage & { default?: Cache })?.default
    if (asset && cache) {
      const hit = await cache.match(url.href)
      if (hit) return hit
    }
    const response = await serve(new Request(url, { method: req.method }))
    if (asset && cache && response.ok) ctx.waitUntil(cache.put(url.href, response.clone()))
    return response
  },
}
