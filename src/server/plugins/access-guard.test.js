import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { createServer } from '#/server/server.js'
import {
  discovery,
  entraSettings,
  fakeJwt,
  setConfig
} from '#/test-helpers/entra.js'

describe('#accessGuard', () => {
  let restore
  let server
  let roles

  beforeEach(async () => {
    roles = ['Platform.Demo.User']
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(discovery))
    )
    restore = setConfig(entraSettings)
    server = await createServer()
    server.route({
      method: 'GET',
      path: '/new-page',
      handler: () => 'new page'
    })
    await server.initialize()
    server.plugins['hapi-auth-oidc'].oidc.callback = vi.fn(async () => ({
      accessToken: fakeJwt({ roles }),
      claims: { name: 'Test User' }
    }))
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    restore()
    await server.stop({ timeout: 0 })
  })

  async function signIn() {
    const response = await server.inject('/signin-oidc?code=abc&state=xyz')
    return response.headers['set-cookie']
      .map((value) => value.split(';')[0])
      .join('; ')
  }

  test.each(['/', '/about', '/cookies', '/health', '/signed-out'])(
    'Leaves %s open to signed-out users',
    async (url) => {
      const { statusCode } = await server.inject(url)

      expect(statusCode).toBe(200)
    }
  )

  test('Protects a page added later by default', async () => {
    const { statusCode, headers } = await server.inject('/new-page')

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/signin-oidc')
  })

  test('Lets a user with the role in', async () => {
    const cookie = await signIn()

    const { statusCode, payload } = await server.inject({
      url: '/new-page',
      headers: { cookie }
    })

    expect(statusCode).toBe(200)
    expect(payload).toBe('new page')
  })

  test('Shows a 403 naming the role to a signed-in user without it, on any protected page', async () => {
    roles = ['Some.Other.Role']
    const cookie = await signIn()

    const { statusCode, payload } = await server.inject({
      url: '/new-page',
      headers: { cookie }
    })

    expect(statusCode).toBe(403)
    expect(payload).toContain('Platform.Demo.User')
    expect(payload).not.toContain('new page')
  })

  test('Does not check the role when ENTRA_ID_REQUIRED_ROLE is empty', async () => {
    const reset = setConfig({ 'auth.entraId.requiredRole': '' })
    try {
      roles = []
      const cookie = await signIn()

      const { statusCode } = await server.inject({
        url: '/new-page',
        headers: { cookie }
      })

      expect(statusCode).toBe(200)
    } finally {
      reset()
    }
  })

  test('Lets a user with only the admin role see /admin, but not the other pages', async () => {
    roles = ['Platform.Demo.Admin']
    const cookie = await signIn()

    const admin = await server.inject({ url: '/admin', headers: { cookie } })
    const other = await server.inject({
      url: '/new-page',
      headers: { cookie }
    })

    expect(admin.statusCode).toBe(200)
    expect(admin.payload).toContain('Admin page')
    expect(other.statusCode).toBe(403)
    expect(other.payload).toContain('Platform.Demo.User')
  })

  test('Shows a 403 naming the admin role on /admin to a user with only the first role', async () => {
    const cookie = await signIn()

    const { statusCode, payload } = await server.inject({
      url: '/admin',
      headers: { cookie }
    })

    expect(statusCode).toBe(403)
    expect(payload).toContain('Platform.Demo.Admin')
    expect(payload).not.toContain('Your roles')
  })

  test('Lets a user with both roles see both pages', async () => {
    roles = ['Platform.Demo.User', 'Platform.Demo.Admin']
    const cookie = await signIn()

    const admin = await server.inject({ url: '/admin', headers: { cookie } })
    const claims = await server.inject({ url: '/claims', headers: { cookie } })

    expect(admin.statusCode).toBe(200)
    expect(claims.statusCode).toBe(200)
  })

  test('Does not check the admin role when ENTRA_ID_ADMIN_ROLE is empty', async () => {
    const reset = setConfig({ 'auth.entraId.adminRole': '' })
    try {
      const cookie = await signIn()

      const { statusCode } = await server.inject({
        url: '/admin',
        headers: { cookie }
      })

      expect(statusCode).toBe(200)
    } finally {
      reset()
    }
  })

  test('Sends a signed-out user to sign in from /admin', async () => {
    const { statusCode, headers } = await server.inject('/admin')

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/signin-oidc')
  })

  test('Lets a user without the role sign out', async () => {
    roles = []
    const cookie = await signIn()

    const { statusCode } = await server.inject({
      url: '/logout',
      headers: { cookie }
    })

    expect(statusCode).toBe(302)
  })
})
