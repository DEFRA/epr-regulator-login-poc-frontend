import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { createServer } from '#/server/server.js'
import {
  discovery,
  entraSettings,
  fakeJwt,
  setConfig
} from '#/test-helpers/entra.js'

describe('#sessionTimeout routes', () => {
  let restore
  let server

  beforeEach(async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(discovery))
    )
    restore = setConfig({
      ...entraSettings,
      'session.cache.ttl': 240000,
      'session.cookie.ttl': 240000,
      'session.timeoutWarning.windowMs': 120000
    })
    server = await createServer()
    await server.initialize()
    server.plugins['hapi-auth-oidc'].oidc.callback = vi.fn(async () => ({
      accessToken: fakeJwt({ roles: ['Platform.Demo.User'] }),
      claims: { name: 'Test User' }
    }))
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    restore()
    await server.stop({ timeout: 0 })
  })

  function cookiesFrom(response) {
    return response.headers['set-cookie']
      .map((value) => value.split(';')[0])
      .join('; ')
  }

  async function signIn() {
    return cookiesFrom(await server.inject('/signin-oidc?code=abc&state=xyz'))
  }

  async function claimsPage(cookie) {
    const response = await server.inject({
      url: '/claims',
      headers: { cookie }
    })
    const crumb = response.payload.match(/data-crumb="([^"]+)"/)?.[1]
    const crumbCookie = response.headers['set-cookie']
      ?.find((value) => value.startsWith('crumb='))
      ?.split(';')[0]
    return {
      response,
      crumb,
      cookie: crumbCookie ? `${cookie}; ${crumbCookie}` : cookie
    }
  }

  test('Signed-in pages carry the timeout warning with the session length', async () => {
    const cookie = await signIn()

    const { response } = await claimsPage(cookie)

    expect(response.payload).toContain('id="session-timeout-warning"')
    expect(response.payload).toMatch(/data-expire-after-ms="120000"/)
    expect(response.payload).toMatch(/data-warning-after-ms="1[12]\d{4}"/)
    expect(response.payload).toContain('data-extend-url="/session/extend"')
  })

  test('The server will not start with a session shorter than twice the warning window', async () => {
    const reset = setConfig({
      'session.cache.ttl': 120000,
      'session.cookie.ttl': 120000
    })
    try {
      await expect(createServer()).rejects.toThrow(/at least 240000 ms/)
    } finally {
      reset()
    }
  })

  test('Signed-in pages send a browser without JavaScript to the session ended page', async () => {
    const cookie = await signIn()

    const { response } = await claimsPage(cookie)

    expect(response.payload).toMatch(
      /<noscript>\s*<meta http-equiv="refresh" content="\d+;url=\/session-expired">\s*<\/noscript>/
    )
  })

  test('Signed-out pages have no timeout warning', async () => {
    const { payload } = await server.inject('/')

    expect(payload).not.toContain('session-timeout-warning')
    expect(payload).not.toContain('http-equiv="refresh"')
  })

  test('The 403 page for a user without the role still warns about the timeout', async () => {
    server.plugins['hapi-auth-oidc'].oidc.callback = vi.fn(async () => ({
      accessToken: fakeJwt({ roles: [] }),
      claims: { name: 'Test User' }
    }))
    const cookie = await signIn()

    const { response } = await claimsPage(cookie)

    expect(response.statusCode).toBe(403)
    expect(response.payload).toContain('id="session-timeout-warning"')
  })

  test('Staying signed in renews the session and returns the new timings', async () => {
    const cookie = await signIn()
    const { crumb, cookie: withCrumb } = await claimsPage(cookie)

    const response = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: withCrumb },
      payload: { crumb }
    })

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.payload)).toEqual({
      warningAfterMs: 120000,
      expireAfterMs: 120000,
      keepAliveMs: 60000,
      final: false
    })
  })

  test('Staying signed in is refused without the CSRF token', async () => {
    const cookie = await signIn()
    const { cookie: withCrumb } = await claimsPage(cookie)

    const response = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: withCrumb },
      payload: {}
    })

    expect(response.statusCode).toBe(403)
  })

  test('Staying signed in without a session sends the user to sign in', async () => {
    const page = await server.inject('/cookies')
    const crumb = page.payload.match(/name="crumb" value="([^"]+)"/)?.[1]

    const response = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: cookiesFrom(page) },
      payload: { crumb }
    })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/signin-oidc')
  })

  test('The session expired page keeps a session that was renewed, such as from another tab', async () => {
    const cookie = await signIn()

    const response = await server.inject({
      url: '/session-expired',
      headers: { cookie }
    })
    const after = await server.inject({ url: '/claims', headers: { cookie } })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/claims')
    expect(after.statusCode).toBe(200)
  })

  test('The session expired page ends a session that has run out', async () => {
    const cookie = await signIn()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 300000 })

    try {
      const expired = await server.inject({
        url: '/session-expired',
        headers: { cookie }
      })
      const after = await server.inject({
        url: '/claims',
        headers: { cookie }
      })

      expect(expired.statusCode).toBe(200)
      expect(expired.payload).toContain('Your session has ended')
      expect(expired.headers['cache-control']).toContain('no-store')
      expect(after.statusCode).toBe(302)
      expect(after.headers.location).toBe('/signin-oidc')
    } finally {
      vi.useRealTimers()
    }
  })

  test('A session past its end time is refused even if the cache still holds it', async () => {
    const cookie = await signIn()
    const { crumb, cookie: withCrumb } = await claimsPage(cookie)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 300000 })

    try {
      const claims = await server.inject({
        url: '/claims',
        headers: { cookie }
      })
      const extend = await server.inject({
        method: 'POST',
        url: '/session/extend',
        headers: { cookie: withCrumb },
        payload: { crumb }
      })

      expect(claims.statusCode).toBe(302)
      expect(claims.headers.location).toBe('/signin-oidc')
      expect(extend.statusCode).toBe(302)
    } finally {
      vi.useRealTimers()
    }
  })

  test('A user without the role can still stay signed in', async () => {
    server.plugins['hapi-auth-oidc'].oidc.callback = vi.fn(async () => ({
      accessToken: fakeJwt({ roles: [] }),
      claims: { name: 'Test User' }
    }))
    const cookie = await signIn()
    const { crumb, cookie: withCrumb } = await claimsPage(cookie)

    const response = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: withCrumb },
      payload: { crumb }
    })

    expect(response.statusCode).toBe(200)
  })

  test('A page view and a keep-alive both renew the session cookie', async () => {
    const cookie = await signIn()
    const { response, crumb, cookie: withCrumb } = await claimsPage(cookie)

    const extend = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: withCrumb },
      payload: { crumb }
    })

    const renewed = (res) =>
      (res.headers['set-cookie'] ?? []).some((value) =>
        value.startsWith('session=')
      )
    expect(renewed(response)).toBe(true)
    expect(renewed(extend)).toBe(true)
  })

  test('The page carries the keep-alive interval and whether the session is on its last stretch', async () => {
    const cookie = await signIn()

    const { response } = await claimsPage(cookie)

    expect(response.payload).toContain('data-keep-alive-ms="60000"')
    expect(response.payload).toContain('data-final="false"')
  })

  test('A page view renews the session, so the warning restarts from a full session', async () => {
    const cookie = await signIn()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 100000 })

    try {
      const { response } = await claimsPage(cookie)

      expect(response.payload).toContain('data-warning-after-ms="120000"')
      expect(response.payload).toContain('data-renewed="true"')
    } finally {
      vi.useRealTimers()
    }
  })

  test('A public page does not renew the session, and says so', async () => {
    const cookie = await signIn()

    const { payload } = await server.inject({
      url: '/about',
      headers: { cookie }
    })

    expect(payload).toContain('id="session-timeout-warning"')
    expect(payload).toContain('data-renewed="false"')
  })

  test('The last stretch is marked once the maximum age caps the session', async () => {
    const reset = setConfig({ 'session.maxAgeMs': 240000 })
    try {
      const cookie = await signIn()

      const { response } = await claimsPage(cookie)

      expect(response.payload).toContain('data-final="true"')
    } finally {
      reset()
    }
  })

  test('Staying signed in is refused without the CSRF token', async () => {
    const cookie = await signIn()
    const { cookie: withCrumb } = await claimsPage(cookie)

    const response = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: withCrumb },
      payload: {}
    })

    expect(response.statusCode).toBe(403)
  })

  test('Staying signed in without a session sends the user to sign in', async () => {
    const page = await server.inject('/cookies')
    const crumb = page.payload.match(/name="crumb" value="([^"]+)"/)?.[1]

    const response = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: cookiesFrom(page) },
      payload: { crumb }
    })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/signin-oidc')
  })

  test('The session expired page keeps a session that was renewed, such as from another tab', async () => {
    const cookie = await signIn()

    const response = await server.inject({
      url: '/session-expired',
      headers: { cookie }
    })
    const after = await server.inject({ url: '/claims', headers: { cookie } })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/claims')
    expect(after.statusCode).toBe(200)
  })

  test('The session expired page ends a session that has run out', async () => {
    const cookie = await signIn()
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 300000 })

    try {
      const expired = await server.inject({
        url: '/session-expired',
        headers: { cookie }
      })
      const after = await server.inject({
        url: '/claims',
        headers: { cookie }
      })

      expect(expired.statusCode).toBe(200)
      expect(expired.payload).toContain('Your session has ended')
      expect(expired.headers['cache-control']).toContain('no-store')
      expect(after.statusCode).toBe(302)
      expect(after.headers.location).toBe('/signin-oidc')
    } finally {
      vi.useRealTimers()
    }
  })

  test('A session past its end time is refused even if the cache still holds it', async () => {
    const cookie = await signIn()
    const { crumb, cookie: withCrumb } = await claimsPage(cookie)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 300000 })

    try {
      const claims = await server.inject({
        url: '/claims',
        headers: { cookie }
      })
      const extend = await server.inject({
        method: 'POST',
        url: '/session/extend',
        headers: { cookie: withCrumb },
        payload: { crumb }
      })

      expect(claims.statusCode).toBe(302)
      expect(claims.headers.location).toBe('/signin-oidc')
      expect(extend.statusCode).toBe(302)
    } finally {
      vi.useRealTimers()
    }
  })

  test('A user without the role can still stay signed in', async () => {
    server.plugins['hapi-auth-oidc'].oidc.callback = vi.fn(async () => ({
      accessToken: fakeJwt({ roles: [] }),
      claims: { name: 'Test User' }
    }))
    const cookie = await signIn()
    const { crumb, cookie: withCrumb } = await claimsPage(cookie)

    const response = await server.inject({
      method: 'POST',
      url: '/session/extend',
      headers: { cookie: withCrumb },
      payload: { crumb }
    })

    expect(response.statusCode).toBe(200)
  })

  test('The session expired page does not create a session for an anonymous visitor', async () => {
    const response = await server.inject('/session-expired')

    expect(response.headers['set-cookie'] ?? []).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^session=/)])
    )
  })

  test('The session expired page is open to signed-out users', async () => {
    const { statusCode } = await server.inject('/session-expired')

    expect(statusCode).toBe(200)
  })
})
