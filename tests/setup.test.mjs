import { afterEach, expect, it, vi } from 'vitest'
import { finish, registration } from '../scripts/setup-github.mjs'

afterEach(() => vi.unstubAllGlobals())
it('registers the production callback with no extra permissions', () => {
  expect(registration('http://127.0.0.1:18787/finish')).toMatchObject({
    url: 'https://gitrecapped.puru.live/',
    callback_urls: ['https://gitrecapped-api.puru.live/api/auth/callback'],
    default_permissions: {},
    default_events: [],
    hook_attributes: { active: false },
  })
})
it('saves only the app credentials for the expected owner', async () => {
  const save = vi.fn()
  const app = {
    owner: { login: 'p0oru' },
    client_id: 'test-id',
    client_secret: 'test-only',
    pem: 'unused',
    permissions: { metadata: 'read' },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(app)),
  )
  await finish('registration-code', save)
  expect(save).toHaveBeenCalledWith('test-id', 'test-only')
  app.owner.login = 'another-login'
  await expect(finish('other-code', save)).rejects.toThrow('owner')
  expect(save).toHaveBeenCalledTimes(1)
})
