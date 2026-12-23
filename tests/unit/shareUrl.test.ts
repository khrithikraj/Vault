import { describe, expect, it } from 'vitest'
import { buildShareUrl } from '../../src/lib/share'

describe('buildShareUrl', () => {
  it('creates a root-level public share route rather than inheriting the current path', () => {
    expect(buildShareUrl('token-123', 'https://vault-nu-tan.vercel.app')).toBe(
      'https://vault-nu-tan.vercel.app/s/token-123',
    )
  })

  it('encodes the token as a single URL path segment', () => {
    expect(buildShareUrl('token/value', 'https://vault-nu-tan.vercel.app')).toBe(
      'https://vault-nu-tan.vercel.app/s/token%2Fvalue',
    )
  })
})
