import {
  extendSessionController,
  sessionExpiredController
} from './controller.js'

export const sessionRoutes = {
  plugin: {
    name: 'session-routes',
    register(server) {
      server.route([
        { method: 'POST', path: '/session/extend', ...extendSessionController },
        { method: 'GET', path: '/session-expired', ...sessionExpiredController }
      ])
    }
  }
}
