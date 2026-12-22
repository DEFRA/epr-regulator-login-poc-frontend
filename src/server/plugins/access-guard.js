import { config } from '#/config/config.js'
import {
  hasSessionRunOut,
  renewSession
} from '#/server/common/helpers/session-timeout.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

const publicPaths = new Set([
  '/',
  '/about',
  '/cookies',
  '/health',
  '/favicon.ico',
  '/signin-oidc',
  '/logout',
  '/signed-out',
  '/session-expired'
])

const signedInOnlyPaths = new Set(['/session/extend'])

export const RESUME_PARAM = 'resume'

function isResume(request) {
  return request.method === 'get' && request.query?.[RESUME_PARAM] === '1'
}

function isPublicPath(path) {
  return publicPaths.has(path) || path.startsWith(`${config.get('assetPath')}/`)
}

function isUnder(path, prefix) {
  return path === prefix || path.startsWith(`${prefix}/`)
}

export function rolesFor(path) {
  const userRole = config.get('auth.entraId.requiredRole')
  const adminRole = config.get('auth.entraId.adminRole')
  if (isUnder(path, '/admin')) {
    return [adminRole].filter(Boolean)
  }
  if (isUnder(path, '/user')) {
    return [userRole].filter(Boolean)
  }
  return [userRole, adminRole].filter(Boolean)
}

export function canOpen(user, path) {
  const roles = rolesFor(path)
  return roles.length === 0 || roles.some((role) => user?.roles?.includes(role))
}

function guard(request, h) {
  if (isPublicPath(request.path)) {
    return h.continue
  }

  if (hasSessionRunOut(request.yar)) {
    request.yar.reset()
    return h.redirect('/signin-oidc').takeover()
  }

  const user = request.yar.get('user')
  if (!user) {
    return h.redirect('/signin-oidc').takeover()
  }

  if (!signedInOnlyPaths.has(request.path) && !isResume(request)) {
    renewSession(request.yar)
    request.app.sessionRenewed = true
  }

  if (!canOpen(user, request.path) && !signedInOnlyPaths.has(request.path)) {
    return h
      .view('error/forbidden', {
        pageTitle: 'You do not have access',
        heading: statusCodes.forbidden,
        requiredRoles: rolesFor(request.path)
      })
      .code(statusCodes.forbidden)
      .takeover()
  }

  return h.continue
}

export const accessGuard = {
  plugin: {
    name: 'access-guard',
    register(server) {
      server.ext('onPreHandler', guard)
    }
  }
}
