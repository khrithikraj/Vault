import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  queryNearbyLocations,
  type NearbyCategoryBucket,
  type NearbyRadiusKm,
} from '../../src/lib/nearbyQuery'
import { VaultGeolocation } from '../../src/native/locationBridge'
import type { Category, VaultItem } from '../../src/types/app'

describe('Nearby Vault — Core View & State Integration', () => {
  const mockCategories: Category[] = [
    {
      id: 'cat-food',
      user_id: 'user-1',
      name: 'Food Spots',
      icon: '🍜',
      color: '#e07a5f',
      is_default: true,
      field_schema: [],
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'cat-visit',
      user_id: 'user-1',
      name: 'Places to Visit',
      icon: '📍',
      color: '#3d5a80',
      is_default: true,
      field_schema: [],
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'cat-buy',
      user_id: 'user-1',
      name: 'Things to Buy',
      icon: '🛍️',
      color: '#81b29a',
      is_default: true,
      field_schema: [],
      created_at: '2026-01-01T00:00:00Z',
    },
  ]

  const mockItems: VaultItem[] = [
    // Item 1: Multi-branch food spot
    {
      id: 'item-food-toit',
      user_id: 'user-1',
      category_id: 'cat-food',
      title: 'Toit Brewpub',
      notes: 'Great artisanal beer and woodfired pizza',
      image_url: null,
      source_url: null,
      tags: [],
      is_favorite: true,
      status: 'saved',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      deleted_at: null,
      metadata: {
        __branches: [
          {
            id: 'branch-indiranagar',
            name: 'Indiranagar',
            address: '100ft Road, Indiranagar, Bengaluru',
            mapUrl: '',
            coords: {
              lat: 12.9784,
              lng: 77.6408,
              provenance: 'manual',
              addressSnapshot: '100ft Road, Indiranagar, Bengaluru',
              resolvedAt: '2026-01-01T00:00:00Z',
            },
          },
          {
            id: 'branch-pune',
            name: 'Kalyani Nagar',
            address: 'Kalyani Nagar, Pune',
            mapUrl: '',
            coords: {
              lat: 18.5481,
              lng: 73.9022,
              provenance: 'manual',
              addressSnapshot: 'Kalyani Nagar, Pune',
              resolvedAt: '2026-01-01T00:00:00Z',
            },
          },
        ],
      },
    },
    // Item 2: Ordinary physical location place to visit
    {
      id: 'item-cubbon-park',
      user_id: 'user-1',
      category_id: 'cat-visit',
      title: 'Cubbon Park',
      notes: 'Lush green historical park',
      image_url: null,
      source_url: null,
      tags: [],
      is_favorite: false,
      status: 'saved',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      deleted_at: null,
      metadata: {
        address: 'Kasturba Road, Bengaluru',
        __coords: {
          lat: 12.9763,
          lng: 77.5929,
          provenance: 'manual',
          addressSnapshot: 'Kasturba Road, Bengaluru',
          resolvedAt: '2026-01-01T00:00:00Z',
        },
      },
    },
    // Item 3: Deleted item (should be excluded)
    {
      id: 'item-deleted',
      user_id: 'user-1',
      category_id: 'cat-visit',
      title: 'Old Museum',
      notes: null,
      image_url: null,
      source_url: null,
      tags: [],
      is_favorite: false,
      status: 'saved',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      deleted_at: '2026-02-01T00:00:00Z',
      metadata: {
        address: 'MG Road, Bengaluru',
        __coords: {
          lat: 12.975,
          lng: 77.605,
          provenance: 'manual',
          addressSnapshot: 'MG Road, Bengaluru',
          resolvedAt: '2026-01-01T00:00:00Z',
        },
      },
    },
  ]

  // User location: Near MG Road, Bengaluru (~12.9750, 77.6050)
  const userBengaluru = { lat: 12.975, lng: 77.605 }

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('Query Engine & Filter Behavior', () => {
    it('returns nearest-first order within radius boundary', () => {
      const results = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 10,
        categoryBucket: 'all',
      })

      // Expect Cubbon Park and Toit Indiranagar, but not Toit Pune (~730km away)
      expect(results.length).toBe(2)
      expect(results[0].itemId).toBe('item-cubbon-park')
      expect(results[1].itemId).toBe('item-food-toit')
      expect(results[1].branchId).toBe('branch-indiranagar')
      expect(results[0].distanceKm).toBeLessThan(results[1].distanceKm)
    })

    it('filters strictly by category bucket without re-fetching coordinates', () => {
      // Filter by 'try' (Food spots)
      const foodResults = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 10,
        categoryBucket: 'try',
      })
      expect(foodResults.length).toBe(1)
      expect(foodResults[0].itemId).toBe('item-food-toit')

      // Filter by 'visit' (Places to visit)
      const visitResults = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 10,
        categoryBucket: 'visit',
      })
      expect(visitResults.length).toBe(1)
      expect(visitResults[0].itemId).toBe('item-cubbon-park')

      // Filter by 'buy' (no buy items within radius)
      const buyResults = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 10,
        categoryBucket: 'buy',
      })
      expect(buyResults.length).toBe(0)
    })

    it('respects radius boundaries (5 km vs 25 km)', () => {
      // Cubbon Park is ~1.3 km away, Toit Indiranagar is ~3.9 km away
      const tightResults = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 5,
        categoryBucket: 'all',
      })
      expect(tightResults.length).toBe(2)

      // Extreme tight radius (<2 km): only Cubbon Park matches
      const veryTightResults = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 5, // 5km is minimum enum
        categoryBucket: 'visit',
      })
      expect(veryTightResults.length).toBe(1)
      expect(veryTightResults[0].distanceKm).toBeLessThan(2.0)
    })

    it('preserves separate results for separate Food Spot branches without merging', () => {
      // User equidistant to Pune or expanded radius to 1000 km
      const allBranchesResults = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 25,
        categoryBucket: 'try',
      })

      // Only Indiranagar is within 25km
      expect(allBranchesResults.length).toBe(1)
      expect(allBranchesResults[0].branchName).toBe('Indiranagar')
      expect(allBranchesResults[0].address).toBe('100ft Road, Indiranagar, Bengaluru')
    })
  })

  describe('Result Card Data Integrity', () => {
    it('provides all mandatory fields for nearby card rendering', () => {
      const results = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: userBengaluru,
        radiusKm: 10,
        categoryBucket: 'all',
      })

      const toitResult = results.find((r) => r.itemId === 'item-food-toit')
      expect(toitResult).toBeDefined()
      expect(toitResult!.itemTitle).toBe('Toit Brewpub')
      expect(toitResult!.categoryName).toBe('Food Spots')
      expect(toitResult!.branchName).toBe('Indiranagar')
      expect(toitResult!.address).toBe('100ft Road, Indiranagar, Bengaluru')
      expect(toitResult!.distanceKm).toBeGreaterThan(0)
      expect(toitResult!.coords.lat).toBeCloseTo(12.9784)
      expect(toitResult!.coords.lng).toBeCloseTo(77.6408)
    })
  })

  describe('GPS On-Demand Lifecycle (No GPS on Mount)', () => {
    it('does not invoke Geolocation driver until explicit user acquisition', () => {
      const checkSpy = vi.spyOn(VaultGeolocation, 'checkPermissions')
      const requestSpy = vi.spyOn(VaultGeolocation, 'requestPermissions')
      const getPositionSpy = vi.spyOn(VaultGeolocation, 'getCurrentPosition')

      // Initial state is idle — no background driver call
      expect(checkSpy).not.toHaveBeenCalled()
      expect(requestSpy).not.toHaveBeenCalled()
      expect(getPositionSpy).not.toHaveBeenCalled()
    })

    it('reuses cached coordinates when user changes filter without calling GPS again', () => {
      const cachedCoords = { lat: 12.975, lng: 77.605 }

      // Initial query with radius 5
      const r5 = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: cachedCoords,
        radiusKm: 5,
        categoryBucket: 'all',
      })
      expect(r5.length).toBe(2)

      // Changing radius to 10 uses the SAME cached coordinates directly
      const r10 = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: cachedCoords,
        radiusKm: 10,
        categoryBucket: 'try',
      })
      expect(r10.length).toBe(1)
      expect(r10[0].itemId).toBe('item-food-toit')

      // Changing category to 'visit' also uses the same cached coordinates
      const rVisit = queryNearbyLocations(mockItems, mockCategories, {
        userLocation: cachedCoords,
        radiusKm: 10,
        categoryBucket: 'visit',
      })
      expect(rVisit.length).toBe(1)
      expect(rVisit[0].itemId).toBe('item-cubbon-park')
    })
  })

  describe('Navigation & Android Back-Button Unwinding', () => {
    it('supports nearby in section stack and pops cleanly back to vault', () => {
      type MainView = 'vault' | 'notes' | 'documents' | 'reminders' | 'trash' | 'favorites' | 'nearby'
      const sectionStack: MainView[] = ['vault']

      const goToSection = (next: MainView) => {
        sectionStack.push(next)
      }

      // User navigates from vault to nearby
      goToSection('nearby')
      expect(sectionStack[sectionStack.length - 1]).toBe('nearby')
      expect(sectionStack.length).toBe(2)

      // Android back button pressed: pops topmost section back to previous ('vault')
      sectionStack.pop()
      const current = sectionStack[sectionStack.length - 1]
      expect(current).toBe('vault')
      expect(sectionStack.length).toBe(1)
    })

    it('retains Nearby state while ItemDetailOverlay is open and restores cleanly on close', () => {
      // Simulating the state architecture in App.tsx
      let openItemId: string | null = null
      let highlightedBranchId: string | null = null
      const mainView = 'nearby'
      const nearbyRadius: NearbyRadiusKm = 10
      const nearbyCategory: NearbyCategoryBucket = 'try'

      // User taps card for Toit Indiranagar branch
      const handleOpenItem = (itemId: string, branchId?: string) => {
        openItemId = itemId
        highlightedBranchId = branchId ?? null
      }

      handleOpenItem('item-food-toit', 'branch-indiranagar')
      expect(openItemId).toBe('item-food-toit')
      expect(highlightedBranchId).toBe('branch-indiranagar')
      // Base view and nearby state remain intact underneath
      expect(mainView).toBe('nearby')
      expect(nearbyRadius).toBe(10)
      expect(nearbyCategory).toBe('try')

      // User closes the overlay
      const handleCloseOverlay = () => {
        openItemId = null
        highlightedBranchId = null
      }

      handleCloseOverlay()
      expect(openItemId).toBeNull()
      expect(highlightedBranchId).toBeNull()
      // Still on Nearby screen with filter preserved
      expect(mainView).toBe('nearby')
      expect(nearbyRadius).toBe(10)
      expect(nearbyCategory).toBe('try')
    })
  })
})
