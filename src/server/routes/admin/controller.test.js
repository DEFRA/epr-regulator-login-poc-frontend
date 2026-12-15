import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { createServer } from '#/server/server.js'
import {
  discovery,
  entraSettings,
  fakeJwt,
  setConfig
} from '#/test-helpers/entra.js'

describe('#adminController', () => {
  let restore
  let server

  beforeEach(async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(discovery))
    )
    restore = setConfig(entraSettings)
    server = await createServer()
    await server.initialize()
    server.plugins['hapi-auth-oidc'].oidc.callback = vi.fn(async () => ({
      accessToken: fakeJwt({ roles: ['Platform.Demo.Admin'] }),
      claims: { name: 'Test User' }
    }))
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    restore()
    await server.stop({ timeout: 0 })
  })

  test('Shows the admin page with the roles of the signed-in user', async () => {
    const signIn = await server.inject('/signin-oidc?code=abc&state=xyz')
    const cookie = signIn.headers['set-cookie']
      .map((value) => value.split(';')[0])
      .join('; ')

    const { statusCode, payload } = await server.inject({
      url: '/admin',
      headers: { cookie }
    })

    expect(statusCode).toBe(200)
    expect(payload).toContain('Admin page')
    expect(payload).toContain('Signed in as Test User')
    expect(payload).toContain('Platform.Demo.Admin')
  })
})
