import {
  hasSessionRunOut,
  renewSession
} from '#/server/common/helpers/session-timeout.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { canOpen, pageFor, rolesFor } from '#/server/common/pages.js'

export const RESUME_PARAM = 'resume'

function isResume(request) {
  return request.method === 'get' && request.query?.[RESUME_PARAM] === '1'
}

function guard(request, h) {
  const page = pageFor(request.path)
  if (page.auth === false) {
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

  if (page.renewSession !== false && !isResume(request)) {
    renewSession(request.yar)
    request.app.sessionRenewed = true
  }

  if (!canOpen(user, request.path)) {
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
