import { config } from '#/config/config.js'

export const roleSettings = {
  user: 'auth.entraId.requiredRole',
  admin: 'auth.entraId.adminRole'
}

export const pages = [
  { href: '/', text: 'Home', auth: false, menu: true },
  { href: '/about', text: 'About', auth: false, menu: true },
  { href: '/cookies', auth: false },
  { href: '/health', auth: false },
  { href: '/favicon.ico', auth: false },
  { href: '/signin-oidc', auth: false },
  { href: '/logout', auth: false },
  { href: '/signed-out', auth: false },
  { href: '/session-expired', auth: false },
  { href: '/claims', text: 'My claims', roles: ['user', 'admin'], menu: true },
  {
    href: '/user',
    text: 'User page',
    roles: ['user'],
    menu: true,
    children: true
  },
  {
    href: '/admin',
    text: 'Admin page',
    roles: ['admin'],
    menu: true,
    children: true
  },
  { href: '/session/extend', roles: [], renewSession: false }
]

const anyOtherPage = { roles: ['user', 'admin'] }
const assetPage = { auth: false }

export function pageFor(path) {
  if (path.startsWith(`${config.get('assetPath')}/`)) {
    return assetPage
  }
  return (
    pages.find((page) => page.href === path) ??
    pages.find((page) => page.children && path.startsWith(`${page.href}/`)) ??
    anyOtherPage
  )
}

export function rolesFor(path) {
  const roles = (pageFor(path).roles ?? [])
    .map((key) => config.get(roleSettings[key]))
    .filter(Boolean)
  return [...new Set(roles)]
}

export function canOpen(user, path) {
  if (pageFor(path).auth === false) {
    return true
  }
  const roles = rolesFor(path)
  return roles.length === 0 || roles.some((role) => user?.roles?.includes(role))
}

export function isCurrent(path, href) {
  const page = pageFor(href)
  return path === href || Boolean(page.children && path?.startsWith(`${href}/`))
}
