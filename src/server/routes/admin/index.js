import { adminController } from './controller.js'

export const admin = {
  plugin: {
    name: 'admin',
    register(server) {
      server.route([{ method: 'GET', path: '/admin', ...adminController }])
    }
  }
}
