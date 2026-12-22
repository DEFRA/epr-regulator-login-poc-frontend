import { userController } from './controller.js'

export const user = {
  plugin: {
    name: 'user',
    register(server) {
      server.route([{ method: 'GET', path: '/user', ...userController }])
    }
  }
}
