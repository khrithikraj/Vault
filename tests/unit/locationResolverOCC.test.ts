import { describe, expect, it, vi } from 'vitest'
import type { Category, FoodSpotBranch, LocationResolutionRecord, VaultItem } from '../../src/types/app'
import { withBranches, getBranches } from '../../src/lib/branches'
import { createVaultCoords } from '../../src/lib/geo'
import {
  isEligiblePhysicalCategory,
  LocationTarget,
  ResolutionRunCache,
  resolveLocationUnit,
} from '../../src/lib/geocoding/locationResolver'
import type { GeocodingProvider } from '../../src/lib/geocoding/types'
import { resolveItemSaveMetadata, RESOLUTION_KEY } from '../../src/lib/ratings'

let mockLatestItem: VaultItem | null = null
let mockUpdateFailure = false
let mockUpdateZeroRows = false
let mockSelectedId: string | null = null

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (column: string, value: string) => {
          if (column === 'id') mockSelectedId = value
          return {
          single: async () => ({
            data: mockLatestItem && mockLatestItem.id === mockSelectedId ? { ...mockLatestItem } : null,
            error: mockLatestItem && mockLatestItem.id === mockSelectedId ? null : { message: 'Not found' },
          }),
          }
        },
      }),
      update: (patch: { metadata?: Record<string, unknown> }) => ({
        eq: () => ({
          eq: () => ({
            select: () => ({
              single: async () => {
                if (mockUpdateFailure) return { data: null, error: { message: 'Database write error' } }
                if (mockUpdateZeroRows || !mockLatestItem) return { data: null, error: null }
                const updated = {
                  ...mockLatestItem,
                  metadata: patch.metadata,
                  updated_at: '2026-09-01T10:00:01.000Z',
                }
                return { data: updated, error: null }
              },
            }),
          }),
        }),
      }),
    }),
  },
}))

