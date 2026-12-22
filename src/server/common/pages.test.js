import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import {
  canOpen,
  isCurrent,
  pageFor,
  pages,
  roleSettings,
  rolesFor
} from './pages.js'
import { setConfig } from '#/test-helpers/entra.js'

describe('#pages', () => {
  let restore

  beforeEach(() => {
    restore = setConfig({
      'auth.entraId.requiredRole': 'Platform.Demo.User',
      'auth.entraId.adminRole': 'Platform.Demo.Admin'
    })
  })

  afterEach(() => {
    restore()
  })

  test('Lists each path once', () => {
    const hrefs = pages.map(({ href }) => href)

    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  test('Gives every menu page a text', () => {
    expect(pages.filter((page) => page.menu && !page.text)).toEqual([])
  })

  test.each([
    ['/', undefined],
    ['/claims', ['Platform.Demo.User', 'Platform.Demo.Admin']],
    ['/user', ['Platform.Demo.User']],
    ['/user/1', ['Platform.Demo.User']],
    ['/admin', ['Platform.Demo.Admin']],
    ['/admin/reports', ['Platform.Demo.Admin']],
    ['/session/extend', []],
    ['/session/extend/x', ['Platform.Demo.User', 'Platform.Demo.Admin']],
    ['/not-listed', ['Platform.Demo.User', 'Platform.Demo.Admin']]
  ])('Needs the right roles on %s', (path, roles) => {
    if (roles === undefined) {
      expect(pageFor(path).auth).toBe(false)
    } else {
      expect(rolesFor(path)).toEqual(roles)
    }
  })

  test('Has exactly the public pages', () => {
    expect(
      pages.filter((page) => page.auth === false).map(({ href }) => href)
    ).toEqual([
      '/',
      '/about',
      '/cookies',
      '/health',
      '/favicon.ico',
      '/signin-oidc',
      '/logout',
      '/signed-out',
      '/session-expired'
    ])
  })

  test.each(['/about/x', '/signed-out/x', '/logoutx'])(
    'Does not treat %s as public',
    (path) => {
      expect(pageFor(path).auth).not.toBe(false)
    }
  )

  test('Uses only known role keys', () => {
    const keys = pages.flatMap((page) => page.roles ?? [])

    expect(keys.filter((key) => !(key in roleSettings))).toEqual([])
  })

  test('Does not renew the session on /session/extend only', () => {
    expect(pageFor('/session/extend').renewSession).toBe(false)
    expect(pageFor('/session/extend/x').renewSession).not.toBe(false)
    expect(pageFor('/claims').renewSession).not.toBe(false)
  })

  test('Lists a role once when both settings hold the same value', () => {
    const reset = setConfig({ 'auth.entraId.adminRole': 'Platform.Demo.User' })
    try {
      expect(rolesFor('/claims')).toEqual(['Platform.Demo.User'])
    } finally {
      reset()
    }
  })

  test.each([
    ['/user/1', '/user', true],
    ['/claims/x', '/claims', false],
    ['/users', '/user', false],
    ['/about/x', '/about', false],
    [undefined, '/user', false]
  ])('isCurrent(%s, %s) is %s', (path, href, expected) => {
    expect(isCurrent(path, href)).toBe(expected)
  })

  test('Treats assets as public', () => {
    expect(pageFor('/public/application.js').auth).toBe(false)
  })

  test('Lets any signed-in user open a page with no roles', () => {
    expect(canOpen({ roles: [] }, '/session/extend')).toBe(true)
  })
})
