import { config } from '#/config/config.js'

const EXPIRES_AT_KEY = 'sessionExpiresAt'
const STARTED_AT_KEY = 'sessionStartedAt'
const MAX_KEEP_ALIVE_MS = 60000
const MIN_KEEP_ALIVE_MS = 1000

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
  const maxAgeMs = config.get('session.maxAgeMs')
  if (maxAgeMs < lengthMs) {
    return `SESSION_MAX_AGE (${maxAgeMs} ms) must be at least the session length (${lengthMs} ms)`
  }
  return lengthMs < 2 * windowMs
    ? `SESSION_CACHE_TTL and SESSION_COOKIE_TTL must each be at least ${2 * windowMs} ms (twice SESSION_TIMEOUT_WARNING_WINDOW), so the user has at least one full warning window before it; the shorter is ${lengthMs} ms`
    : null
}

function writeEnd(yar, now, startedAt) {
  yar.set(STARTED_AT_KEY, startedAt)
  yar.set(
    EXPIRES_AT_KEY,
    Math.min(
      now + sessionLengthMs(),
      startedAt + config.get('session.maxAgeMs')
    )
  )
}

export function startSession(yar, now = Date.now()) {
  writeEnd(yar, now, now)
}

export function renewSession(yar, now = Date.now()) {
  writeEnd(yar, now, yar.get(STARTED_AT_KEY) ?? now)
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
  const startedAt = readSession(yar, STARTED_AT_KEY)
  const idleMs = Math.max(0, sessionLengthMs() - windowMs)
  return {
    warningAfterMs: remainingMs - expireAfterMs,
    expireAfterMs,
    keepAliveMs: Math.min(
      MAX_KEEP_ALIVE_MS,
      Math.max(MIN_KEEP_ALIVE_MS, Math.floor(idleMs / 2))
    ),
    final:
      startedAt != null &&
      expiresAt >= startedAt + config.get('session.maxAgeMs')
  }
}

export function timeoutForPage(yar, renewed = false) {
  if (!readSession(yar, 'user')) {
    return null
  }
  const state = timeoutState(yar)
  return (
    state && {
      ...state,
      renewed,
      noScriptRefreshSeconds: Math.ceil(
        (state.warningAfterMs + state.expireAfterMs) / 1000
      ),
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
