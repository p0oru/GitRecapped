import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'

const key = env.PUBLISH_KEY
const revision = env.GITHUB_SHA
if (!key || !revision) throw new Error('Set PUBLISH_KEY and GITHUB_SHA to publish a build.')
const bundle = new FormData()
for (const path of await readdir('dist', { recursive: true, withFileTypes: true })) {
  if (!path.isFile()) continue
  const name = join(path.parentPath, path.name)
  const relative = name.slice('dist'.length).replaceAll('\\', '/')
  bundle.append(relative, new Blob([await readFile(name)]), path.name)
}
const result = await fetch('https://gitrecapped.puru.live/publish', {
  method: 'PUT',
  redirect: 'error',
  headers: { Authorization: 'Bearer ' + key, 'X-Revision': revision },
  body: bundle,
  signal: AbortSignal.timeout(60000),
})
if (!result.ok) throw new Error('Publication returned HTTP ' + result.status)
const release = await result.json()
if (release.revision !== revision) throw new Error('Unexpected release')
const check = await fetch('https://gitrecapped.puru.live/', { cache: 'no-store' })
if (!check.ok || check.headers.get('x-revision') !== revision) throw new Error('Live revision check failed')
console.log('Published ' + release.files + ' files at https://gitrecapped.puru.live/')
