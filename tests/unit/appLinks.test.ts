import { describe, expect, it } from 'vitest'
import { parseSharedAppLink } from '../../src/lib/appLinks'

const canonical = 'https://vault-nu-tan.vercel.app'

describe('shared Android App Links', () => {
  it('accepts supported share routes from the canonical HTTPS origin', () => {
    expect(parseSharedAppLink(`${canonical}/s/0123456789abcdef0123456789abcdef`)).toEqual({
      token: '0123456789abcdef0123456789abcdef',
      path: '/s/0123456789abcdef0123456789abcdef',
      canonicalUrl: `${canonical}/s/0123456789abcdef0123456789abcdef`,
    })
  })

  it('accepts a configured future domain alias without accepting arbitrary hosts', () => {
    const aliases = new Set([canonical, 'https://vault.example'])
    expect(parseSharedAppLink('https://vault.example/s/share_token-123', aliases)?.token)
      .toBe('share_token-123')
    expect(parseSharedAppLink('https://attacker.example/s/share_token-123', aliases)).toBeNull()
  })

  it.each([
    'http://vault-nu-tan.vercel.app/s/token123',
    'https://vault-nu-tan.vercel.app.evil.test/s/token123',
    'https://user@vault-nu-tan.vercel.app/s/token123',
    'https://vault-nu-tan.vercel.app:8443/s/token123',
    'https://vault-nu-tan.vercel.app/s/token123?next=/',
    'https://vault-nu-tan.vercel.app/s/token123#fragment',
    'https://vault-nu-tan.vercel.app/account',
    'https://vault-nu-tan.vercel.app/s/%2Fprivate',
  ])('rejects unsafe or unsupported URL %s', (url) => {
    expect(parseSharedAppLink(url)).toBeNull()
  })
})
