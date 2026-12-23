/**
 * Phase 4C-D — Pilot limit enforcement tests.
 *
 * These tests verify that extractUnresolvedLocations respects maxItems and
 * that the queue populated by startBackfill cannot exceed the authorized limit.
 *
 * No network requests, no Supabase writes, no geocoding.
 */
import { describe, expect, it } from 'vitest'
import {
  APPROVED_PILOT_TARGETS,
  extractUnresolvedLocations,
} from '../../src/hooks/useLocationBackfill'
import type { Category, VaultItem } from '../../src/types/app'

// ---------------------------------------------------------------------------
// Minimal fixtures
// ---------------------------------------------------------------------------

function makeCategory(id: string, name: string): Category {
  return {
    id,
    name,
    user_id: 'user-1',
    color: '#000000',
    icon: '📍',
    is_default: false,
    field_schema: [],
    created_at: '2024-01-01T00:00:00Z',
  }
}

/** Eligible categories used by the pilot */
const CAT_FOOD: Category = makeCategory('cat-food', 'Food Spots')
const CAT_TEMPLE: Category = makeCategory('cat-temple', 'Temples')
const CAT_VISIT: Category = makeCategory('cat-visit', 'Places To Visit')
/** Non-eligible category */
const CAT_WATCH: Category = makeCategory('cat-watch', 'Watch')

const categories: Category[] = [CAT_FOOD, CAT_TEMPLE, CAT_VISIT, CAT_WATCH]

function makeItem(
  id: string,
  categoryId: string,
  overrides: Partial<VaultItem> = {},
): VaultItem {
  return {
    id,
    title: `Item ${id}`,
    category_id: categoryId,
    status: 'saved',
    deleted_at: null,
    is_favorite: false,
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    user_id: 'user-1',
    metadata: { address: `${id} Main St, City` },
    ...overrides,
  } as VaultItem
}

// 10 eligible unresolved items across three eligible categories
const eligibleItems: VaultItem[] = [
  makeItem('f1', CAT_FOOD.id),
  makeItem('f2', CAT_FOOD.id),
  makeItem('f3', CAT_FOOD.id),
  makeItem('f4', CAT_FOOD.id),
  makeItem('t1', CAT_TEMPLE.id),
  makeItem('t2', CAT_TEMPLE.id),
  makeItem('t3', CAT_TEMPLE.id),
  makeItem('v1', CAT_VISIT.id),
  makeItem('v2', CAT_VISIT.id),
  makeItem('v3', CAT_VISIT.id),
]

// 2 ineligible items (non-physical category)
const ineligibleItems: VaultItem[] = [
  makeItem('w1', CAT_WATCH.id),
  makeItem('w2', CAT_WATCH.id),
]

