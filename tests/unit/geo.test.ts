import { describe, expect, it } from 'vitest'
import type { VaultCoords, VaultItem } from '../../src/types/app'
import {
  COORDS_KEY,
  areCoordsFresh,
  createVaultCoords,
  getBranchCoords,
  getItemAddress,
  getItemCoords,
  googleMapsDirectionsUrl,
  haversineDistanceKm,
  invalidateItemCoordsIfStale,
  isValidCoordinatePair,
  isValidCoords,
  isValidLatitude,
  isValidLongitude,
  isValidProvenance,
  normalizeAddress,
  parseCoords,
  withBranchCoords,
  withItemCoords,
  withoutItemCoords,
} from '../../src/lib/geo'

function makeItem(metadata: Record<string, unknown> = {}): VaultItem {
  return {
    id: 'item-1',
    user_id: 'user-1',
    category_id: 'cat-1',
    title: 'Cafe Niloufer',
    notes: 'Famous chai and bun maska',
    image_url: null,
    source_url: null,
    tags: ['chai', 'breakfast'],
    status: 'saved',
    metadata,
    is_favorite: false,
    created_at: '2026-09-01T10:00:00.000Z',
    updated_at: '2026-09-01T10:00:00.000Z',
    deleted_at: null,
  }
}

describe('geo - coordinate validation', () => {
  it('validates latitude boundaries strictly', () => {
    expect(isValidLatitude(0)).toBe(true)
    expect(isValidLatitude(90)).toBe(true)
    expect(isValidLatitude(-90)).toBe(true)
    expect(isValidLatitude(17.44)).toBe(true)
    expect(isValidLatitude(-33.8688)).toBe(true)

    // Out of range
    expect(isValidLatitude(90.0001)).toBe(false)
    expect(isValidLatitude(-90.0001)).toBe(false)
    expect(isValidLatitude(100)).toBe(false)
    expect(isValidLatitude(-120)).toBe(false)

    // Non-numbers, NaN, infinities
    expect(isValidLatitude(NaN)).toBe(false)
    expect(isValidLatitude(Infinity)).toBe(false)
    expect(isValidLatitude(-Infinity)).toBe(false)
    expect(isValidLatitude('17.44')).toBe(false)
    expect(isValidLatitude(null)).toBe(false)
    expect(isValidLatitude(undefined)).toBe(false)
  })

  it('validates longitude boundaries strictly', () => {
    expect(isValidLongitude(0)).toBe(true)
    expect(isValidLongitude(180)).toBe(true)
    expect(isValidLongitude(-180)).toBe(true)
    expect(isValidLongitude(78.4867)).toBe(true)
    expect(isValidLongitude(-74.006)).toBe(true)

    // Out of range
    expect(isValidLongitude(180.0001)).toBe(false)
    expect(isValidLongitude(-180.0001)).toBe(false)
    expect(isValidLongitude(200)).toBe(false)
    expect(isValidLongitude(-210)).toBe(false)

    // Non-numbers, NaN, infinities
    expect(isValidLongitude(NaN)).toBe(false)
    expect(isValidLongitude(Infinity)).toBe(false)
    expect(isValidLongitude(-Infinity)).toBe(false)
    expect(isValidLongitude('78.4867')).toBe(false)
    expect(isValidLongitude(null)).toBe(false)
    expect(isValidLongitude(undefined)).toBe(false)
  })

  it('validates coordinate pairs together', () => {
    expect(isValidCoordinatePair(17.44, 78.49)).toBe(true)
    expect(isValidCoordinatePair(-90, -180)).toBe(true)
    expect(isValidCoordinatePair(90, 180)).toBe(true)

    expect(isValidCoordinatePair(91, 78.49)).toBe(false)
    expect(isValidCoordinatePair(17.44, 181)).toBe(false)
    expect(isValidCoordinatePair(NaN, 78.49)).toBe(false)
  })

  it('validates coordinate provenance', () => {
    expect(isValidProvenance('manual')).toBe(true)
    expect(isValidProvenance('geocoding')).toBe(true)

    expect(isValidProvenance('gps')).toBe(false)
    expect(isValidProvenance('')).toBe(false)
    expect(isValidProvenance(null)).toBe(false)
    expect(isValidProvenance(123)).toBe(false)
  })

  it('validates full VaultCoords shape', () => {
    const valid: VaultCoords = {
      lat: 17.44,
      lng: 78.49,
      provenance: 'geocoding',
      addressSnapshot: 'Road 12, Banjara Hills',
      resolvedAt: '2026-09-01T12:00:00.000Z',
    }
    expect(isValidCoords(valid)).toBe(true)

    expect(isValidCoords(null)).toBe(false)
    expect(isValidCoords({})).toBe(false)
    expect(isValidCoords({ ...valid, lat: 95 })).toBe(false)
    expect(isValidCoords({ ...valid, lng: 185 })).toBe(false)
    expect(isValidCoords({ ...valid, provenance: 'unknown' })).toBe(false)
    expect(isValidCoords({ ...valid, addressSnapshot: 123 })).toBe(false)
    expect(isValidCoords({ ...valid, resolvedAt: '' })).toBe(false)
  })
})

