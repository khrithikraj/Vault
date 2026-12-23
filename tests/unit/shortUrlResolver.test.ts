import { describe, expect, it, vi, beforeEach } from 'vitest'
import { CapacitorHttp } from '@capacitor/core'
import {
  isSupportedShortMapUrl,
  resolveShortMapUrl,
  validateRedirectUrlSecurity,
} from '../../src/lib/shortUrlResolver'

vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@capacitor/core')
  return {
    ...actual,
    Capacitor: {
      isNativePlatform: () => true,
    },
    CapacitorHttp: {
      get: vi.fn(),
    },
  }
})

describe('shortUrlResolver (Phase 4D Security & Resolution)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('validateRedirectUrlSecurity', () => {
    it('rejects non-HTTPS protocols', () => {
      const res = validateRedirectUrlSecurity('http://maps.app.goo.gl/xyz', { isOrigin: true })
      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.reason).toBe('invalid_protocol')
      }
    })

    it('rejects non-standard ports', () => {
      const res = validateRedirectUrlSecurity('https://maps.app.goo.gl:8080/xyz', { isOrigin: true })
      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.reason).toBe('invalid_port')
      }
    })

    it('rejects URLs with embedded credentials', () => {
      const res = validateRedirectUrlSecurity('https://user:pass@maps.app.goo.gl/xyz', { isOrigin: true })
      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.reason).toBe('credentials_present')
      }
    })

    it('rejects direct IPv4 literals (SSRF protection)', () => {
      const ips = [
        'https://127.0.0.1/maps',
        'https://192.168.1.1/maps',
        'https://10.0.0.1/maps',
        'https://169.254.169.254/latest/meta-data',
      ]
      for (const ip of ips) {
        const res = validateRedirectUrlSecurity(ip, { isOrigin: false })
        expect(res.valid).toBe(false)
        if (!res.valid) {
          expect(res.reason).toBe('ip_literal_forbidden')
        }
      }
    })

    it('rejects localhost and local domains (SSRF protection)', () => {
      const hosts = [
        'https://localhost/maps',
        'https://app.localhost/maps',
        'https://mydevice.local/maps',
      ]
      for (const host of hosts) {
        const res = validateRedirectUrlSecurity(host, { isOrigin: false })
        expect(res.valid).toBe(false)
        if (!res.valid) {
          expect(res.reason).toBe('ip_literal_forbidden')
        }
      }
    })

    it('rejects unauthorized origin shortener domains', () => {
      const unauthorized = [
        'https://bit.ly/12345',
        'https://tinyurl.com/abcdef',
        'https://t.co/xyz',
        'https://evil.com/maps.app.goo.gl',
      ]
      for (const url of unauthorized) {
        const res = validateRedirectUrlSecurity(url, { isOrigin: true })
        expect(res.valid).toBe(false)
        if (!res.valid) {
          expect(res.reason).toBe('unsupported_domain')
        }
      }
    })

    it('accepts exact allowed short origins', () => {
      expect(validateRedirectUrlSecurity('https://share.google/abcd', { isOrigin: true }).valid).toBe(true)
      expect(validateRedirectUrlSecurity('https://maps.app.goo.gl/xyz123', { isOrigin: true }).valid).toBe(true)
      expect(validateRedirectUrlSecurity('https://goo.gl/maps/abc', { isOrigin: true }).valid).toBe(true)
    })

    it('rejects non-maps goo.gl URLs as origin', () => {
      const res = validateRedirectUrlSecurity('https://goo.gl/search?q=test', { isOrigin: true })
      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.reason).toBe('unsupported_domain')
      }
    })

    it('rejects unauthorized redirect destinations', () => {
      const res = validateRedirectUrlSecurity('https://evil-phishing.com/maps', { isOrigin: false })
      expect(res.valid).toBe(false)
      if (!res.valid) {
        expect(res.reason).toBe('unsupported_domain')
      }
    })

    it('accepts allowed destination hosts during redirects', () => {
      const allowed = [
        'https://www.google.com/maps/@14.6548,77.5932,15z',
        'https://google.com/maps/place/Pista+House',
        'https://maps.google.com/?q=14.6548,77.5932',
        'https://www.google.co.in/maps/@12.9716,77.5946,14z',
      ]
      for (const url of allowed) {
        expect(validateRedirectUrlSecurity(url, { isOrigin: false }).valid).toBe(true)
      }
    })
  })

  describe('isSupportedShortMapUrl', () => {
    it('returns true for supported short links', () => {
      expect(isSupportedShortMapUrl('https://maps.app.goo.gl/7g8h9i')).toBe(true)
      expect(isSupportedShortMapUrl('https://share.google/share123')).toBe(true)
      expect(isSupportedShortMapUrl('https://goo.gl/maps/sample')).toBe(true)
    })

    it('returns false for full maps URLs and other links', () => {
      expect(isSupportedShortMapUrl('https://maps.google.com/?q=14,77')).toBe(false)
      expect(isSupportedShortMapUrl('https://www.google.com/maps/@14,77')).toBe(false)
      expect(isSupportedShortMapUrl('https://example.com')).toBe(false)
      expect(isSupportedShortMapUrl('14.6548, 77.5932')).toBe(false)
    })
  })

  describe('resolveShortMapUrl execution', () => {
    it('returns web_unsupported when not on native platform', async () => {
      const res = await resolveShortMapUrl('https://maps.app.goo.gl/abc', { isNative: false })
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.reason).toBe('web_unsupported')
        expect(res.message).toContain('browser')
      }
    })

    it('resolves on-device via 302 Location header to full Google Maps URL', async () => {
      vi.mocked(CapacitorHttp.get).mockResolvedValueOnce({
        status: 302,
        headers: {
          location: 'https://www.google.com/maps/place/Pista+House/@14.6548,77.5932,17z',
        },
        data: '',
        url: 'https://maps.app.goo.gl/abc',
      })

      const res = await resolveShortMapUrl('https://maps.app.goo.gl/abc', { isNative: true })
      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.coords.lat).toBe(14.6548)
        expect(res.coords.lng).toBe(77.5932)
        expect(res.provider).toBe('google')
      }
    })

    it('resolves when response URL contains extracted destination coordinates', async () => {
      vi.mocked(CapacitorHttp.get).mockResolvedValueOnce({
        status: 200,
        headers: {},
        data: '<html>...</html>',
        url: 'https://www.google.com/maps/@17.4401,78.3489,15z',
      })

      const res = await resolveShortMapUrl('https://share.google/xyz', { isNative: true })
      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.coords.lat).toBe(17.4401)
        expect(res.coords.lng).toBe(78.3489)
      }
    })

    it('resolves multi-hop redirects up to 5 hops safely', async () => {
      vi.mocked(CapacitorHttp.get)
        .mockResolvedValueOnce({
          status: 302,
          headers: { location: 'https://maps.app.goo.gl/hop2' },
          data: '',
          url: 'https://share.google/initial',
        })
        .mockResolvedValueOnce({
          status: 301,
          headers: { location: 'https://www.google.com/maps/place/Temple/@12.9752,77.6247,16z' },
          data: '',
          url: 'https://maps.app.goo.gl/hop2',
        })

      const res = await resolveShortMapUrl('https://share.google/initial', { isNative: true })
      expect(res.success).toBe(true)
      if (res.success) {
        expect(res.coords.lat).toBe(12.9752)
        expect(res.coords.lng).toBe(77.6247)
      }
      expect(CapacitorHttp.get).toHaveBeenCalledTimes(2)
    })

    it('detects and terminates redirect loops safely', async () => {
      vi.mocked(CapacitorHttp.get)
        .mockResolvedValueOnce({
          status: 302,
          headers: { location: 'https://maps.app.goo.gl/hopB' },
          data: '',
          url: 'https://maps.app.goo.gl/hopA',
        })
        .mockResolvedValueOnce({
          status: 302,
          headers: { location: 'https://maps.app.goo.gl/hopA' },
          data: '',
          url: 'https://maps.app.goo.gl/hopB',
        })

      const res = await resolveShortMapUrl('https://maps.app.goo.gl/hopA', { isNative: true })
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.reason).toBe('loop_detected')
      }
    })

    it('aborts when redirects exceed max 5 hops', async () => {
      vi.mocked(CapacitorHttp.get).mockImplementation(async (options) => {
        const u = options.url
        const hopNum = parseInt(u.slice(-1) || '0', 10) + 1
        return {
          status: 302,
          headers: { location: `https://maps.app.goo.gl/hop${hopNum}` },
          data: '',
          url: u,
        }
      })

      const res = await resolveShortMapUrl('https://maps.app.goo.gl/hop0', { isNative: true })
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.reason).toBe('excessive_redirects')
      }
    })

    it('handles network timeouts cleanly', async () => {
      vi.mocked(CapacitorHttp.get).mockRejectedValueOnce(new Error('Network request timed out'))

      const res = await resolveShortMapUrl('https://maps.app.goo.gl/abc', { isNative: true })
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.reason).toBe('timeout')
      }
    })

    it('handles unexpected network errors cleanly', async () => {
      vi.mocked(CapacitorHttp.get).mockRejectedValueOnce(new Error('Connection refused'))

      const res = await resolveShortMapUrl('https://maps.app.goo.gl/abc', { isNative: true })
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.reason).toBe('network_error')
      }
    })

    it('returns no_coordinates when expanded destination lacks coordinates', async () => {
      vi.mocked(CapacitorHttp.get).mockResolvedValueOnce({
        status: 200,
        headers: {},
        data: '<html>Landing page</html>',
        url: 'https://www.google.com/maps',
      })

      const res = await resolveShortMapUrl('https://maps.app.goo.gl/abc', { isNative: true })
      expect(res.success).toBe(false)
      if (!res.success) {
        expect(res.reason).toBe('no_coordinates')
      }
    })
  })
})