describe('locationResolver and OCC Concurrency Safety', () => {
  const dummyItem: VaultItem = {
    id: 'item-101',
    user_id: 'user-001',
    category_id: 'cat-food',
    title: 'Phurr',
    notes: 'Pure veg dining',
    image_url: null,
    source_url: null,
    tags: [],
    status: 'saved',
    is_favorite: false,
    metadata: {
      address: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
    },
    created_at: '2026-09-01T10:00:00.000Z',
    updated_at: '2026-09-01T10:00:00.000Z',
    deleted_at: null,
  }

  it('category whitelist allows only Food Spots, Places To Visit, and Temples', () => {
    const foodCat: Category = { id: 'c1', user_id: 'user-001', name: 'Food Spots', color: '#ff0', icon: '🍽️', is_default: true, field_schema: [], created_at: '2026-09-01T10:00:00Z' }
    const visitCat: Category = { id: 'c2', user_id: 'user-001', name: 'Places To Visit', color: '#0f0', icon: '🌲', is_default: true, field_schema: [], created_at: '2026-09-01T10:00:00Z' }
    const templeCat: Category = { id: 'c3', user_id: 'user-001', name: 'Temples', color: '#f00', icon: '🛕', is_default: true, field_schema: [], created_at: '2026-09-01T10:00:00Z' }
    const movieCat: Category = { id: 'c4', user_id: 'user-001', name: 'Movies & Series', color: '#00f', icon: '🎬', is_default: true, field_schema: [], created_at: '2026-09-01T10:00:00Z' }
    const wishlistCat: Category = { id: 'c5', user_id: 'user-001', name: 'Shopping Wishlist', color: '#ff0', icon: '🎁', is_default: true, field_schema: [], created_at: '2026-09-01T10:00:00Z' }

    expect(isEligiblePhysicalCategory(foodCat)).toBe(true)
    expect(isEligiblePhysicalCategory(visitCat)).toBe(true)
    expect(isEligiblePhysicalCategory(templeCat)).toBe(true)
    expect(isEligiblePhysicalCategory(movieCat)).toBe(false)
    expect(isEligiblePhysicalCategory(wishlistCat)).toBe(false)
  })

  it('prioritizes local Google Maps URL extraction over network geocoding', async () => {
    const mockProvider: GeocodingProvider = {
      id: 'mock-provider',
      name: 'Mock Provider',
      search: vi.fn(),
    }

    const itemWithUrl: VaultItem = {
      ...dummyItem,
      metadata: {
        address: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
        mapUrl: 'https://www.google.com/maps/@12.9288,77.5831,17z',
      },
    }

    const target: LocationTarget = {
      type: 'item',
      item: itemWithUrl,
      address: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
      mapUrl: 'https://www.google.com/maps/@12.9288,77.5831,17z',
    }

    mockLatestItem = { ...itemWithUrl, updated_at: '2026-09-01T10:00:00.000Z' }

    const result = await resolveLocationUnit(target, mockProvider)
    expect(result.source).toBe('url_extractor')
    expect(result.resolution.status).toBe('resolved')
    expect(result.coords?.lat).toBe(12.9288)
    expect(result.coords?.lng).toBe(77.5831)
    expect(result.coords?.provenance).toBe('manual')
    // Network provider search should NEVER have been called
    expect(mockProvider.search).not.toHaveBeenCalled()
  })

  it('reuses session run-cache for duplicate addresses without issuing repeat requests', async () => {
    const cache = new ResolutionRunCache()
    const address = '12th Main Road, Rajajinagar, Bengaluru, 560010'

    const sampleCoords = createVaultCoords({
      lat: 12.9912,
      lng: 77.5543,
      address,
      provenance: 'geocoding',
    })!

    const sampleRes: LocationResolutionRecord = {
      status: 'resolved',
      attemptedAt: new Date().toISOString(),
      providerId: 'nominatim',
      addressSnapshot: address,
      accuracy: 'exact',
    }

    cache.set(address, sampleCoords, sampleRes)

    // A second item sharing the same normalized address
    const secondItem: VaultItem = {
      ...dummyItem,
      id: 'item-102',
      title: 'Branch B',
      metadata: { address },
    }

    const mockProvider: GeocodingProvider = {
      id: 'mock-provider',
      name: 'Mock',
      search: vi.fn(),
    }

    const target: LocationTarget = {
      type: 'item',
      item: secondItem,
      address,
    }

    mockLatestItem = { ...secondItem, updated_at: '2026-09-01T10:00:00.000Z' }

    const result = await resolveLocationUnit(target, mockProvider, cache)
    expect(result.source).toBe('cache')
    expect(result.coords?.lat).toBe(12.9912)
    expect(mockProvider.search).not.toHaveBeenCalled()
  })

  it('isolates Food Spot branch coordinate updates and preserves sibling branches', () => {
    const branch1: FoodSpotBranch = {
      id: 'b-1',
      name: 'Main Branch',
      address: 'Jayanagar, Bengaluru',
      mapUrl: '',
      coords: createVaultCoords({ lat: 12.92, lng: 77.58, address: 'Jayanagar, Bengaluru' }),
    }
    const branch2: FoodSpotBranch = {
      id: 'b-2',
      name: 'Rajajinagar Branch',
      address: 'Rajajinagar, Bengaluru',
      mapUrl: '',
      coords: null,
    }

    const item: VaultItem = {
      ...dummyItem,
      metadata: withBranches(dummyItem, [branch1, branch2]),
    }

    const newCoordsForB2 = createVaultCoords({
      lat: 12.99,
      lng: 77.55,
      address: 'Rajajinagar, Bengaluru',
      provenance: 'geocoding',
    })

    const updatedBranches = getBranches(item).map((b) =>
      b.id === 'b-2' ? { ...b, coords: newCoordsForB2 } : b,
    )

    const updatedMeta = withBranches(item, updatedBranches)
    const resultingBranches = (updatedMeta.__branches as FoodSpotBranch[])

    expect(resultingBranches).toHaveLength(2)
    // Branch 1 remains completely untouched
    expect(resultingBranches[0].id).toBe('b-1')
    expect(resultingBranches[0].coords?.lat).toBe(12.92)
    // Branch 2 has new coordinates
    expect(resultingBranches[1].id).toBe('b-2')
    expect(resultingBranches[1].coords?.lat).toBe(12.99)
  })

  it('invalidates resolution record when user edits the item address', () => {
    const existingCoords = createVaultCoords({
      lat: 12.92,
      lng: 77.58,
      address: 'Old Address, Bengaluru',
    })!

    const item: VaultItem = {
      ...dummyItem,
      metadata: {
        address: 'Old Address, Bengaluru',
        __coords: existingCoords,
        [RESOLUTION_KEY]: {
          status: 'resolved',
          attemptedAt: '2026-09-01T10:00:00Z',
          providerId: 'nominatim',
          addressSnapshot: 'Old Address, Bengaluru',
        },
      },
    }

    // User edits address to New Address
    const cleanMeta = { address: 'New Address, Bengaluru' }
    const resolvedMeta = resolveItemSaveMetadata(item, cleanMeta)

    // Coordinates and resolution record must be invalidated and removed
    expect(resolvedMeta.__coords).toBeUndefined()
    expect(resolvedMeta[RESOLUTION_KEY]).toBeUndefined()
  })

  it('successful resolution updates Supabase and returns updated VaultItem', async () => {
    mockUpdateFailure = false
    mockUpdateZeroRows = false

    const item: VaultItem = {
      ...dummyItem,
      id: 'item-sync-1',
      updated_at: '2026-09-01T10:00:00.000Z',
    }
    mockLatestItem = { ...item }

    const mockProvider: GeocodingProvider = {
      id: 'nominatim',
      name: 'Nominatim',
      search: vi.fn().mockResolvedValue([
        {
          lat: 12.9288,
          lon: 77.5831,
          display_name: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
          class: 'amenity',
          type: 'restaurant',
          importance: 0.8,
          place_rank: 30,
        },
      ]),
    }

    const target: LocationTarget = {
      type: 'item',
      item,
      address: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
    }

    const result = await resolveLocationUnit(target, mockProvider)
    expect(result.success).toBe(true)
    expect(result.resolution.status).toBe('resolved')
    expect(result.item).toBeDefined()
    expect(result.item?.id).toBe('item-sync-1')
    expect(result.item?.metadata.__coords).toBeDefined()
  })

  it('failed Supabase write does NOT report success and does NOT return updated item', async () => {
    mockUpdateFailure = true
    mockUpdateZeroRows = false

    const item: VaultItem = {
      ...dummyItem,
      id: 'item-fail-write',
      updated_at: '2026-09-01T10:00:00.000Z',
    }
    mockLatestItem = { ...item }

    const mockProvider: GeocodingProvider = {
      id: 'nominatim',
      name: 'Nominatim',
      search: vi.fn().mockResolvedValue([
        {
          lat: 12.9288,
          lon: 77.5831,
          display_name: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
          class: 'amenity',
          type: 'restaurant',
          importance: 0.8,
          place_rank: 30,
        },
      ]),
    }

    const target: LocationTarget = {
      type: 'item',
      item,
      address: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
    }

    const result = await resolveLocationUnit(target, mockProvider)
    expect(result.success).toBe(false)
    expect(result.resolution.status).toBe('temporarily_failed')
    expect(result.item).toBeUndefined()
    expect(result.coords).toBeNull()

    mockUpdateFailure = false
  })

  it('zero-row update is treated as concurrency conflict and not reported as success', async () => {
    mockUpdateFailure = false
    mockUpdateZeroRows = true

    const item: VaultItem = {
      ...dummyItem,
      id: 'item-zero-rows',
      updated_at: '2026-09-01T10:00:00.000Z',
    }
    mockLatestItem = { ...item }

    const mockProvider: GeocodingProvider = {
      id: 'nominatim',
      name: 'Nominatim',
      search: vi.fn().mockResolvedValue([
        {
          lat: 12.9288,
          lon: 77.5831,
          display_name: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
          class: 'amenity',
          type: 'restaurant',
          importance: 0.8,
          place_rank: 30,
        },
      ]),
    }

    const target: LocationTarget = {
      type: 'item',
      item,
      address: '40, 22nd Cross Rd, Jayanagar 3rd Block, Bengaluru, 560011',
    }

    const result = await resolveLocationUnit(target, mockProvider)
    expect(result.success).toBe(false)
    expect(result.conflict).toBe(true)
    expect(result.resolution.status).toBe('temporarily_failed')
    expect(result.item).toBeUndefined()

    mockUpdateZeroRows = false
  })

  it('updates only the selected branch and preserves sibling branch metadata', async () => {
    const siblingCoords = createVaultCoords({
      lat: 12.92,
      lng: 77.58,
      address: 'Sibling Branch, Bengaluru',
      provenance: 'manual',
    })!
    const branchItem: VaultItem = {
      ...dummyItem,
      id: 'item-branch-resolution',
      metadata: withBranches(dummyItem, [
        { id: 'branch-selected', name: 'Selected', address: 'Selected Branch, Bengaluru', mapUrl: '' },
        { id: 'branch-sibling', name: 'Sibling', address: 'Sibling Branch, Bengaluru', mapUrl: '', coords: siblingCoords },
      ]),
    }
    mockLatestItem = { ...branchItem }

    const provider: GeocodingProvider = {
      id: 'nominatim',
      name: 'Nominatim',
      search: vi.fn().mockResolvedValue([{
        lat: 12.93,
        lon: 77.59,
        display_name: 'Selected Branch, Bengaluru',
        class: 'amenity',
        type: 'restaurant',
        importance: 0.8,
        place_rank: 30,
      }]),
    }
    const selectedBranch = getBranches(branchItem).find((branch) => branch.id === 'branch-selected')!
    const result = await resolveLocationUnit({
      type: 'branch',
      item: branchItem,
      branch: selectedBranch,
      address: selectedBranch.address,
    }, provider)

    expect(result.success).toBe(true)
    const updatedBranches = getBranches(result.item!)
    expect(updatedBranches.find((branch) => branch.id === 'branch-selected')?.coords?.lat).toBe(12.93)
    expect(updatedBranches.find((branch) => branch.id === 'branch-sibling')?.coords).toEqual(siblingCoords)
  })

  it('does not resolve a different parent item when the selected item ID is wrong', async () => {
    mockLatestItem = { ...dummyItem, id: 'actual-item' }
    const provider: GeocodingProvider = {
      id: 'nominatim',
      name: 'Nominatim',
      search: vi.fn().mockResolvedValue([]),
    }

    const result = await resolveLocationUnit({
      type: 'item',
      item: { ...dummyItem, id: 'wrong-item' },
      address: dummyItem.metadata.address as string,
    }, provider)

    expect(mockSelectedId).toBe('wrong-item')
    expect(result.success).toBe(false)
    expect(result.item).toBeUndefined()
    expect(result.resolution.status).toBe('temporarily_failed')
  })
})