describe('geo - safe coordinate parsing and factory', () => {
  it('parses well-formed VaultCoords objects', () => {
    const input = {
      lat: 17.385,
      lng: 78.4867,
      provenance: 'manual' as const,
      addressSnapshot: 'Red Hills, Hyderabad',
      resolvedAt: '2026-09-01T10:00:00.000Z',
    }
    const parsed = parseCoords(input)
    expect(parsed).toEqual(input)
  })

  it('safely coerces numeric strings in loose inputs', () => {
    const input = {
      lat: '17.385',
      lng: '78.4867',
      provenance: 'geocoding',
      addressSnapshot: 'Hyderabad',
      resolvedAt: '2026-09-01T10:00:00.000Z',
    }
    const parsed = parseCoords(input)
    expect(parsed).not.toBeNull()
    expect(parsed?.lat).toBe(17.385)
    expect(parsed?.lng).toBe(78.4867)
    expect(parsed?.provenance).toBe('geocoding')
  })

  it('falls back to alternate field names in legacy/loose inputs', () => {
    const input = {
      lat: 12.9716,
      lng: 77.5946,
      source: 'geocoding',
      address: 'MG Road, Bengaluru',
      geocoded_at: '2026-08-15T09:00:00.000Z',
    }
    const parsed = parseCoords(input)
    expect(parsed).toEqual({
      lat: 12.9716,
      lng: 77.5946,
      provenance: 'geocoding',
      addressSnapshot: 'MG Road, Bengaluru',
      resolvedAt: '2026-08-15T09:00:00.000Z',
    })
  })

  it('returns null for malformed or invalid inputs', () => {
    expect(parseCoords(null)).toBeNull()
    expect(parseCoords(undefined)).toBeNull()
    expect(parseCoords('not an object')).toBeNull()
    expect(parseCoords({ lat: 'invalid', lng: 78 })).toBeNull()
    expect(parseCoords({ lat: 100, lng: 78 })).toBeNull()
    expect(parseCoords({ lat: 17, lng: 200 })).toBeNull()
  })

  it('creates valid VaultCoords through createVaultCoords factory', () => {
    const coords = createVaultCoords({
      lat: 17.44,
      lng: 78.49,
      address: 'Hitech City, Hyderabad',
      provenance: 'geocoding',
      resolvedAt: '2026-09-10T00:00:00.000Z',
    })
    expect(coords).toEqual({
      lat: 17.44,
      lng: 78.49,
      provenance: 'geocoding',
      addressSnapshot: 'Hitech City, Hyderabad',
      resolvedAt: '2026-09-10T00:00:00.000Z',
    })

    expect(createVaultCoords({ lat: 999, lng: 78.49, address: 'Test' })).toBeNull()
  })
})

describe('geo - address normalization', () => {
  it('normalizes whitespace, casing, and unicode', () => {
    expect(normalizeAddress('  Road No 12,   Banjara Hills  ')).toBe('road no 12, banjara hills')
    expect(normalizeAddress('HYDERABAD\nTELANGANA\tINDIA')).toBe('hyderabad telangana india')
    expect(normalizeAddress('Café Niloufer')).toBe('café niloufer')
    expect(normalizeAddress('')).toBe('')
    expect(normalizeAddress('   ')).toBe('')
    expect(normalizeAddress(null)).toBe('')
    expect(normalizeAddress(undefined)).toBe('')
    expect(normalizeAddress(500034)).toBe('500034')
  })
})

