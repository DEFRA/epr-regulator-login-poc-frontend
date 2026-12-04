import { describe, expect, test } from 'vitest'

import {
  formatDuration,
  isNavigationTarget,
  newlyReachedMilestone,
  shouldKeepAlive,
  toSafeRelativeUrl
} from './session-timeout.js'

describe('#sessionTimeout client', () => {
  test.each([
    [120, '2 minutes'],
    [90, '1 minute 30 seconds'],
    [45, '45 seconds'],
    [1, '1 second']
  ])('Formats %i seconds as %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected)
  })

  test('Only accepts same-site relative paths', () => {
    expect(toSafeRelativeUrl('/session/extend')).toBe('/session/extend')
    expect(toSafeRelativeUrl('//evil.example')).toBeNull()
    expect(toSafeRelativeUrl('https://evil.example')).toBeNull()
    expect(toSafeRelativeUrl('/\\evil.example')).toBeNull()
    expect(toSafeRelativeUrl(undefined)).toBeNull()
  })

  test('Announces each milestone once, even when a tick skips past it', () => {
    const announced = new Set()

    expect(newlyReachedMilestone(90, announced)).toBe(false)
    expect(newlyReachedMilestone(59, announced)).toBe(true)
    expect(newlyReachedMilestone(58, announced)).toBe(false)
    expect(newlyReachedMilestone(9, announced)).toBe(true)
    expect(newlyReachedMilestone(8, announced)).toBe(false)
  })

  describe('keep-alive on activity', () => {
    const base = {
      now: 100000,
      lastContact: 30000,
      intervalMs: 60000,
      warningShown: false,
      extending: false,
      final: false
    }

    test('Sends one once the interval has passed', () => {
      expect(shouldKeepAlive(base)).toBe(true)
      expect(shouldKeepAlive({ ...base, now: 89999 })).toBe(false)
    })

    test.each(['warningShown', 'extending', 'final'])(
      'Does not send while %s',
      (flag) => {
        expect(shouldKeepAlive({ ...base, [flag]: true })).toBe(false)
      }
    )
  })

  describe('navigation clicks', () => {
    const inside = (selectorMatches) => ({
      closest: (selector) => (selectorMatches ? { selector } : null)
    })

    test('A click on a link, form or submit button is about to navigate', () => {
      expect(isNavigationTarget(inside(true))).toBe(true)
    })

    test('Other targets count as activity', () => {
      expect(isNavigationTarget(inside(false))).toBe(false)
      expect(isNavigationTarget(undefined)).toBe(false)
      expect(isNavigationTarget({})).toBe(false)
    })
  })
})
