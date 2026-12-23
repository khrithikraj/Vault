import { describe, expect, it } from 'vitest'
import type { FoodSpotBranch, VaultCoords, VaultItem } from '../../src/types/app'
import { resolveItemSaveMetadata } from '../../src/lib/ratings'
import {
  COORDS_KEY,
  areCoordsFresh,
  createVaultCoords,
  isValidLatitude,
  isValidLongitude,
} from '../../src/lib/geo'
import { parseMapUrl } from '../../src/lib/mapUrlParser'
import { getBranches, withBranches } from '../../src/lib/branches'

function makeItem(metadata: Record<string, unknown> = {}, overrides: Partial<VaultItem> = {}): VaultItem {
  return {
    id: 'item-10',
    user_id: 'user-1',
    category_id: 'cat-temples',
    title: 'Birla Mandir',
    notes: 'Hilltop temple',
    image_url: null,
    source_url: null,
    tags: [],
    status: 'saved',
    metadata,
    is_favorite: false,
    created_at: '2026-09-01T10:00:00.000Z',
    updated_at: '2026-09-01T10:00:00.000Z',
    deleted_at: null,
    ...overrides,
  }
}

describe('Manual Coordinates & Map-Link Extraction (Phase 2B Tier 1)', () => {
  describe('item-level manual coordinates persistence', () => {
    it('saves valid manual coordinates with provenance manual and current address snapshot', () => {
      const item = makeItem({ location: 'Naubat Pahad, Hyderabad' })
      const manualCoords = createVaultCoords({
        lat: 17.4062,
        lng: 78.4691,
        address: 'Naubat Pahad, Hyderabad',
        provenance: 'manual',
      })
      expect(manualCoords).not.toBeNull()
      expect(manualCoords?.provenance).toBe('manual')

      const editMetadata = { location: 'Naubat Pahad, Hyderabad' }
      const cleanMeta = { location: 'Naubat Pahad, Hyderabad' }

      const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata, manualCoords)

      expect(resolved[COORDS_KEY]).toEqual(manualCoords)
      expect(resolved.location).toBe('Naubat Pahad, Hyderabad')
    })

    it('preserves manual coordinates when title or notes are edited without changing location', () => {
      const existingCoords: VaultCoords = {
        lat: 17.4062,
        lng: 78.4691,
        provenance: 'manual',
        addressSnapshot: 'Naubat Pahad, Hyderabad',
        resolvedAt: '2026-09-01T10:00:00.000Z',
      }
      const item = makeItem({
        location: 'Naubat Pahad, Hyderabad',
        [COORDS_KEY]: existingCoords,
      })

      const editMetadata = { location: 'Naubat Pahad, Hyderabad' }
      const cleanMeta = { location: 'Naubat Pahad, Hyderabad' }

      // Title or notes edit in the overlay passes existing coords back
      const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata, existingCoords)

      expect(resolved[COORDS_KEY]).toEqual(existingCoords)
    })

    it('preserves manual coordinates when location differs only in whitespace or casing', () => {
      const existingCoords: VaultCoords = {
        lat: 17.4062,
        lng: 78.4691,
        provenance: 'manual',
        addressSnapshot: 'Naubat Pahad, Hyderabad',
        resolvedAt: '2026-09-01T10:00:00.000Z',
      }
      const item = makeItem({
        location: 'Naubat Pahad, Hyderabad',
        [COORDS_KEY]: existingCoords,
      })

      const editMetadata = { location: '  naubat pahad,   hyderabad  ' }
      const cleanMeta = { location: '  naubat pahad,   hyderabad  ' }

      const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata, existingCoords)

      expect(resolved[COORDS_KEY]).toEqual(existingCoords)
    })

    it('invalidates manual coordinates when location address is changed', () => {
      const existingCoords: VaultCoords = {
        lat: 17.4062,
        lng: 78.4691,
        provenance: 'manual',
        addressSnapshot: 'Naubat Pahad, Hyderabad',
        resolvedAt: '2026-09-01T10:00:00.000Z',
      }
      const item = makeItem({
        location: 'Naubat Pahad, Hyderabad',
        [COORDS_KEY]: existingCoords,
      })

      // User changed location text
      const editMetadata = { location: 'Chilkur, Hyderabad' }
      const cleanMeta = { location: 'Chilkur, Hyderabad' }

      const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata, existingCoords)

      expect(resolved[COORDS_KEY]).toBeUndefined()
      expect(resolved.location).toBe('Chilkur, Hyderabad')
    })

    it('removes coordinates when explicitly cleared by user (explicitCoords = null) while preserving location', () => {
      const existingCoords: VaultCoords = {
        lat: 17.4062,
        lng: 78.4691,
        provenance: 'manual',
        addressSnapshot: 'Naubat Pahad, Hyderabad',
        resolvedAt: '2026-09-01T10:00:00.000Z',
      }
      const item = makeItem({
        location: 'Naubat Pahad, Hyderabad',
        [COORDS_KEY]: existingCoords,
      })

      const editMetadata = { location: 'Naubat Pahad, Hyderabad' }
      const cleanMeta = { location: 'Naubat Pahad, Hyderabad' }

      // User clicked "Remove coordinates" in ManualCoordinateEditor
      const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata, null)

      expect(resolved[COORDS_KEY]).toBeUndefined()
      expect(resolved.location).toBe('Naubat Pahad, Hyderabad')
    })

    it('rejects invalid or out-of-range coordinates when creating manual coords', () => {
      expect(isValidLatitude(91)).toBe(false)
      expect(isValidLatitude(-90.1)).toBe(false)
      expect(isValidLatitude(NaN)).toBe(false)
      expect(isValidLongitude(180.1)).toBe(false)
      expect(isValidLongitude(-181)).toBe(false)
      expect(isValidLongitude(NaN)).toBe(false)

      const invalid = createVaultCoords({
        lat: 95.0,
        lng: 78.0,
        address: 'Test Address',
        provenance: 'manual',
      })
      expect(invalid).toBeNull()
    })
  })

  describe('food spot branch coordinates isolation', () => {
    it('sets manual coordinates on Branch A without affecting Branch B or main item', () => {
      const branchA: FoodSpotBranch = {
        id: 'branch-a',
        name: 'Jubilee Hills',
        address: 'Road 36, Jubilee Hills',
        mapUrl: '',
      }
      const branchB: FoodSpotBranch = {
        id: 'branch-b',
        name: 'Gachibowli',
        address: 'Near Bio Diversity Park',
        mapUrl: '',
      }

      const item = makeItem({ __branches: [branchA, branchB] })

      const branchACoords = createVaultCoords({
        lat: 17.4325,
        lng: 78.4071,
        address: branchA.address,
        provenance: 'manual',
      })
      expect(branchACoords).not.toBeNull()

      const newMeta = withBranches(item, [
        { ...branchA, coords: branchACoords! },
        branchB,
      ])
      const updatedItem = { ...item, metadata: newMeta }
      const branches = getBranches(updatedItem)

      expect(branches[0].coords).toEqual(branchACoords)
      expect(branches[1].coords).toBeUndefined()
    })

    it('removes coordinates on Branch A without affecting Branch B coordinates', () => {
      const branchACoords: VaultCoords = {
        lat: 17.4325,
        lng: 78.4071,
        provenance: 'manual',
        addressSnapshot: 'Road 36, Jubilee Hills',
        resolvedAt: '2026-09-01T00:00:00.000Z',
      }
      const branchBCoords: VaultCoords = {
        lat: 17.4401,
        lng: 78.3489,
        provenance: 'manual',
        addressSnapshot: 'Near Bio Diversity Park',
        resolvedAt: '2026-09-01T00:00:00.000Z',
      }

      const item = makeItem({
        __branches: [
          { id: 'branch-a', name: 'Jubilee Hills', address: 'Road 36, Jubilee Hills', mapUrl: '', coords: branchACoords },
          { id: 'branch-b', name: 'Gachibowli', address: 'Near Bio Diversity Park', mapUrl: '', coords: branchBCoords },
        ],
      })

      // User removes coordinates from Branch A
      const newMeta = withBranches(item, [
        { id: 'branch-a', name: 'Jubilee Hills', address: 'Road 36, Jubilee Hills', mapUrl: '', coords: undefined },
        { id: 'branch-b', name: 'Gachibowli', address: 'Near Bio Diversity Park', mapUrl: '', coords: branchBCoords },
      ])
      const updatedItem = { ...item, metadata: newMeta }
      const branches = getBranches(updatedItem)

      expect(branches[0].coords).toBeUndefined()
      expect(branches[1].coords).toEqual(branchBCoords)
    })

    it('marks coordinates stale when a branch address is edited', () => {
      const branchCoords: VaultCoords = {
        lat: 17.4325,
        lng: 78.4071,
        provenance: 'manual',
        addressSnapshot: 'Road 36, Jubilee Hills',
        resolvedAt: '2026-09-01T00:00:00.000Z',
      }

      // Address changed in draft
      const newAddress = 'Road 45, Jubilee Hills'
      expect(areCoordsFresh(branchCoords, newAddress)).toBe(false)
      expect(areCoordsFresh(branchCoords, 'Road 36, Jubilee Hills')).toBe(true)
    })
  })

  describe('map URL coordinate extraction integration', () => {
    it('extracts Google Maps coordinates and builds fresh manual VaultCoords', () => {
      const url = 'https://www.google.com/maps/@17.4415482,78.3826419,16z'
      const parsed = parseMapUrl(url)

      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.provider).toBe('google')
        expect(parsed.coords.lat).toBeCloseTo(17.4415482)
        expect(parsed.coords.lng).toBeCloseTo(78.3826419)

        const vaultCoords = createVaultCoords({
          lat: parsed.coords.lat,
          lng: parsed.coords.lng,
          address: 'Hitech City, Hyderabad',
          provenance: 'manual',
        })
        expect(vaultCoords).not.toBeNull()
        expect(vaultCoords?.provenance).toBe('manual')
        expect(areCoordsFresh(vaultCoords!, 'Hitech City, Hyderabad')).toBe(true)
      }
    })

    it('extracts Apple Maps coordinates and builds fresh manual VaultCoords', () => {
      const url = 'https://maps.apple.com/?ll=17.4415,78.3826&q=My+Spot'
      const parsed = parseMapUrl(url)

      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.provider).toBe('apple')
        expect(parsed.coords.lat).toBe(17.4415)
        expect(parsed.coords.lng).toBe(78.3826)

        const vaultCoords = createVaultCoords({
          lat: parsed.coords.lat,
          lng: parsed.coords.lng,
          address: 'Apple Maps Spot',
          provenance: 'manual',
        })
        expect(vaultCoords?.provenance).toBe('manual')
        expect(areCoordsFresh(vaultCoords!, 'Apple Maps Spot')).toBe(true)
      }
    })

    it('extracts OpenStreetMap coordinates and builds fresh manual VaultCoords', () => {
      const url = 'https://www.openstreetmap.org/#map=17/17.44150/78.38260'
      const parsed = parseMapUrl(url)

      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.provider).toBe('osm')
        expect(parsed.coords.lat).toBe(17.4415)
        expect(parsed.coords.lng).toBe(78.3826)

        const vaultCoords = createVaultCoords({
          lat: parsed.coords.lat,
          lng: parsed.coords.lng,
          address: 'OSM Spot',
          provenance: 'manual',
        })
        expect(vaultCoords?.provenance).toBe('manual')
      }
    })

    it('detects short Google Maps URLs and provides helpful feedback to user', () => {
      const shortUrl = 'https://maps.app.goo.gl/wXYZ123456'
      const parsed = parseMapUrl(shortUrl)

      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.reason).toBe('no_coordinates')
        expect(parsed.isShortUrl).toBe(true)
        expect(parsed.message).toContain('shortened map link')
      }
    })

    it('rejects search-query only map URLs that do not contain numerical coordinates', () => {
      const queryOnlyUrl = 'https://www.google.com/maps/search/charminar+hyderabad'
      const parsed = parseMapUrl(queryOnlyUrl)

      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.reason).toBe('no_coordinates')
      }
    })
  })
})

