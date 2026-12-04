import { config } from '#/config/config.js'

const EXPIRES_AT_KEY = 'sessionExpiresAt'

export function sessionLengthMs() {
  return Math.min(
    config.get('session.cache.ttl'),
    config.get('session.cookie.ttl')
  )
}

export function sessionTimeoutProblem() {
  const windowMs = config.get('session.timeoutWarning.windowMs')
  const lengthMs = sessionLengthMs()
  if (windowMs <= 0) {
    return 'SESSION_TIMEOUT_WARNING_WINDOW must be greater than 0'
  }
  return lengthMs < 2 * windowMs
    ? `SESSION_CACHE_TTL and SESSION_COOKIE_TTL must each be at least ${2 * windowMs} ms (twice SESSION_TIMEOUT_WARNING_WINDOW), so the user has at least one full warning window before it; the shorter is ${lengthMs} ms`
    : null
}

export function startSession(yar, now = Date.now()) {
  yar.set(EXPIRES_AT_KEY, now + sessionLengthMs())
}

function readSession(yar, key) {
  try {
    return yar?.get(key)
  } catch {
    return undefined
  }
}

export function timeoutState(yar, now = Date.now()) {
  const expiresAt = readSession(yar, EXPIRES_AT_KEY)
  if (!expiresAt) {
    return null
  }
  const remainingMs = Math.max(0, expiresAt - now)
  const windowMs = config.get('session.timeoutWarning.windowMs')
  const expireAfterMs = Math.min(windowMs, remainingMs)
  return {
    warningAfterMs: remainingMs - expireAfterMs,
    expireAfterMs
  }
}

export function timeoutForPage(yar) {
  if (!readSession(yar, 'user')) {
    return null
  }
  const state = timeoutState(yar)
  return (
    state && {
      ...state,
      extendUrl: '/session/extend',
      expiredUrl: '/session-expired'
    }
  )
}

const EXPIRED_GRACE_MS = 5000

export function isSessionLive(yar, now = Date.now()) {
  const expiresAt = readSession(yar, EXPIRES_AT_KEY)
  return Boolean(
    readSession(yar, 'user') && expiresAt && expiresAt - now > EXPIRED_GRACE_MS
  )
}

export function hasSessionRunOut(yar, now = Date.now()) {
  const expiresAt = readSession(yar, EXPIRES_AT_KEY)
  return Boolean(expiresAt) && expiresAt <= now
}

export function hasSessionData(yar) {
  return Boolean(readSession(yar, 'user') || readSession(yar, EXPIRES_AT_KEY))
}
