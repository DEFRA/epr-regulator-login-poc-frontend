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

const adminPaths = new Set(['/admin'])

export function requiredRoleFor(path) {
  return adminPaths.has(path)
    ? config.get('auth.entraId.adminRole')
    : config.get('auth.entraId.requiredRole')
}

export function hasRequiredRole(user, requiredRole) {
  return !requiredRole || Boolean(user?.roles?.includes(requiredRole))
}

export function landingPathFor(user) {
  const claimsRole = requiredRoleFor('/claims')
  const adminRole = requiredRoleFor('/admin')
  if (hasRequiredRole(user, claimsRole) || !adminRole) {
    return '/claims'
  }
  return hasRequiredRole(user, adminRole) ? '/admin' : '/claims'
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

  const requiredRole = requiredRoleFor(request.path)
  if (
    !hasRequiredRole(user, requiredRole) &&
    !signedInOnlyPaths.has(request.path)
  ) {
    return h
      .view('error/forbidden', {
        pageTitle: 'You do not have access',
        heading: statusCodes.forbidden,
        requiredRole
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
