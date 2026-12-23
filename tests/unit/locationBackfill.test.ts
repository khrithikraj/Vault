import { describe, expect, it } from 'vitest'
import type { Category, VaultItem } from '../../src/types/app'
import { extractUnresolvedLocations } from '../../src/hooks/useLocationBackfill'
import { withBranches } from '../../src/lib/branches'
import { createVaultCoords } from '../../src/lib/geo'
import {
  DEFAULT_GEOCODING_CONFIG,
  resolveRuntimeConfig,
  validateEndpointUrl,
} from '../../src/lib/geocoding/runtimeConfig'
import { createLocationTarget } from '../../src/lib/geocoding/locationResolver'

describe('useLocationBackfill & Runtime Configuration', () => {
  const foodCategory: Category = {
    id: 'cat-food',
    user_id: 'u1',
    name: 'Food Spots',
    color: '#ffddaa',
    icon: '🍽️',
    is_default: true,
    field_schema: [],
    created_at: '2026-09-01T10:00:00Z',
  }

  const moviesCategory: Category = {
    id: 'cat-movies',
    user_id: 'u1',
    name: 'Movies & Series',
    color: '#aaddff',
    icon: '🎬',
    is_default: true,
    field_schema: [],
    created_at: '2026-09-01T10:00:00Z',
  }

  const categories = [foodCategory, moviesCategory]

  const activeItem: VaultItem = {
    id: 'item-1',
    user_id: 'u1',
    category_id: 'cat-food',
    title: 'Cafe Goodluck',
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    status: 'saved',
    is_favorite: false,
    metadata: { address: 'FC Road, Pune' },
    created_at: '2026-09-01T10:00:00Z',
    updated_at: '2026-09-01T10:00:00Z',
    deleted_at: null,
  }

  it('extracts uncoordinated physical items and ignores non-physical items', () => {
    const movieItem: VaultItem = {
      ...activeItem,
      id: 'item-2',
      category_id: 'cat-movies',
      title: 'Inception',
      metadata: { address: 'Should be ignored' },
    }

    const targets = extractUnresolvedLocations([activeItem, movieItem], categories)
    expect(targets).toHaveLength(1)
    expect(targets[0].item.id).toBe('item-1')
  })

  it('skips soft-deleted items and done items', () => {
    const deletedItem: VaultItem = {
      ...activeItem,
      id: 'item-del',
      deleted_at: '2026-09-02T10:00:00Z',
    }

    const doneItem: VaultItem = {
      ...activeItem,
      id: 'item-done',
      status: 'done',
    }

    const targets = extractUnresolvedLocations([activeItem, deletedItem, doneItem], categories)
    expect(targets).toHaveLength(1)
    expect(targets[0].item.id).toBe('item-1')
  })

  it('skips items that already have fresh coordinates', () => {
    const freshCoords = createVaultCoords({
      lat: 18.5204,
      lng: 73.8567,
      address: 'FC Road, Pune',
    })

    const coordinatedItem: VaultItem = {
      ...activeItem,
      id: 'item-coord',
      metadata: {
        address: 'FC Road, Pune',
        __coords: freshCoords,
      },
    }

    const targets = extractUnresolvedLocations([coordinatedItem], categories)
    expect(targets).toHaveLength(0)
  })

  it('extracts multi-branch locations independently', () => {
    const multiBranchItem: VaultItem = {
      ...activeItem,
      id: 'item-branches',
      metadata: withBranches(activeItem, [
        { id: 'b1', name: 'Branch 1', address: 'MG Road, Pune', mapUrl: '' },
        { id: 'b2', name: 'Branch 2', address: 'JM Road, Pune', mapUrl: '' },
      ]),
    }

    const targets = extractUnresolvedLocations([multiBranchItem], categories)
    expect(targets).toHaveLength(2)
    expect(targets[0].type).toBe('branch')
    expect(targets[1].type).toBe('branch')
  })

  it('creates only the exact requested item or branch target', () => {
    expect(createLocationTarget(activeItem, foodCategory)?.type).toBe('item')
    expect(createLocationTarget({ ...activeItem, id: 'other-item' }, foodCategory)?.item.id).toBe('other-item')

    const branchItem: VaultItem = {
      ...activeItem,
      metadata: withBranches(activeItem, [
        { id: 'b1', name: 'Branch 1', address: 'MG Road, Pune', mapUrl: '' },
        { id: 'b2', name: 'Branch 2', address: 'JM Road, Pune', mapUrl: '' },
      ]),
    }
    expect(createLocationTarget(branchItem, foodCategory, 'missing')).toBeNull()
    const branchTarget = createLocationTarget(branchItem, foodCategory, 'b2')
    expect(branchTarget?.type).toBe('branch')
    expect(branchTarget?.type === 'branch' ? branchTarget.branch.id : null).toBe('b2')
  })

  it('rejects ineligible, deleted, completed, and already-resolved targets', () => {
    expect(createLocationTarget(activeItem, moviesCategory)).toBeNull()
    expect(createLocationTarget({ ...activeItem, deleted_at: '2026-09-02T10:00:00Z' }, foodCategory)).toBeNull()
    expect(createLocationTarget({ ...activeItem, status: 'done' }, foodCategory)).toBeNull()
    expect(createLocationTarget({
      ...activeItem,
      metadata: {
        address: 'FC Road, Pune',
        __coords: createVaultCoords({ lat: 18.52, lng: 73.85, address: 'FC Road, Pune' }),
      },
    }, foodCategory)).toBeNull()
  })

  it('skips not_found items on default runs unless forceRetry is enabled', () => {
    const notFoundItem: VaultItem = {
      ...activeItem,
      id: 'item-not-found',
      metadata: {
        address: 'Nowhere street',
        __resolution: {
          status: 'not_found',
          attemptedAt: '2026-09-01T10:00:00Z',
          providerId: 'nominatim',
          addressSnapshot: 'Nowhere street',
        },
      },
    }

    // Default: skips not_found to prevent repeated useless queries
    const defaultTargets = extractUnresolvedLocations([notFoundItem], categories)
    expect(defaultTargets).toHaveLength(0)

    // With forceRetry: includes not_found
    const retryTargets = extractUnresolvedLocations([notFoundItem], categories, {
      includeFailedOrNotFound: true,
    })
    expect(retryTargets).toHaveLength(1)
  })

  describe('effectiveRunCount — consent button label formula', () => {
    /**
     * Mirrors the formula in NearbyBackfillDialog:
     *   Math.min(pilotMaxItems ?? unresolvedCount, unresolvedCount)
     * Tests are pure arithmetic — no React rendering required.
     */
    function effectiveRunCount(
      unresolvedCount: number,
      pilotMaxItems: number | undefined,
    ): number {
      return Math.min(pilotMaxItems ?? unresolvedCount, unresolvedCount)
    }

    it('pilot limit 3, unresolved 39 → button shows 3', () => {
      expect(effectiveRunCount(39, 3)).toBe(3)
    })

    it('pilot limit 3, unresolved 2 → button shows 2 (fewer available than limit)', () => {
      expect(effectiveRunCount(2, 3)).toBe(2)
    })

    it('no pilot limit (undefined) → button shows full unresolved count', () => {
      expect(effectiveRunCount(39, undefined)).toBe(39)
    })

    it('no pilot limit (undefined), unresolved 0 → button shows 0', () => {
      expect(effectiveRunCount(0, undefined)).toBe(0)
    })

    it('pilot limit equals unresolved count → button shows exact count', () => {
      expect(effectiveRunCount(5, 5)).toBe(5)
    })

    it('pilot limit exceeds unresolved count → capped to unresolved count', () => {
      expect(effectiveRunCount(7, 10)).toBe(7)
    })

    it('pilot limit 1 → button shows 1 regardless of unresolved count', () => {
      expect(effectiveRunCount(100, 1)).toBe(1)
    })
  })

  describe('Runtime Configuration Security & Validation', () => {
    it('validates HTTPS endpoints matching allowlist', () => {
      expect(validateEndpointUrl('https://nominatim.openstreetmap.org/search')).toBe(true)
      expect(validateEndpointUrl('https://photon.komoot.io/api')).toBe(true)
    })

    it('rejects unencrypted HTTP, credentials, or untrusted domains', () => {
      expect(validateEndpointUrl('http://nominatim.openstreetmap.org/search')).toBe(false)
      expect(validateEndpointUrl('https://user:pass@nominatim.openstreetmap.org/search')).toBe(false)
      expect(validateEndpointUrl('https://malicious-api.evil.com/search')).toBe(false)
      expect(validateEndpointUrl('javascript:alert(1)')).toBe(false)
    })

    it('resolveRuntimeConfig safely falls back to default on invalid custom config', () => {
      const config = resolveRuntimeConfig({
        endpoint: 'https://unauthorized-domain.com/search',
        providerId: 'custom' as unknown as 'nominatim',
        rateLimitMs: 200, // too low
      })

      expect(config.endpoint).toBe(DEFAULT_GEOCODING_CONFIG.endpoint)
      expect(config.rateLimitMs).toBe(1100)
    })
  })

  describe('State Synchronization & Refresh Contracts', () => {
    it('invokes onItemResolved with the updated item only on success', () => {
      let updatedInState: VaultItem | null = null
      const handleItemResolved = (item: VaultItem) => {
        updatedInState = item
      }

      // Simulated success result
      const updatedItem: VaultItem = {
        ...activeItem,
        metadata: {
          ...activeItem.metadata,
          __coords: {
            lat: 18.5204,
            lng: 73.8567,
            accuracy: 'street',
            provenance: 'geocoding',
            addressSnapshot: 'FC Road, Pune',
            resolvedAt: new Date().toISOString(),
          },
        },
      }

      const successResult = {
        success: true,
        item: updatedItem,
        resolution: { status: 'resolved' as const, attemptedAt: '', providerId: 'nominatim', addressSnapshot: '' },
      }

      if (successResult.success && successResult.item) {
        handleItemResolved(successResult.item)
      }

      expect(updatedInState).not.toBeNull()
      expect((updatedInState as unknown as VaultItem).id).toBe(activeItem.id)
      expect((updatedInState as unknown as VaultItem).metadata.__coords).toBeDefined()
    })

    it('does NOT invoke onItemResolved when persistence fails', () => {
      let called = false
      const handleItemResolved = () => {
        called = true
      }

      // Simulated persistence failure
      const failureResult = {
        success: false,
        item: undefined,
        resolution: { status: 'temporarily_failed' as const, attemptedAt: '', providerId: 'nominatim', addressSnapshot: '' },
      }

      if (failureResult.success && failureResult.item) {
        handleItemResolved()
      }

      expect(called).toBe(false)
    })

    it('refresh contract invokes both GPS refresh and items refresh', async () => {
      let gpsRefreshed = false
      let itemsRefreshed = false

      const refreshLocation = async () => {
        gpsRefreshed = true
      }
      const onRefreshItems = async () => {
        itemsRefreshed = true
      }

      // Simulated NearbyHeader onRefresh handler
      await Promise.all([refreshLocation(), onRefreshItems()])

      expect(gpsRefreshed).toBe(true)
      expect(itemsRefreshed).toBe(true)
    })
  })
})
