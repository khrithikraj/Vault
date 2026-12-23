import { describe, expect, it } from 'vitest'
import type { FoodSpotBranch, VaultCoords, VaultItem } from '../../src/types/app'
import { INTERNAL_METADATA_KEYS, internalMetadata, resolveItemSaveMetadata } from '../../src/lib/ratings'
import { COORDS_KEY } from '../../src/lib/geo'

function makeItem(metadata: Record<string, unknown> = {}, overrides: Partial<VaultItem> = {}): VaultItem {
  return {
    id: 'item-1',
    user_id: 'user-1',
    category_id: 'cat-1',
    title: 'Minerva Coffee Shop',
    notes: 'South Indian tiffin',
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

const sampleCoords: VaultCoords = {
  lat: 17.4018,
  lng: 78.4812,
  provenance: 'geocoding',
  addressSnapshot: 'Himayatnagar, Hyderabad',
  resolvedAt: '2026-09-01T10:00:00.000Z',
}

describe('item editing - coordinate protection and metadata resolution', () => {
  it('protects COORDS_KEY in INTERNAL_METADATA_KEYS so it is never treated as user text', () => {
    expect(INTERNAL_METADATA_KEYS).toContain(COORDS_KEY)

    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      [COORDS_KEY]: sampleCoords,
    })

    const internal = internalMetadata(item)
    expect(internal[COORDS_KEY]).toEqual(sampleCoords)
  })

  it('preserves coordinates on title-only edits', () => {
    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      dish: 'Filter Coffee',
      [COORDS_KEY]: sampleCoords,
    })

    // User edits only the title in the editor form.
    // editMetadata still contains the same field values.
    const editMetadata: Record<string, string> = {
      address: 'Himayatnagar, Hyderabad',
      dish: 'Filter Coffee',
    }
    const cleanMeta: Record<string, unknown> = {
      address: 'Himayatnagar, Hyderabad',
      dish: 'Filter Coffee',
    }

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)
    expect(resolved[COORDS_KEY]).toEqual(sampleCoords)
    expect(resolved.address).toBe('Himayatnagar, Hyderabad')
    expect(resolved.dish).toBe('Filter Coffee')
    expect(typeof resolved[COORDS_KEY]).toBe('object')
    expect(resolved[COORDS_KEY]).not.toBe('[object Object]')
  })

  it('preserves coordinates on notes-only edits', () => {
    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      [COORDS_KEY]: sampleCoords,
    })

    const editMetadata: Record<string, string> = {
      address: 'Himayatnagar, Hyderabad',
    }
    const cleanMeta: Record<string, unknown> = {
      address: 'Himayatnagar, Hyderabad',
    }

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)
    expect(resolved[COORDS_KEY]).toEqual(sampleCoords)
  })

  it('preserves coordinates when other unrelated metadata fields are edited', () => {
    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      price: '₹200',
      dish: 'Dosa',
      [COORDS_KEY]: sampleCoords,
    })

    // User changes price and dish, leaving address untouched
    const editMetadata: Record<string, string> = {
      address: 'Himayatnagar, Hyderabad',
      price: '₹350',
      dish: 'Special Ghee Roast Dosa',
    }
    const cleanMeta: Record<string, unknown> = {
      address: 'Himayatnagar, Hyderabad',
      price: '₹350',
      dish: 'Special Ghee Roast Dosa',
    }

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)
    expect(resolved[COORDS_KEY]).toEqual(sampleCoords)
    expect(resolved.price).toBe('₹350')
    expect(resolved.dish).toBe('Special Ghee Roast Dosa')
  })

  it('invalidates coordinates when address is changed', () => {
    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      [COORDS_KEY]: sampleCoords,
    })

    // User changes address to a new location
    const editMetadata: Record<string, string> = {
      address: 'Banjara Hills Rd 1, Hyderabad',
    }
    const cleanMeta: Record<string, unknown> = {
      address: 'Banjara Hills Rd 1, Hyderabad',
    }

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)
    expect(resolved[COORDS_KEY]).toBeUndefined()
    expect(resolved.address).toBe('Banjara Hills Rd 1, Hyderabad')
  })

  it('invalidates coordinates when location is changed for location-based categories', () => {
    const templeCoords: VaultCoords = {
      lat: 17.4062,
      lng: 78.4691,
      provenance: 'geocoding',
      addressSnapshot: 'Birla Mandir, Hyderabad',
      resolvedAt: '2026-09-01T10:00:00.000Z',
    }
    const item = makeItem({
      location: 'Birla Mandir, Hyderabad',
      [COORDS_KEY]: templeCoords,
    })

    // User changes location to Chilkur
    const editMetadata: Record<string, string> = {
      location: 'Chilkur Balaji Temple',
    }
    const cleanMeta: Record<string, unknown> = {
      location: 'Chilkur Balaji Temple',
    }

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)
    expect(resolved[COORDS_KEY]).toBeUndefined()
    expect(resolved.location).toBe('Chilkur Balaji Temple')
  })

  it('invalidates coordinates when address field is cleared by user', () => {
    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      [COORDS_KEY]: sampleCoords,
    })

    // User emptied the address input in the form
    const editMetadata: Record<string, string> = {
      address: '',
    }
    const cleanMeta: Record<string, unknown> = {}

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)
    expect(resolved[COORDS_KEY]).toBeUndefined()
    expect(resolved.address).toBeUndefined()
  })

  it('preserves coordinates when address is equivalent after normalization', () => {
    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      [COORDS_KEY]: sampleCoords,
    })

    // User changes casing and adds extra surrounding spaces
    const editMetadata: Record<string, string> = {
      address: '  himayatnagar,   hyderabad  ',
    }
    const cleanMeta: Record<string, unknown> = {
      address: '  himayatnagar,   hyderabad  ',
    }

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)
    expect(resolved[COORDS_KEY]).toEqual(sampleCoords)
  })

  it('keeps branch coordinates independent and completely unaffected by item metadata edits', () => {
    const branchCoords: VaultCoords = {
      lat: 17.44,
      lng: 78.38,
      provenance: 'geocoding',
      addressSnapshot: 'Gachibowli',
      resolvedAt: '2026-09-01T00:00:00.000Z',
    }
    const branch: FoodSpotBranch = {
      id: 'branch-1',
      name: 'Gachibowli Branch',
      address: 'Gachibowli',
      mapUrl: '',
      coords: branchCoords,
    }

    const item = makeItem({
      address: 'Himayatnagar, Hyderabad',
      __branches: [branch],
      [COORDS_KEY]: sampleCoords,
    })

    // User changes main item address to a different address
    const editMetadata: Record<string, string> = {
      address: 'Secunderabad',
    }
    const cleanMeta: Record<string, unknown> = {
      address: 'Secunderabad',
    }

    const resolved = resolveItemSaveMetadata(item, cleanMeta, editMetadata)

    // Main item coords are invalidated due to the address change
    expect(resolved[COORDS_KEY]).toBeUndefined()

    // Branch coordinates remain completely intact and untouched!
    const branches = resolved.__branches as FoodSpotBranch[]
    expect(branches).toHaveLength(1)
    expect(branches[0].id).toBe('branch-1')
    expect(branches[0].coords).toEqual(branchCoords)
  })
})