describe('geo - coordinate freshness validation', () => {
  const coords: VaultCoords = {
    lat: 17.44,
    lng: 78.49,
    provenance: 'geocoding',
    addressSnapshot: 'Road No 12, Banjara Hills',
    resolvedAt: '2026-09-01T00:00:00.000Z',
  }

  it('reports fresh when current address matches snapshot', () => {
    expect(areCoordsFresh(coords, 'Road No 12, Banjara Hills')).toBe(true)
  })

  it('is resilient to minor whitespace and casing differences', () => {
    expect(areCoordsFresh(coords, '  road no 12,   banjara hills  ')).toBe(true)
    expect(areCoordsFresh(coords, 'ROAD NO 12, BANJARA HILLS')).toBe(true)
  })

  it('reports stale when address has changed', () => {
    expect(areCoordsFresh(coords, 'Jubilee Hills Road 36')).toBe(false)
    expect(areCoordsFresh(coords, 'Road No 10, Banjara Hills')).toBe(false)
  })

  it('reports stale when current address is blank or null', () => {
    expect(areCoordsFresh(coords, '')).toBe(false)
    expect(areCoordsFresh(coords, '   ')).toBe(false)
    expect(areCoordsFresh(coords, null)).toBe(false)
    expect(areCoordsFresh(coords, undefined)).toBe(false)
  })

  it('reports false when coordinates are missing or invalid', () => {
    expect(areCoordsFresh(null, 'Road No 12, Banjara Hills')).toBe(false)
    expect(areCoordsFresh(undefined, 'Road No 12, Banjara Hills')).toBe(false)
  })
})

describe('geo - Haversine distance calculation', () => {
  it('returns exactly 0 for identical coordinates', () => {
    expect(haversineDistanceKm(17.44, 78.49, 17.44, 78.49)).toBe(0)
    expect(haversineDistanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 0 })).toBe(0)
  })

  describe('geo - coordinate directions URL', () => {
    it('uses the exact stored coordinate pair as the map destination', () => {
      const directionsUrl = googleMapsDirectionsUrl({ lat: 17.4, lng: 78.4 })

      if (!directionsUrl) throw new Error('Expected a valid Google Maps directions URL')
      const url = new URL(directionsUrl)
      expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/')
      expect(url.searchParams.get('api')).toBe('1')
      expect(url.searchParams.get('destination')).toBe('17.4,78.4')
      expect(googleMapsDirectionsUrl({ lat: 91, lng: 78.4 })).toBeNull()
    })
  })

  it('calculates accurate distances for known benchmark locations', () => {
    // London (51.5074, -0.1278) to Paris (48.8566, 2.3522) ~ 343-344 km
    const londonParis = haversineDistanceKm(51.5074, -0.1278, 48.8566, 2.3522)
    expect(londonParis).not.toBeNull()
    expect(Math.abs((londonParis ?? 0) - 343.5)).toBeLessThan(5)

    // New York (40.7128, -74.0060) to London (51.5074, -0.1278) ~ 5,570 km
    const nyLondon = haversineDistanceKm(40.7128, -74.006, 51.5074, -0.1278)
    expect(nyLondon).not.toBeNull()
    expect(Math.abs((nyLondon ?? 0) - 5570)).toBeLessThan(50)

    // Hyderabad (17.3850, 78.4867) to Bengaluru (12.9716, 77.5946) ~ 501 km
    const hydBlr = haversineDistanceKm(
      { lat: 17.385, lng: 78.4867 },
      { lat: 12.9716, lng: 77.5946 },
    )
    expect(hydBlr).not.toBeNull()
    expect(Math.abs((hydBlr ?? 0) - 501)).toBeLessThan(10)
  })

  it('does not round distances internally', () => {
    const dist = haversineDistanceKm(17.385, 78.4867, 17.44, 78.49)
    expect(dist).not.toBeNull()
    expect(dist).not.toBe(Math.round(dist ?? 0))
  })

  it('handles antipodal coordinates without NaN', () => {
    // Equator half-circumference ~ 20,015 km
    const antipodal = haversineDistanceKm(0, 0, 0, 180)
    expect(antipodal).not.toBeNull()
    expect(Math.abs((antipodal ?? 0) - 20015)).toBeLessThan(50)
  })

  it('handles negative coordinates correctly across hemispheres', () => {
    // Sydney (-33.8688, 151.2093) to Tokyo (35.6762, 139.6503) ~ 7,820 km
    const sydneyTokyo = haversineDistanceKm(-33.8688, 151.2093, 35.6762, 139.6503)
    expect(sydneyTokyo).not.toBeNull()
    expect(Math.abs((sydneyTokyo ?? 0) - 7820)).toBeLessThan(60)
  })

  it('returns null for invalid or missing inputs', () => {
    expect(haversineDistanceKm(100, 0, 10, 10)).toBeNull()
    expect(haversineDistanceKm(10, 200, 10, 10)).toBeNull()
    expect(haversineDistanceKm(NaN, 0, 10, 10)).toBeNull()
    expect(haversineDistanceKm(null, { lat: 10, lng: 10 })).toBeNull()
    expect(haversineDistanceKm({ lat: 10, lng: 10 }, null)).toBeNull()
    expect(haversineDistanceKm({ lat: 10, lng: 200 }, { lat: 10, lng: 10 })).toBeNull()
  })
})