const allItems = [...eligibleItems, ...ineligibleItems]

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('extractUnresolvedLocations — pilot maxItems enforcement', () => {
  it('returns ALL eligible unresolved targets when maxItems is not set', () => {
    const targets = extractUnresolvedLocations(allItems, categories)
    expect(targets.length).toBe(10)
  })

  it('returns exactly maxItems targets when more eligible items exist', () => {
    const targets = extractUnresolvedLocations(allItems, categories, { maxItems: 3 })
    expect(targets.length).toBe(3)
  })

  it('returns fewer than maxItems when only N < maxItems items are unresolved', () => {
    const twoItems = [makeItem('x1', CAT_FOOD.id), makeItem('x2', CAT_TEMPLE.id)]
    const targets = extractUnresolvedLocations(twoItems, [CAT_FOOD, CAT_TEMPLE], { maxItems: 3 })
    // Only 2 items exist — must NOT pad to 3
    expect(targets.length).toBe(2)
  })

  it('never includes ineligible categories even under maxItems', () => {
    const targets = extractUnresolvedLocations(ineligibleItems, categories, { maxItems: 5 })
    expect(targets.length).toBe(0)
  })

  it('enforces maxItems: 1 — returns exactly 1 target', () => {
    const targets = extractUnresolvedLocations(eligibleItems, categories, { maxItems: 1 })
    expect(targets.length).toBe(1)
  })

  it('maxItems: 0 is treated as "no limit" (guard: slice(0,0) would be empty; we guard against that)', () => {
    // Per implementation: `if (typeof options?.maxItems === 'number' && options.maxItems > 0)`
    // So maxItems: 0 must NOT apply the slice.
    const targets = extractUnresolvedLocations(eligibleItems, categories, { maxItems: 0 })
    expect(targets.length).toBe(10)
  })

  it('soft-deleted items are excluded even if maxItems would allow them', () => {
    const deletedItem = makeItem('del1', CAT_FOOD.id, { deleted_at: '2024-06-01T00:00:00Z' })
    const mixedItems = [deletedItem, ...eligibleItems]
    const targets = extractUnresolvedLocations(mixedItems, categories, { maxItems: 3 })
    // All 3 must come from non-deleted eligible items
    expect(targets.length).toBe(3)
    for (const t of targets) {
      expect(t.item.deleted_at).toBeNull()
    }
  })

  it('already-resolved items (fresh coords) are excluded before applying the slice', () => {
    // Create an item with fresh coords (areCoordsFresh will return true)
    const resolvedItem = makeItem('res1', CAT_FOOD.id, {
      metadata: {
        address: 'Resolved St, City',
        __coords: {
          lat: 12.9716,
          lng: 77.5946,
          accuracy: 'venue',
          source: 'nominatim',
          resolvedFor: 'Resolved St, City',
          resolvedAt: new Date().toISOString(),
        },
      },
    })
    // 10 eligible + 1 resolved → only 10 unresolved
    const mixedItems = [...eligibleItems, resolvedItem]
    const targets = extractUnresolvedLocations(mixedItems, categories, { maxItems: 5 })
    expect(targets.length).toBe(5)
    // None of the 5 should be the resolved item
    for (const t of targets) {
      expect(t.item.id).not.toBe('res1')
    }
  })

  it('remaining locations after a pilot-limited extraction still return full set without limit', () => {
    // Simulate: pilot ran with maxItems:3, later user views full unresolved count
    const pilotTargets = extractUnresolvedLocations(eligibleItems, categories, { maxItems: 3 })
    const fullTargets = extractUnresolvedLocations(eligibleItems, categories)
    // After pilot run, the hook doesn't mutate items in place —
    // so both calls operate on the same unmodified data.
    // Full list must be larger than the pilot-limited slice.
    expect(pilotTargets.length).toBe(3)
    expect(fullTargets.length).toBe(10)
    expect(fullTargets.length).toBeGreaterThan(pilotTargets.length)
  })
})

describe('pilot limit — queue cannot contain a 4th location', () => {
  it('a maxItems:3 extraction result has at most 3 entries in the queue array', () => {
    // This mirrors what startBackfill does: it populates queueRef.current = targets
    const targets = extractUnresolvedLocations(allItems, categories, { maxItems: 3 })
    // The queue is exactly this array — verify it cannot grow past 3
    expect(targets.length).toBeLessThanOrEqual(3)
    // Confirm items are distinct
    const ids = targets.map((t) => t.item.id)
    const unique = new Set(ids)
    expect(unique.size).toBe(ids.length)
  })

  it('processQueue-style iteration over a 3-item queue never reaches index 3', () => {
    const targets = extractUnresolvedLocations(eligibleItems, categories, { maxItems: 3 })
    let processedCount = 0
    for (let i = 0; i < targets.length; i++) {
      processedCount++
    }
    // Loop terminates after 3 items; a 4th index is never reached
    expect(processedCount).toBe(3)
    expect(targets[3]).toBeUndefined()
  })
})

