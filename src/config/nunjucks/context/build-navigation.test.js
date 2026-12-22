import { buildNavigation } from './build-navigation.js'
import { setConfig } from '#/test-helpers/entra.js'

function mockRequest(options) {
  return { ...options }
}

describe('#buildNavigation', () => {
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

  test('Should provide expected navigation details', () => {
    expect(
      buildNavigation(mockRequest({ path: '/non-existent-path' }))
    ).toEqual([
      {
        current: false,
        text: 'Home',
        href: '/'
      },
      {
        current: false,
        text: 'About',
        href: '/about'
      }
    ])
  })

  test('Should provide expected highlighted navigation details', () => {
    expect(buildNavigation(mockRequest({ path: '/' }))).toEqual([
      {
        current: true,
        text: 'Home',
        href: '/'
      },
      {
        current: false,
        text: 'About',
        href: '/about'
      }
    ])
  })

  test.each([
    [['Platform.Demo.User'], ['My claims', 'User page']],
    [['Platform.Demo.Admin'], ['My claims', 'Admin page']],
    [
      ['Platform.Demo.User', 'Platform.Demo.Admin'],
      ['My claims', 'User page', 'Admin page']
    ],
    [[], []]
  ])(
    'Shows a signed-in user with roles %j only the links %j and Sign out',
    (roles, links) => {
      const request = mockRequest({
        path: '/claims',
        yar: { get: () => ({ name: 'Test User', roles }) }
      })

      expect(buildNavigation(request).map(({ text }) => text)).toEqual([
        'Home',
        'About',
        ...links,
        'Sign out'
      ])
    }
  )

  test('Marks the current page', () => {
    const request = mockRequest({
      path: '/user',
      yar: { get: () => ({ roles: ['Platform.Demo.User'] }) }
    })

    expect(buildNavigation(request)).toContainEqual({
      text: 'User page',
      href: '/user',
      current: true
    })
  })

  test('Shows the admin page to everyone signed in when ENTRA_ID_ADMIN_ROLE is empty', () => {
    const reset = setConfig({ 'auth.entraId.adminRole': '' })
    try {
      const request = mockRequest({
        path: '/',
        yar: { get: () => ({ roles: [] }) }
      })

      expect(buildNavigation(request).map(({ text }) => text)).toEqual([
        'Home',
        'About',
        'Admin page',
        'Sign out'
      ])
    } finally {
      reset()
    }
  })

  test('Marks the role page current on a page under it', () => {
    const request = mockRequest({
      path: '/user/1',
      yar: { get: () => ({ roles: ['Platform.Demo.User'] }) }
    })

    expect(buildNavigation(request)).toContainEqual({
      text: 'User page',
      href: '/user',
      current: true
    })
  })

  test('Should not show the signed-in links when there is no session', () => {
    const request = mockRequest({
      path: '/',
      yar: {
        get: () => {
          throw new Error('no session')
        }
      }
    })

    expect(buildNavigation(request).map(({ text }) => text)).toEqual([
      'Home',
      'About'
    ])
  })
})
