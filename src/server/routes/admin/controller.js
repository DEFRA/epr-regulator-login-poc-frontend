import { config } from '#/config/config.js'

export const adminController = {
  handler(request, h) {
    const user = request.yar.get('user')
    return h.view('admin/index', {
      pageTitle: 'Admin page',
      heading: 'Admin page',
      adminRole: config.get('auth.entraId.adminRole'),
      userName: user?.name,
      roles: user?.roles ?? []
    })
  }
}
