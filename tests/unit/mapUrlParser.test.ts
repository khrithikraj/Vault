import { describe, expect, it } from 'vitest'
import { parseCoordinatePair, parseMapUrl } from '../../src/lib/mapUrlParser'

describe('mapUrlParser', () => {
  describe('Google Maps formats', () => {
    it('extracts coordinates from @lat,lng path', () => {
      const url = 'https://www.google.com/maps/@17.4401,78.3489,17z'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4401)
        expect(result.coords.lng).toBe(78.3489)
        expect(result.provider).toBe('google')
      }
    })

    it('extracts coordinates from place link with @lat,lng and zoom', () => {
      const url = 'https://google.com/maps/place/Cafe+Niloufer/@17.4018,78.4812,15z/data=!4m2!3m1'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4018)
        expect(result.coords.lng).toBe(78.4812)
        expect(result.provider).toBe('google')
      }
    })

    it('extracts coordinates from !3dlat!4dlng data payload', () => {
      const url =
        'https://www.google.com/maps/place/Taj+Mahal/data=!3m1!4b1!4m6!3m5!1s0x39747121d702ff6d:0xdd2ae4803f767dde!8m2!3d27.1751!4d78.0421'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(27.1751)
        expect(result.coords.lng).toBe(78.0421)
        expect(result.provider).toBe('google')
      }
    })

    it('prefers selected place coordinates over the map viewport', () => {
      const url =
        'https://www.google.com/maps/place/Cafe/@17.4018,78.4812,15z/data=!4m2!3m1!1s0x!8m2!3d17.3900!4d78.4900'
      const result = parseMapUrl(url)

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.39)
        expect(result.coords.lng).toBe(78.49)
        expect(result.provider).toBe('google')
      }
    })

    it('prefers explicit destination query coordinates over viewport coordinates', () => {
      const url = 'https://www.google.com/maps/@17.4018,78.4812,15z?api=1&query=17.3900,78.4900'
      const result = parseMapUrl(url)

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords).toEqual({ lat: 17.39, lng: 78.49 })
      }
    })

    it('rejects conflicting place-pin coordinate pairs instead of guessing', () => {
      const url =
        'https://www.google.com/maps/place/Cafe/data=!3d17.3900!4d78.4900!3d17.4018!4d78.4812'
      const result = parseMapUrl(url)

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('no_coordinates')
        expect(result.message).toContain('conflicting place pins')
      }
    })

    it('accepts duplicate place-pin coordinates with equivalent numeric formatting', () => {
      const url =
        'https://www.google.com/maps/place/Cafe/data=!3d17.3900!4d78.4900!3d17.39!4d78.49'
      const result = parseMapUrl(url)

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords).toEqual({ lat: 17.39, lng: 78.49 })
      }
    })

    it('extracts coordinates from ?q=lat,lng query parameter', () => {
      const url = 'https://maps.google.com/?q=17.4401,78.3489'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4401)
        expect(result.coords.lng).toBe(78.3489)
        expect(result.provider).toBe('google')
      }
    })

    it('extracts coordinates from ?query=lat,lng parameter', () => {
      const url = 'https://www.google.com/maps/search/?api=1&query=12.9716,77.5946'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(12.9716)
        expect(result.coords.lng).toBe(77.5946)
        expect(result.provider).toBe('google')
      }
    })

    it('handles loc: prefix in Google query parameter', () => {
      const url = 'https://maps.google.com/?q=loc:17.3850,78.4867'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.385)
        expect(result.coords.lng).toBe(78.4867)
      }
    })

    it('handles negative coordinates (Southern/Western hemispheres)', () => {
      const url = 'https://www.google.com/maps/@-33.8688,151.2093,14z'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(-33.8688)
        expect(result.coords.lng).toBe(151.2093)
      }
    })
  })

  describe('Apple Maps formats', () => {
    it('extracts coordinates from ?ll parameter', () => {
      const url = 'https://maps.apple.com/?ll=17.4401,78.3489'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4401)
        expect(result.coords.lng).toBe(78.3489)
        expect(result.provider).toBe('apple')
      }
    })

    it('extracts coordinates from ?sll parameter', () => {
      const url = 'https://maps.apple.com/?q=Cafe&sll=17.4018,78.4812'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4018)
        expect(result.coords.lng).toBe(78.4812)
        expect(result.provider).toBe('apple')
      }
    })

    it('extracts coordinates from Apple Maps query pair', () => {
      const url = 'https://maps.apple.com/?q=17.4401,78.3489'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4401)
        expect(result.coords.lng).toBe(78.3489)
        expect(result.provider).toBe('apple')
      }
    })
  })

  describe('OpenStreetMap formats', () => {
    it('extracts coordinates from #map=zoom/lat/lng fragment', () => {
      const url = 'https://www.openstreetmap.org/#map=16/17.4401/78.3489'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4401)
        expect(result.coords.lng).toBe(78.3489)
        expect(result.provider).toBe('osm')
      }
    })

    it('extracts coordinates from ?mlat and ?mlon marker params', () => {
      const url = 'https://www.openstreetmap.org/?mlat=17.4018&mlon=78.4812#map=15/17.4018/78.4812'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4018)
        expect(result.coords.lng).toBe(78.4812)
        expect(result.provider).toBe('osm')
      }
    })

    it('extracts coordinates from ?lat and ?lon params', () => {
      const url = 'https://www.openstreetmap.org/search?lat=12.9716&lon=77.5946'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(12.9716)
        expect(result.coords.lng).toBe(77.5946)
        expect(result.provider).toBe('osm')
      }
    })
  })

  describe('Shortened URLs and edge cases', () => {
    it('detects shortened URLs without coordinates and returns helpful guidance', () => {
      const url = 'https://maps.app.goo.gl/3k7vQ8P9xR2'
      const result = parseMapUrl(url)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('no_coordinates')
        expect(result.isShortUrl).toBe(true)
        expect(result.message).toContain('shortened map link')
      }
    })

    it('handles goo.gl/maps short links', () => {
      const url = 'https://goo.gl/maps/abc123XYZ'
      const result = parseMapUrl(url)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.isShortUrl).toBe(true)
      }
    })

    it('handles URLs without protocol by assuming https://', () => {
      const url = 'maps.google.com/?q=17.4401,78.3489'
      const result = parseMapUrl(url)
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4401)
        expect(result.coords.lng).toBe(78.3489)
      }
    })

    it('rejects completely invalid URLs', () => {
      const result = parseMapUrl('not a url at all :: //')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('invalid_url')
      }
    })

    it('rejects empty or whitespace strings', () => {
      const result = parseMapUrl('   ')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('invalid_url')
      }
    })

    it('rejects out-of-range latitude in URL', () => {
      const url = 'https://maps.google.com/?q=95.1234,78.3489'
      const result = parseMapUrl(url)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('out_of_range')
        expect(result.message).toContain('out of valid geographic range')
      }
    })

    it('rejects out-of-range longitude in URL', () => {
      const url = 'https://maps.google.com/?q=17.4401,195.3489'
      const result = parseMapUrl(url)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('out_of_range')
      }
    })

    it('does not confuse unrelated numbers in URLs as coordinates', () => {
      const url = 'https://example.com/photos/12345/view/67890?size=1024'
      const result = parseMapUrl(url)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('no_coordinates')
      }
    })

    it('does not confuse text query search in Google Maps as coordinates', () => {
      const url = 'https://www.google.com/maps/search/Niloufer+Cafe+Hyderabad'
      const result = parseMapUrl(url)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('no_coordinates')
      }
    })
  })

  describe('Direct coordinate pair input (Phase 4D)', () => {
    it('parses valid lat, lng coordinate pairs directly', () => {
      const pair = parseCoordinatePair('14.6548, 77.5932')
      expect(pair).not.toBeNull()
      expect(pair?.lat).toBe(14.6548)
      expect(pair?.lng).toBe(77.5932)
    })

    it('parses coordinate pair with negative and float values', () => {
      const pair = parseCoordinatePair('  -33.8688 , 151.2093 ')
      expect(pair).not.toBeNull()
      expect(pair?.lat).toBe(-33.8688)
      expect(pair?.lng).toBe(151.2093)
    })

    it('rejects coordinate pair with invalid latitude/longitude', () => {
      expect(parseCoordinatePair('95.0, 77.0')).toBeNull()
      expect(parseCoordinatePair('14.0, 200.0')).toBeNull()
      expect(parseCoordinatePair('abc, def')).toBeNull()
    })

    it('allows parseMapUrl to parse coordinate pairs directly with provider generic', () => {
      const result = parseMapUrl('17.4401, 78.3489')
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4401)
        expect(result.coords.lng).toBe(78.3489)
        expect(result.provider).toBe('generic')
      }
    })
  })

  describe('Google Maps short URL detection (Phase 4D)', () => {
    it('identifies share.google short links as requiring resolution', () => {
      const result = parseMapUrl('https://share.google/ab12cd')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('no_coordinates')
        expect(result.isShortUrl).toBe(true)
        expect(result.message).toContain('shortened map link')
      }
    })

    it('identifies maps.app.goo.gl short links as requiring resolution', () => {
      const result = parseMapUrl('https://maps.app.goo.gl/9ABCxyz')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.reason).toBe('no_coordinates')
        expect(result.isShortUrl).toBe(true)
        expect(result.message).toContain('shortened map link')
      }
    })
  })
})

