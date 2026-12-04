import { describe, expect, test } from 'vitest'

import {
  formatDuration,
  newlyReachedMilestone,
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
})
