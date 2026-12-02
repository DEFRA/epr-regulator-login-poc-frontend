import { config } from '#/config/config.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

const publicPaths = new Set([
  '/',
  '/about',
  '/cookies',
  '/health',
  '/favicon.ico',
  '/signin-oidc',
  '/logout',
  '/signed-out'
])

function isPublicPath(path) {
  return publicPaths.has(path) || path.startsWith(`${config.get('assetPath')}/`)
}

export function hasRequiredRole(user) {
  const requiredRole = config.get('auth.entraId.requiredRole')
  return !requiredRole || Boolean(user?.roles?.includes(requiredRole))
}

function guard(request, h) {
  if (isPublicPath(request.path)) {
    return h.continue
  }

  const user = request.yar.get('user')
  if (!user) {
    return h.redirect('/signin-oidc').takeover()
  }

  if (!hasRequiredRole(user)) {
    return h
      .view('error/forbidden', {
        pageTitle: 'You do not have access',
        heading: statusCodes.forbidden,
        requiredRole: config.get('auth.entraId.requiredRole')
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
