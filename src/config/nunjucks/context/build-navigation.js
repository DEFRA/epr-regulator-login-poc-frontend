import { canOpen } from '#/server/plugins/access-guard.js'

const roleLinks = [
  { text: 'My claims', href: '/claims' },
  { text: 'User page', href: '/user' },
  { text: 'Admin page', href: '/admin' }
]

export function buildNavigation(request) {
  let user = null
  try {
    user = request?.yar?.get('user') ?? null
  } catch {
    // no session on requests that never matched a route, such as a 404
  }
  return [
    { text: 'Home', href: '/', current: request?.path === '/' },
    { text: 'About', href: '/about', current: request?.path === '/about' },
    ...(user
      ? [
          ...roleLinks
            .filter(({ href }) => canOpen(user, href))
            .map((link) => ({ ...link, current: request?.path === link.href })),
          { text: 'Sign out', href: '/logout' }
        ]
      : [])
  ]
}
