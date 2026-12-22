import { rolesFor } from '#/server/common/pages.js'

export const adminController = {
  handler(request, h) {
    const user = request.yar.get('user')
    return h.view('admin/index', {
      pageTitle: 'Admin page',
      heading: 'Admin page',
      pageRoles: rolesFor('/admin'),
      userName: user?.name,
      roles: user?.roles ?? []
    })
  }
}
