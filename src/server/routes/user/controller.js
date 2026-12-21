import { config } from '#/config/config.js'

export const userController = {
  handler(request, h) {
    const user = request.yar.get('user')
    return h.view('user/index', {
      pageTitle: 'User page',
      heading: 'User page',
      userRole: config.get('auth.entraId.requiredRole'),
      userName: user?.name,
      roles: user?.roles ?? []
    })
  }
}
