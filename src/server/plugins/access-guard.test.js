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
    server.route([
      { method: 'GET', path: '/new-page', handler: () => 'new page' },
      { method: 'GET', path: '/admin/reports', handler: () => 'admin child' },
      { method: 'GET', path: '/user/{id}', handler: () => 'user child' }
    ])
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

  async function statusOf(cookie, urls) {
    const result = {}
    for (const url of urls) {
      result[url] = (
        await server.inject({ url, headers: { cookie } })
      ).statusCode
    }
    return result
  }

  test.each([
    [['Platform.Demo.User'], { '/claims': 200, '/user': 200, '/admin': 403 }],
    [['Platform.Demo.Admin'], { '/claims': 200, '/user': 403, '/admin': 200 }],
    [
      ['Platform.Demo.User', 'Platform.Demo.Admin'],
      { '/claims': 200, '/user': 200, '/admin': 200 }
    ],
    [[], { '/claims': 403, '/user': 403, '/admin': 403 }]
  ])('Gives a user with roles %j %j', async (userRoles, expected) => {
    roles = userRoles
    const cookie = await signIn()

    expect(await statusOf(cookie, Object.keys(expected))).toEqual(expected)
  })

  test('Names both roles on the 403 of a page open to either role', async () => {
    roles = []
    const cookie = await signIn()

    const { payload } = await server.inject({
      url: '/claims',
      headers: { cookie }
    })

    expect(payload).toContain('one of these roles')
    expect(payload).toContain('Platform.Demo.User')
    expect(payload).toContain('Platform.Demo.Admin')
  })

  test.each([
    ['/user', 'Platform.Demo.User', 'Platform.Demo.Admin'],
    ['/admin', 'Platform.Demo.Admin', 'Platform.Demo.User']
  ])("Names only %s's role on its 403", async (url, role, otherRole) => {
    roles = [otherRole]
    const cookie = await signIn()

    const { statusCode, payload } = await server.inject({
      url,
      headers: { cookie }
    })

    expect(statusCode).toBe(403)
    expect(payload).toContain(`The required role is`)
    expect(payload).toContain(role)
    expect(payload).not.toContain(otherRole)
    expect(payload).not.toContain('Your roles')
  })

  test('Without ENTRA_ID_ADMIN_ROLE, /admin is open and other pages need the user role', async () => {
    const reset = setConfig({ 'auth.entraId.adminRole': '' })
    try {
      roles = []
      const cookie = await signIn()

      expect(await statusOf(cookie, ['/admin', '/claims', '/user'])).toEqual({
        '/admin': 200,
        '/claims': 403,
        '/user': 403
      })
    } finally {
      reset()
    }
  })

  test('Without ENTRA_ID_REQUIRED_ROLE, /user is open and other pages need the admin role', async () => {
    const reset = setConfig({ 'auth.entraId.requiredRole': '' })
    try {
      roles = []
      const cookie = await signIn()

      expect(await statusOf(cookie, ['/user', '/claims', '/admin'])).toEqual({
        '/user': 200,
        '/claims': 403,
        '/admin': 403
      })
    } finally {
      reset()
    }
  })

  test('Does not check roles when both role settings are empty', async () => {
    const reset = setConfig({
      'auth.entraId.requiredRole': '',
      'auth.entraId.adminRole': ''
    })
    try {
      roles = []
      const cookie = await signIn()

      expect(
        await statusOf(cookie, ['/new-page', '/claims', '/user', '/admin'])
      ).toEqual({
        '/new-page': 200,
        '/claims': 200,
        '/user': 200,
        '/admin': 200
      })
    } finally {
      reset()
    }
  })

  test.each([
    ['/admin/', 'Platform.Demo.User', 'Platform.Demo.Admin'],
    ['/%61dmin', 'Platform.Demo.User', 'Platform.Demo.Admin'],
    ['/admin?x=1', 'Platform.Demo.User', 'Platform.Demo.Admin'],
    ['/user/', 'Platform.Demo.Admin', 'Platform.Demo.User'],
    ['/%75ser', 'Platform.Demo.Admin', 'Platform.Demo.User']
  ])(
    'Still asks for the page role on %s',
    async (url, heldRole, neededRole) => {
      roles = [heldRole]
      const cookie = await signIn()

      const { statusCode, payload } = await server.inject({
        url,
        headers: { cookie }
      })

      expect(statusCode).toBe(403)
      expect(payload).toContain(neededRole)
    }
  )

  test.each([
    ['/admin/reports', 'Platform.Demo.User', 'Platform.Demo.Admin'],
    ['/user/1', 'Platform.Demo.Admin', 'Platform.Demo.User']
  ])(
    'Asks for the page role on a page under it, %s',
    async (url, heldRole, neededRole) => {
      roles = [heldRole]
      const cookie = await signIn()

      const { statusCode, payload } = await server.inject({
        url,
        headers: { cookie }
      })

      expect(statusCode).toBe(403)
      expect(payload).toContain(neededRole)
    }
  )

  test('Gives a 403 on HEAD /admin without the admin role', async () => {
    const cookie = await signIn()

    const { statusCode } = await server.inject({
      method: 'HEAD',
      url: '/admin',
      headers: { cookie }
    })

    expect(statusCode).toBe(403)
  })

  test('Without ENTRA_ID_REQUIRED_ROLE, a user with only the user role cannot open /claims', async () => {
    const reset = setConfig({ 'auth.entraId.requiredRole': '' })
    try {
      const cookie = await signIn()

      expect(await statusOf(cookie, ['/claims', '/user'])).toEqual({
        '/claims': 403,
        '/user': 200
      })
    } finally {
      reset()
    }
  })

  test.each([
    [['Platform.Demo.User']],
    [['Platform.Demo.Admin']],
    [['Platform.Demo.User', 'Platform.Demo.Admin']]
  ])(
    'Sends a user with roles %j to /claims after sign-in',
    async (userRoles) => {
      roles = userRoles

      const response = await server.inject('/signin-oidc?code=abc&state=xyz')

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/claims')
    }
  )

  test.each(['/user', '/admin'])(
    'Sends a signed-out user to sign in from %s',
    async (url) => {
      const { statusCode, headers } = await server.inject(url)

      expect(statusCode).toBe(302)
      expect(headers.location).toBe('/signin-oidc')
    }
  )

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
