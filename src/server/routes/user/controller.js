import { rolesFor } from '#/server/common/pages.js'

export const userController = {
  handler(request, h) {
    const user = request.yar.get('user')
    return h.view('user/index', {
      pageTitle: 'User page',
      heading: 'User page',
      pageRoles: rolesFor('/user'),
      userName: user?.name,
      roles: user?.roles ?? []
    })
  }
}
