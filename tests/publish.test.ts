import { expect, it, vi } from 'vitest'
import site from '../site/index'

function fixture() {
  const fetch = vi.fn(async (req: Request) => new Response(new URL(req.url).pathname))
  const env = { PUBLISH_KEY: 'test-build', SITE: { idFromName: () => 1, get: () => ({ fetch }) } }
  const send = (url: string, init?: RequestInit) =>
    site.fetch(new Request('https://gitrecapped.puru.live' + url, init), env, { waitUntil: vi.fn() })
  return { send, fetch }
}

it('forwards only approved file paths and strips query parameters from the storage request', async () => {
  const { send, fetch } = fixture()
  expect(await (await send('/?user=someone')).text()).toBe('/index.html')
  expect((await send('/.env')).status).toBe(404)
  expect((await send('/publish')).status).toBe(404)
  expect(fetch).toHaveBeenCalledOnce()
})

it('requires the site release key and a bounded build before writing', async () => {
  const { send, fetch } = fixture()
  expect((await send('/publish', { method: 'PUT' })).status).toBe(403)
  const headers = {
    Authorization: 'Bearer test-build',
    'Content-Type': 'multipart/form-data; boundary=files',
  }
  expect((await send('/publish', { method: 'PUT', headers })).status).toBe(413)
  expect(fetch).not.toHaveBeenCalled()
})
