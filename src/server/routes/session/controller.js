import { RESUME_PARAM, landingPathFor } from '#/server/plugins/access-guard.js'
import {
  hasSessionData,
  isSessionLive,
  renewSession,
  timeoutState
} from '#/server/common/helpers/session-timeout.js'

export const extendSessionController = {
  handler(request, h) {
    const now = Date.now()
    renewSession(request.yar, now)
    return h.response(timeoutState(request.yar, now))
  }
}

export const sessionExpiredController = {
  handler(request, h) {
    if (isSessionLive(request.yar)) {
      return h.redirect(
        `${landingPathFor(request.yar.get('user'))}?${RESUME_PARAM}=1`
      )
    }
    if (hasSessionData(request.yar)) {
      request.yar.reset()
    }
    return h
      .view('session/expired', {
        pageTitle: 'Your session has ended',
        heading: 'Your session has ended'
      })
      .header('cache-control', 'no-store')
  }
}