describe('pilot allowlist enforcement & safety', () => {
  const pistaHouse = makeItem('pista-1', CAT_VISIT.id, {
    title: 'Pista house',
    metadata: {
      location:
        'Pista house Anantapur, Sy No.146-3, Rudrampeta bypass Banglore highway, near, Service Rd, beside Maruti suzuki showroom, Kakkalapalle Rural, Andhra Pradesh 515004',
    },
  })

  const circa11 = makeItem('circa-1', CAT_FOOD.id, {
    title: 'Circa 11',
    metadata: {
      address: '957, 12th Main Rd, Sodepur, Appareddipalya, Indiranagar, Bengaluru, Karnataka 560008',
    },
  })

  const thomsBakery = makeItem('6dc54e3d-71b6-4a01-b6ff-23406a06056a', CAT_FOOD.id, {
    title: "Thom's Bakery",
    metadata: {
      address: '1/2, Wheeler Rd, Cleveland Town, Fraser Town, Bengaluru, Karnataka 560005',
    },
  })

  const someshwaraTemple = makeItem('910d0c41-c772-4671-82ad-ea1c9e23521a', CAT_TEMPLE.id, {
    title: 'Sri Someshwara Swamy Temple',
    metadata: {
      location: 'Sri, Someshwara Temple Rd, Halasuru, Someshwarpura, Bengaluru, Karnataka 560008',
      __coords: {
        lat: 12.9752413,
        lng: 77.6247184,
        accuracy: 'street',
        provenance: 'geocoding',
        addressSnapshot:
          'Sri, Someshwara Temple Rd, Halasuru, Someshwarpura, Bengaluru, Karnataka 560008',
        resolvedAt: '2026-11-09T06:26:55.637Z',
      },
      __resolution: {
        status: 'resolved',
        accuracy: 'street',
        addressSnapshot:
          'Sri, Someshwara Temple Rd, Halasuru, Someshwarpura, Bengaluru, Karnataka 560008',
        attemptedAt: '2026-11-09T06:26:55.089Z',
        providerId: 'nominatim',
      },
    },
  })

  const variarBakery = makeItem('54fc07fc-6bac-4103-a168-3c0b45eaf5f6', CAT_FOOD.id, {
    title: 'O.G. Variar and Sons, Variar Bakery',
    metadata: {
      __branches: [
        {
          id: 'c34d6f73-5833-4275-bd7a-7df49f7a0c33',
          name: 'O.G. Variar and Sons, Variar Bakery',
          address:
            'O.G. Variar and Sons, Variar Bakery, 68, 12th Main Road, 2nd Block Behind ESI Hospital, 231, 38th Cross Rd, opp. to Anjaneya Swamy Temple, 2nd Block, Rajajinagar, Bengaluru, Karnataka 560010',
          mapUrl: '',
        },
        {
          id: '838380bd-4da3-456a-8e68-fb04063b5986',
          name: 'Branch 2',
          address: '59th Cross, 20th Main, Rajajinagar',
          mapUrl: '',
        },
      ],
    },
  })

  it('enforces exact pilot allowlist — only allowlisted items are returned', () => {
    const all = [pistaHouse, circa11, thomsBakery, someshwaraTemple, variarBakery]
    const targets = extractUnresolvedLocations(all, categories, {
      pilotAllowlist: APPROVED_PILOT_TARGETS,
    })
    // Someshwara Temple is already resolved, so only Thom's Bakery and Variar Branch 0 qualify
    expect(targets.length).toBe(2)
    expect(targets.some((t) => t.item.id === thomsBakery.id)).toBe(true)
    expect(
      targets.some(
        (t) =>
          t.type === 'branch' && t.branch.id === 'c34d6f73-5833-4275-bd7a-7df49f7a0c33',
      ),
    ).toBe(true)
  })

  it('resolved allowlisted items are skipped', () => {
    const all = [someshwaraTemple]
    const targets = extractUnresolvedLocations(all, categories, {
      pilotAllowlist: APPROVED_PILOT_TARGETS,
    })
    expect(targets.length).toBe(0)
  })

  it('missing allowlisted items are not substituted with other items', () => {
    // Only Pista house and Circa 11 exist — none of the allowlisted items exist
    const all = [pistaHouse, circa11]
    const targets = extractUnresolvedLocations(all, categories, {
      pilotAllowlist: APPROVED_PILOT_TARGETS,
    })
    expect(targets.length).toBe(0)
  })

  it('Pista house and Circa 11 are excluded from this pilot', () => {
    const all = [pistaHouse, circa11, thomsBakery]
    const targets = extractUnresolvedLocations(all, categories, {
      pilotAllowlist: APPROVED_PILOT_TARGETS,
    })
    expect(targets.length).toBe(1)
    expect(targets[0].item.id).toBe(thomsBakery.id)
    expect(targets.some((t) => t.item.id === pistaHouse.id)).toBe(false)
    expect(targets.some((t) => t.item.id === circa11.id)).toBe(false)
  })

  it('address-only items remain eligible for future consent-based resolution', () => {
    // Without allowlist, address-only items like Pista house (Places To Visit) are eligible
    const targets = extractUnresolvedLocations([pistaHouse], categories)
    expect(targets.length).toBe(1)
    expect(targets[0].item.id).toBe(pistaHouse.id)
    expect(targets[0].address).toBe(pistaHouse.metadata.location)
  })
})
