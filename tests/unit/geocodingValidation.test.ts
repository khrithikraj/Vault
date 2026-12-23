import { describe, expect, it } from 'vitest'
import { validateGeocodingCandidate } from '../../src/lib/geocoding/accuracyValidator'
import type { GeocodingRawCandidate } from '../../src/lib/geocoding/types'

describe('validateGeocodingCandidate (Multi-Signal Accuracy Validator)', () => {
  const targetVenue = {
    title: 'Variar Bakery',
    address: '68, 12th Main Road, 2nd Block, Rajajinagar, Bengaluru, Karnataka 560010',
  }

  it('accepts exact venue match when amenity class matches title tokens with small bbox', () => {
    const candidate: GeocodingRawCandidate = {
      place_id: 12345,
      lat: 12.9912,
      lon: 77.5543,
      name: 'Variar Bakery',
      display_name: 'Variar Bakery, 12th Main Road, 2nd Block, Rajajinagar, Bengaluru, 560010, India',
      class: 'shop',
      type: 'bakery',
      place_rank: 30,
      boundingbox: ['12.9910', '12.9914', '77.5541', '77.5545'], // ~50m bbox
    }

    const result = validateGeocodingCandidate(candidate, targetVenue)
    expect(result.accepted).toBe(true)
    if (result.accepted) {
      expect(result.accuracy).toBe('exact')
      expect(result.lat).toBe(12.9912)
      expect(result.lng).toBe(77.5543)
      expect(result.confidence).toBeGreaterThanOrEqual(0.7)
    }
  })

  it('classifies street-level match when street/building matches address but venue name does not match', () => {
    const candidate: GeocodingRawCandidate = {
      place_id: 67890,
      lat: 12.9915,
      lon: 77.5540,
      display_name: '12th Main Road, Rajajinagar 2nd Block, Bengaluru, 560010, Karnataka, India',
      class: 'highway',
      type: 'residential',
      place_rank: 26,
      boundingbox: ['12.9900', '12.9930', '77.5530', '77.5550'], // ~400m
    }

    const result = validateGeocodingCandidate(candidate, targetVenue)
    expect(result.accepted).toBe(true)
    if (result.accepted) {
      expect(result.accuracy).toBe('street')
    }
  })

  it('classifies locality match when only suburb/neighborhood matches target pin code/locality', () => {
    const candidate: GeocodingRawCandidate = {
      place_id: 11111,
      lat: 12.9900,
      lon: 77.5520,
      name: 'Rajajinagar',
      display_name: 'Rajajinagar, Bengaluru, Bengaluru Urban, Karnataka, 560010, India',
      class: 'place',
      type: 'suburb',
      place_rank: 18,
      boundingbox: ['12.9800', '13.0000', '77.5400', '77.5600'], // ~3km
    }

    const result = validateGeocodingCandidate(candidate, targetVenue)
    expect(result.accepted).toBe(true)
    if (result.accepted) {
      expect(result.accuracy).toBe('locality')
      expect(result.reason).toContain('Locality')
    }
  })

  it('strictly rejects broad city-level centroid (place_rank < 16 or type="city")', () => {
    const cityCandidate: GeocodingRawCandidate = {
      place_id: 99999,
      lat: 12.9716,
      lon: 77.5946,
      name: 'Bengaluru',
      display_name: 'Bengaluru, Bengaluru Urban, Karnataka, India',
      class: 'place',
      type: 'city',
      place_rank: 16,
      boundingbox: ['12.8340', '13.1436', '77.4601', '77.7840'], // ~40km city boundary
    }

    const result = validateGeocodingCandidate(cityCandidate, targetVenue)
    expect(result.accepted).toBe(false)
    if (!result.accepted) {
      expect(result.reason).toBe('coarse_centroid')
    }
  })

  it('strictly rejects administrative state or country centroids', () => {
    const stateCandidate: GeocodingRawCandidate = {
      lat: 15.3173,
      lon: 75.7139,
      display_name: 'Karnataka, India',
      class: 'boundary',
      type: 'administrative',
      place_rank: 8,
      boundingbox: ['11.5945', '18.4767', '74.0543', '78.5880'],
    }

    const result = validateGeocodingCandidate(stateCandidate, targetVenue)
    expect(result.accepted).toBe(false)
    if (!result.accepted) {
      expect(result.reason).toBe('coarse_centroid')
    }
  })

  it('rejects candidate when bounding box exceeds 8km locality threshold', () => {
    const wideCandidate: GeocodingRawCandidate = {
      lat: 12.9900,
      lon: 77.5520,
      display_name: 'Greater Rajajinagar Zone, Bengaluru, 560010, India',
      class: 'place',
      type: 'suburb',
      place_rank: 17,
      boundingbox: ['12.9000', '13.0500', '77.4500', '77.6500'], // ~25km diagonal
    }

    const result = validateGeocodingCandidate(wideCandidate, targetVenue)
    expect(result.accepted).toBe(false)
    if (!result.accepted) {
      expect(result.reason).toBe('out_of_bounds')
    }
  })

  it('rejects invalid or out of range coordinates', () => {
    const invalidCandidate: GeocodingRawCandidate = {
      lat: 95.0, // Invalid latitude (> 90)
      lon: 77.55,
      display_name: 'Invalid place',
      class: 'shop',
      type: 'bakery',
    }

    const result = validateGeocodingCandidate(invalidCandidate, targetVenue)
    expect(result.accepted).toBe(false)
    if (!result.accepted) {
      expect(result.reason).toBe('invalid_coordinates')
    }
  })
})