describe('geo - metadata helpers', () => {
  const sampleCoords: VaultCoords = {
    lat: 17.44,
    lng: 78.49,
    provenance: 'geocoding',
    addressSnapshot: 'Gachibowli, Hyderabad',
    resolvedAt: '2026-09-01T00:00:00.000Z',
  }

  it('extracts item address from either address or location metadata', () => {
    expect(getItemAddress(makeItem({ address: 'Main Road' }))).toBe('Main Road')
    expect(getItemAddress(makeItem({ location: 'Hill Temple' }))).toBe('Hill Temple')
    expect(getItemAddress(makeItem({ other: 'Value' }))).toBe('')
  })

  it('writes coordinates without clobbering other metadata', () => {
    const item = makeItem({ price: '₹500', address: 'Gachibowli, Hyderabad', dish: 'Biryani' })
    const updatedMeta = withItemCoords(item, sampleCoords)

    expect(updatedMeta[COORDS_KEY]).toEqual(sampleCoords)
    expect(updatedMeta.price).toBe('₹500')
    expect(updatedMeta.address).toBe('Gachibowli, Hyderabad')
    expect(updatedMeta.dish).toBe('Biryani')
  })

  it('removes coordinates without clobbering other metadata', () => {
    const item = makeItem({
      [COORDS_KEY]: sampleCoords,
      price: '₹500',
      address: 'Gachibowli, Hyderabad',
    })
    const updatedMeta = withoutItemCoords(item)

    expect(updatedMeta[COORDS_KEY]).toBeUndefined()
    expect(updatedMeta.price).toBe('₹500')
    expect(updatedMeta.address).toBe('Gachibowli, Hyderabad')
  })

  it('reads item coordinates fresh against current address', () => {
    const freshItem = makeItem({
      address: 'Gachibowli, Hyderabad',
      [COORDS_KEY]: sampleCoords,
    })
    expect(getItemCoords(freshItem)).toEqual(sampleCoords)

    const staleItem = makeItem({
      address: 'New Location In Madhapur',
      [COORDS_KEY]: sampleCoords,
    })
    // Fresh only by default
    expect(getItemCoords(staleItem)).toBeNull()
    // Explicitly allow stale
    expect(getItemCoords(staleItem, { allowStale: true })).toEqual(sampleCoords)
  })

  it('invalidates stale coordinates when address changes', () => {
    const staleItem = makeItem({
      address: 'New Location In Madhapur',
      [COORDS_KEY]: sampleCoords,
      notes: 'Keep notes',
    })
    const cleaned = invalidateItemCoordsIfStale(staleItem)
    expect(cleaned[COORDS_KEY]).toBeUndefined()
    expect(cleaned.notes).toBe('Keep notes')

    const freshItem = makeItem({
      address: 'Gachibowli, Hyderabad',
      [COORDS_KEY]: sampleCoords,
    })
    const untouched = invalidateItemCoordsIfStale(freshItem)
    expect(untouched[COORDS_KEY]).toEqual(sampleCoords)
  })

  it('reads and writes branch coordinates with freshness checking', () => {
    const branch = {
      id: 'b-1',
      name: 'Gachibowli Branch',
      address: 'Gachibowli, Hyderabad',
      mapUrl: '',
      coords: sampleCoords,
    }

    expect(getBranchCoords(branch)).toEqual(sampleCoords)

    const staleBranch = {
      ...branch,
      address: 'Kondapur, Hyderabad',
    }
    expect(getBranchCoords(staleBranch)).toBeNull()
    expect(getBranchCoords(staleBranch, { allowStale: true })).toEqual(sampleCoords)

    const updated = withBranchCoords(branch, {
      ...sampleCoords,
      addressSnapshot: 'Kondapur, Hyderabad',
      lat: 17.46,
      lng: 78.36,
    })
    expect(updated.coords?.lat).toBe(17.46)
    expect(updated.coords?.addressSnapshot).toBe('Kondapur, Hyderabad')

    const cleared = withBranchCoords(branch, null)
    expect(cleared.coords).toBeUndefined()
  })
})

