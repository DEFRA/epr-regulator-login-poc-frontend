import { afterEach, describe, expect, test } from 'vitest'

import { setConfig } from '#/test-helpers/entra.js'
import {
  hasSessionData,
  hasSessionRunOut,
  renewSession,
  isSessionLive,
  sessionLengthMs,
  sessionTimeoutProblem,
  startSession,
  timeoutForPage,
  timeoutState
} from './session-timeout.js'

function fakeYar(data = {}) {
  return {
    get: (key) => data[key] ?? null,
    set: (key, value) => {
      data[key] = value
    }
  }
}

describe('#sessionTimeout', () => {
  let restore

  afterEach(() => restore?.())

  test('The session is as long as the shorter of the cache and cookie ttl', () => {
    restore = setConfig({
      'session.cache.ttl': 120000,
      'session.cookie.ttl': 600000
    })

    expect(sessionLengthMs()).toBe(120000)
  })

  test('Warns when the window is left and counts down the window', () => {
    restore = setConfig({
      'session.cache.ttl': 600000,
      'session.cookie.ttl': 600000,
      'session.timeoutWarning.windowMs': 120000
    })
    const yar = fakeYar()
    startSession(yar)

    const state = timeoutState(yar, yar.get('sessionExpiresAt') - 600000)

    expect(state).toEqual({
      warningAfterMs: 480000,
      expireAfterMs: 120000,
      keepAliveMs: 60000,
      final: false
    })
  })

  test('Refuses a session shorter than twice the warning window', () => {
    restore = setConfig({
      'session.cache.ttl': 120000,
      'session.cookie.ttl': 600000,
      'session.timeoutWarning.windowMs': 120000
    })

    expect(sessionTimeoutProblem()).toContain('240000')
    expect(sessionTimeoutProblem()).toContain('120000')
  })

  test('Accepts a session of exactly twice the warning window', () => {
    restore = setConfig({
      'session.cache.ttl': 240000,
      'session.cookie.ttl': 240000,
      'session.timeoutWarning.windowMs': 120000
    })

    expect(sessionTimeoutProblem()).toBeNull()
    const yar = fakeYar()
    startSession(yar)
    expect(timeoutState(yar, yar.get('sessionExpiresAt') - 240000)).toEqual({
      warningAfterMs: 120000,
      expireAfterMs: 120000,
      keepAliveMs: 60000,
      final: false
    })
  })

  test('Counts down only what is left when the warning is already due', () => {
    const yar = fakeYar({ sessionExpiresAt: 1_000_000 })

    expect(timeoutState(yar, 1_000_000 - 20000)).toMatchObject({
      warningAfterMs: 0,
      expireAfterMs: 20000
    })
    expect(timeoutState(yar, 1_000_000 + 5000)).toMatchObject({
      warningAfterMs: 0,
      expireAfterMs: 0
    })
  })

  test('Has no timeout without a session', () => {
    expect(timeoutState(fakeYar())).toBeNull()
    expect(timeoutState(undefined)).toBeNull()
    expect(timeoutForPage(fakeYar({ sessionExpiresAt: 1 }))).toBeNull()
  })

  test('Gives a no-script refresh time equal to the time left, rounded up', () => {
    const page = timeoutForPage(
      fakeYar({
        user: { name: 'A' },
        sessionExpiresAt: Date.now() + 240000
      })
    )

    expect(page.noScriptRefreshSeconds).toBeGreaterThanOrEqual(239)
    expect(page.noScriptRefreshSeconds).toBeLessThanOrEqual(240)
  })

  test('Does not throw when the session is not available', () => {
    const broken = {
      get: () => {
        throw new TypeError('no store')
      }
    }

    expect(timeoutForPage(broken)).toBeNull()
  })

  test('Refuses a warning window of zero', () => {
    restore = setConfig({ 'session.timeoutWarning.windowMs': 0 })

    expect(sessionTimeoutProblem()).toContain('greater than 0')
  })

  test('A session is live only with a user and more than 5 seconds left', () => {
    const base = { user: { name: 'A' }, sessionExpiresAt: 100000 }

    expect(isSessionLive(fakeYar(base), 100000 - 5001)).toBe(true)
    expect(isSessionLive(fakeYar(base), 100000 - 5000)).toBe(false)
    expect(isSessionLive(fakeYar({ sessionExpiresAt: 100000 }), 1)).toBe(false)
  })

  test('Knows when a session has run out', () => {
    const yar = fakeYar({ sessionExpiresAt: 1000 })

    expect(hasSessionRunOut(yar, 999)).toBe(false)
    expect(hasSessionRunOut(yar, 1000)).toBe(true)
    expect(hasSessionRunOut(fakeYar(), 1000)).toBe(false)
  })

  test('Has session data only with a user or an end time', () => {
    expect(hasSessionData(fakeYar())).toBe(false)
    expect(hasSessionData(fakeYar({ user: {} }))).toBe(true)
    expect(hasSessionData(fakeYar({ sessionExpiresAt: 1 }))).toBe(true)
  })

  test('Activity pushes the end back, from a fresh start each time', () => {
    restore = setConfig({
      'session.cache.ttl': 600000,
      'session.cookie.ttl': 600000,
      'session.maxAgeMs': 3600000
    })
    const yar = fakeYar()
    startSession(yar, 1000)

    renewSession(yar, 400000)

    expect(yar.get('sessionStartedAt')).toBe(1000)
    expect(yar.get('sessionExpiresAt')).toBe(1000000)
  })

  test('The maximum age caps the end however active the user is', () => {
    restore = setConfig({
      'session.cache.ttl': 600000,
      'session.cookie.ttl': 600000,
      'session.maxAgeMs': 1000000
    })
    const yar = fakeYar()
    startSession(yar, 0)

    renewSession(yar, 700000)

    expect(yar.get('sessionExpiresAt')).toBe(1000000)
    expect(timeoutState(yar, 700000)).toEqual({
      warningAfterMs: 180000,
      expireAfterMs: 120000,
      keepAliveMs: 60000,
      final: true
    })
  })

  test('A session with no start time is not reported as final', () => {
    const yar = fakeYar({ sessionExpiresAt: 1_000_000 })

    expect(timeoutState(yar, 0).final).toBe(false)
  })

  test('The session is not final while the maximum age is further off', () => {
    restore = setConfig({
      'session.cache.ttl': 600000,
      'session.cookie.ttl': 600000,
      'session.maxAgeMs': 3600000
    })
    const yar = fakeYar()
    startSession(yar, 0)

    expect(timeoutState(yar, 0).final).toBe(false)
  })

  test('Refuses a maximum age shorter than the session length', () => {
    restore = setConfig({
      'session.cache.ttl': 600000,
      'session.cookie.ttl': 600000,
      'session.maxAgeMs': 300000
    })

    expect(sessionTimeoutProblem()).toContain('SESSION_MAX_AGE')
  })

  test('Keep-alive interval is half the time before the warning, at most a minute', () => {
    restore = setConfig({
      'session.cache.ttl': 240000,
      'session.cookie.ttl': 240000,
      'session.timeoutWarning.windowMs': 100000
    })
    const yar = fakeYar()
    startSession(yar, 0)
    expect(timeoutState(yar, 0).keepAliveMs).toBe(60000)

    restore()
    restore = setConfig({
      'session.cache.ttl': 220000,
      'session.cookie.ttl': 220000,
      'session.timeoutWarning.windowMs': 100000
    })
    expect(timeoutState(yar, 0).keepAliveMs).toBe(60000)

    restore()
    restore = setConfig({
      'session.cache.ttl': 202000,
      'session.cookie.ttl': 202000,
      'session.timeoutWarning.windowMs': 100000
    })
    expect(timeoutState(yar, 0).keepAliveMs).toBe(51000)
  })
})
