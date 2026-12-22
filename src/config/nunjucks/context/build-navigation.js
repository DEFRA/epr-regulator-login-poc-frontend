import { canOpen, isCurrent, pages } from '#/server/common/pages.js'

export function buildNavigation(request) {
  let user = null
  try {
    user = request?.yar?.get('user') ?? null
  } catch {
    // no session on requests that never matched a route, such as a 404
  }
  const links = pages
    .filter((page) => page.menu)
    .filter((page) => page.auth === false || (user && canOpen(user, page.href)))
    .map(({ text, href }) => ({
      text,
      href,
      current: isCurrent(request?.path, href)
    }))
  return user ? [...links, { text: 'Sign out', href: '/logout' }] : links
}
