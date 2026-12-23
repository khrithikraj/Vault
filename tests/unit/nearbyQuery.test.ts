import { describe, expect, it } from 'vitest'
import type { Category, FoodSpotBranch, VaultCoords, VaultItem } from '../../src/types/app'
import {
  extractPhysicalLocations,
  queryNearbyLocations,
  resolveCategoryBucket,
  type NearbyRadiusKm,
} from '../../src/lib/nearbyQuery'
import { COORDS_KEY } from '../../src/lib/geo'
import { BRANCHES_KEY } from '../../src/lib/branches'

// Base user location for tests: Hyderabad center (near Secretariat)
const USER_LOC = { lat: 17.4065, lng: 78.4691 }

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-1',
    user_id: 'user-1',
    name: 'Food Spots',
    color: '#ffd9c3',
    icon: '🍜',
    is_default: true,
    field_schema: [],
    created_at: '2026-09-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeCoords(lat: number, lng: number, address: string): VaultCoords {
  return {
    lat,
    lng,
    provenance: 'manual',
    addressSnapshot: address,
    resolvedAt: '2026-09-01T00:00:00.000Z',
  }
}

function makeItem(metadata: Record<string, unknown> = {}, overrides: Partial<VaultItem> = {}): VaultItem {
  return {
    id: 'item-1',
    user_id: 'user-1',
    category_id: 'cat-1',
    title: 'Test Place',
    notes: 'Sample notes',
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

describe('Nearby Query Engine (Phase 3A)', () => {
  describe('resolveCategoryBucket', () => {
    it('maps every default canonical category to its appropriate action bucket', () => {
      expect(resolveCategoryBucket(makeCategory({ name: 'Food Spots' }))).toBe('try')
      expect(resolveCategoryBucket(makeCategory({ name: 'Things To Buy' }))).toBe('buy')
      expect(resolveCategoryBucket(makeCategory({ name: 'Shopping Wishlist' }))).toBe('buy')
      expect(resolveCategoryBucket(makeCategory({ name: 'Movies & Series' }))).toBe('watch')
      expect(resolveCategoryBucket(makeCategory({ name: 'Education Reels' }))).toBe('watch')
      expect(resolveCategoryBucket(makeCategory({ name: 'Temples' }))).toBe('visit')
      expect(resolveCategoryBucket(makeCategory({ name: 'Places To Visit' }))).toBe('visit')
    })

    it('handles trimming and case-insensitivity on canonical names', () => {
      expect(resolveCategoryBucket(makeCategory({ name: '  food spots  ' }))).toBe('try')
      expect(resolveCategoryBucket(makeCategory({ name: 'TEMPLES' }))).toBe('visit')
      expect(resolveCategoryBucket(makeCategory({ name: 'things to buy' }))).toBe('buy')
    })

    it('returns null for unknown custom categories so they are not misclassified', () => {
      expect(resolveCategoryBucket(makeCategory({ name: 'Weekend Treks' }))).toBeNull()
      expect(resolveCategoryBucket(makeCategory({ name: 'Random Notes' }))).toBeNull()
      expect(resolveCategoryBucket(makeCategory({ name: 'Bookstores' }))).toBeNull()
      expect(resolveCategoryBucket(null)).toBeNull()
      expect(resolveCategoryBucket(undefined)).toBeNull()
    })
  })

  describe('extractPhysicalLocations', () => {
    it('extracts location from single-address items with fresh coordinates', () => {
      const coords = makeCoords(17.41, 78.47, 'Basheerbagh, Hyderabad')
      const item = makeItem({
        location: 'Basheerbagh, Hyderabad',
        [COORDS_KEY]: coords,
      })

      const candidates = extractPhysicalLocations(item)
      expect(candidates).toHaveLength(1)
      expect(candidates[0].resultKey).toBe(`${item.id}:main`)
      expect(candidates[0].address).toBe('Basheerbagh, Hyderabad')
      expect(candidates[0].coords).toEqual(coords)
      expect(candidates[0].branchId).toBeUndefined()
    })

    it('includes completed items with a fresh physical location', () => {
      const coords = makeCoords(17.41, 78.47, 'Basheerbagh, Hyderabad')
      const item = makeItem(
        { location: 'Basheerbagh, Hyderabad', [COORDS_KEY]: coords },
        { status: 'done' },
      )

      const candidates = extractPhysicalLocations(item)
      expect(candidates).toHaveLength(1)
      expect(candidates[0].status).toBe('done')
    })

    it('excludes items with deleted_at !== null', () => {
      const coords = makeCoords(17.41, 78.47, 'Basheerbagh, Hyderabad')
      const item = makeItem(
        { location: 'Basheerbagh, Hyderabad', [COORDS_KEY]: coords },
        { deleted_at: '2026-10-01T00:00:00.000Z' },
      )

      expect(extractPhysicalLocations(item)).toHaveLength(0)
    })

    it('excludes items with stale coordinates', () => {
      const coords = makeCoords(17.41, 78.47, 'Old Address')
      const item = makeItem({
        address: 'New Address Changed by User',
        [COORDS_KEY]: coords,
      })

      expect(extractPhysicalLocations(item)).toHaveLength(0)
    })

    it('excludes items missing coordinates or address', () => {
      expect(extractPhysicalLocations(makeItem({ address: 'Somewhere' }))).toHaveLength(0)
      expect(
        extractPhysicalLocations(
          makeItem({ [COORDS_KEY]: makeCoords(17.41, 78.47, 'Somewhere') }),
        ),
      ).toHaveLength(0)
    })

    it('extracts every eligible branch from multi-branch items independently', () => {
      const branch1Coords = makeCoords(17.41, 78.47, 'Banjara Hills Rd 1')
      const branch2Coords = makeCoords(17.44, 78.38, 'Hitech City Phase 2')

      const branches: FoodSpotBranch[] = [
        { id: 'b1', name: 'Banjara Hills', address: 'Banjara Hills Rd 1', mapUrl: 'https://maps.google.com/1', coords: branch1Coords },
        { id: 'b2', name: 'Hitech City', address: 'Hitech City Phase 2', mapUrl: '', coords: branch2Coords },
        { id: 'b3', name: 'No Coords Branch', address: 'Secunderabad', mapUrl: '' }, // no coords
      ]

      const item = makeItem({
        address: 'Legacy Address', // parent legacy address should not duplicate
        [BRANCHES_KEY]: branches,
      })

      const candidates = extractPhysicalLocations(item)
      expect(candidates).toHaveLength(2)
      expect(candidates[0].resultKey).toBe(`${item.id}:b1`)
      expect(candidates[0].branchName).toBe('Banjara Hills')
      expect(candidates[0].coords).toEqual(branch1Coords)

      expect(candidates[1].resultKey).toBe(`${item.id}:b2`)
      expect(candidates[1].branchName).toBe('Hitech City')
      expect(candidates[1].coords).toEqual(branch2Coords)
    })
  })

  describe('queryNearbyLocations - Radius filtering & boundary conditions', () => {
    it('supports 5km, 10km, 15km, and 25km radius thresholds strictly', () => {
      // Benchmark distances from USER_LOC (17.4065, 78.4691):
      // Point A: ~3.8 km (inside 5km)
      const coords3_8km = makeCoords(17.4350, 78.4850, 'Point A (3.8km)')
      // Point B: ~7.6 km (inside 10km, outside 5km)
      const coords7_6km = makeCoords(17.4420, 78.5350, 'Point B (7.6km)')
      // Point C: ~13.2 km (inside 15km, outside 10km)
      const coords13_2km = makeCoords(17.4800, 78.5700, 'Point C (13.2km)')
      // Point D: ~21.5 km (inside 25km, outside 15km)
      const coords21_5km = makeCoords(17.5500, 78.6000, 'Point D (21.5km)')
      // Point E: ~32.0 km (outside 25km)
      const coords32km = makeCoords(17.6500, 78.6500, 'Point E (32km)')

      const items = [
        makeItem({ location: 'Point A (3.8km)', [COORDS_KEY]: coords3_8km }, { id: 'i-a', title: 'A' }),
        makeItem({ location: 'Point B (7.6km)', [COORDS_KEY]: coords7_6km }, { id: 'i-b', title: 'B' }),
        makeItem({ location: 'Point C (13.2km)', [COORDS_KEY]: coords13_2km }, { id: 'i-c', title: 'C' }),
        makeItem({ location: 'Point D (21.5km)', [COORDS_KEY]: coords21_5km }, { id: 'i-d', title: 'D' }),
        makeItem({ location: 'Point E (32km)', [COORDS_KEY]: coords32km }, { id: 'i-e', title: 'E' }),
      ]

      const categories = [makeCategory()]

      // 5km filter
      const res5 = queryNearbyLocations(items, categories, { userLocation: USER_LOC, radiusKm: 5 })
      expect(res5.map((r) => r.itemId)).toEqual(['i-a'])

      // 10km filter
      const res10 = queryNearbyLocations(items, categories, { userLocation: USER_LOC, radiusKm: 10 })
      expect(res10.map((r) => r.itemId)).toEqual(['i-a', 'i-b'])

      // 15km filter
      const res15 = queryNearbyLocations(items, categories, { userLocation: USER_LOC, radiusKm: 15 })
      expect(res15.map((r) => r.itemId)).toEqual(['i-a', 'i-b', 'i-c'])

      // 25km filter
      const res25 = queryNearbyLocations(items, categories, { userLocation: USER_LOC, radiusKm: 25 })
      expect(res25.map((r) => r.itemId)).toEqual(['i-a', 'i-b', 'i-c', 'i-d'])
      expect(res25.some((r) => r.itemId === 'i-e')).toBe(false)
    })

    it('includes location exactly on the radius boundary without rounding truncation', () => {
      const degreesForFiveKm = (5 / 6371) * (180 / Math.PI)
      const boundaryCoords = makeCoords(
        USER_LOC.lat + degreesForFiveKm,
        USER_LOC.lng,
        'Five kilometre boundary',
      )
      const outsideCoords = makeCoords(
        USER_LOC.lat + (5.001 / 6371) * (180 / Math.PI),
        USER_LOC.lng,
        'Outside boundary',
      )
      const items = [
        makeItem({ location: 'Five kilometre boundary', [COORDS_KEY]: boundaryCoords }, { id: 'boundary' }),
        makeItem({ location: 'Outside boundary', [COORDS_KEY]: outsideCoords }, { id: 'outside' }),
      ]

      const res = queryNearbyLocations(items, [makeCategory()], {
        userLocation: USER_LOC,
        radiusKm: 5,
      })
      expect(res).toHaveLength(1)
      expect(res[0].itemId).toBe('boundary')
      expect(res[0].distanceKm).toBeCloseTo(5, 10)
    })

    it('returns completed locations as nearby results', () => {
      const coords = makeCoords(17.41, 78.47, 'Completed place')
      const item = makeItem(
        { location: 'Completed place', [COORDS_KEY]: coords },
        { id: 'completed-place', status: 'done' },
      )

      const results = queryNearbyLocations([item], [makeCategory()], {
        userLocation: USER_LOC,
        radiusKm: 5,
      })

      expect(results).toHaveLength(1)
      expect(results[0].itemId).toBe('completed-place')
      expect(results[0].status).toBe('done')
    })
  })

  describe('queryNearbyLocations - Sorting & deterministic tie-breaking', () => {
    it('sorts results strictly nearest-first by distanceKm', () => {
      const nearCoords = makeCoords(17.41, 78.47, 'Near Spot (~0.4km)')
      const midCoords = makeCoords(17.43, 78.47, 'Mid Spot (~2.6km)')
      const farCoords = makeCoords(17.44, 78.47, 'Far Spot (~3.7km)')

      const items = [
        makeItem({ location: 'Far Spot (~3.7km)', [COORDS_KEY]: farCoords }, { id: 'i-far', title: 'Zebra Far' }),
        makeItem({ location: 'Near Spot (~0.4km)', [COORDS_KEY]: nearCoords }, { id: 'i-near', title: 'Alpha Near' }),
        makeItem({ location: 'Mid Spot (~2.6km)', [COORDS_KEY]: midCoords }, { id: 'i-mid', title: 'Beta Mid' }),
      ]

      const results = queryNearbyLocations(items, [makeCategory()], {
        userLocation: USER_LOC,
        radiusKm: 5,
      })

      expect(results.map((r) => r.itemId)).toEqual(['i-near', 'i-mid', 'i-far'])
      expect(results[0].distanceKm).toBeLessThan(results[1].distanceKm)
      expect(results[1].distanceKm).toBeLessThan(results[2].distanceKm)
    })

    it('breaks distance ties deterministically using itemTitle then branchName', () => {
      // Two items at the exact same coordinates (e.g. food court)
      const sameCoords = makeCoords(17.41, 78.47, 'Shared Food Court')

      const items = [
        makeItem({ address: 'Shared Food Court', [COORDS_KEY]: sameCoords }, { id: 'i-2', title: 'Subway' }),
        makeItem({ address: 'Shared Food Court', [COORDS_KEY]: sameCoords }, { id: 'i-1', title: 'Burger King' }),
      ]

      const results = queryNearbyLocations(items, [makeCategory()], {
        userLocation: USER_LOC,
        radiusKm: 5,
      })

      expect(results).toHaveLength(2)
      // Burger King precedes Subway alphabetically
      expect(results[0].itemTitle).toBe('Burger King')
      expect(results[1].itemTitle).toBe('Subway')
    })

    it('breaks branch ties on the same item alphabetically by branchName', () => {
      // Multiple branches at the same location
      const coords = makeCoords(17.41, 78.47, 'Shared Spot')
      const branches: FoodSpotBranch[] = [
        { id: 'b-z', name: 'Z Outlet', address: 'Shared Spot', mapUrl: '', coords },
        { id: 'b-a', name: 'A Outlet', address: 'Shared Spot', mapUrl: '', coords },
      ]

      const item = makeItem({ [BRANCHES_KEY]: branches }, { title: 'Same Place' })
      const results = queryNearbyLocations([item], [makeCategory()], {
        userLocation: USER_LOC,
        radiusKm: 5,
      })

      expect(results).toHaveLength(2)
      expect(results[0].branchName).toBe('A Outlet')
      expect(results[1].branchName).toBe('Z Outlet')
    })
  })

  describe('queryNearbyLocations - Category filtering & Custom categories', () => {
    it('filters by canonical category buckets (try, visit, buy, watch)', () => {
      const foodCat = makeCategory({ id: 'c-food', name: 'Food Spots' })
      const templeCat = makeCategory({ id: 'c-temple', name: 'Temples' })
      const buyCat = makeCategory({ id: 'c-buy', name: 'Things To Buy' })

      const coords = makeCoords(17.41, 78.47, 'Sample Address')

      const items = [
        makeItem({ address: 'Sample Address', [COORDS_KEY]: coords }, { id: 'i-food', category_id: 'c-food', title: 'Biryani House' }),
        makeItem({ location: 'Sample Address', [COORDS_KEY]: coords }, { id: 'i-temple', category_id: 'c-temple', title: 'Birla Mandir' }),
        makeItem({ address: 'Sample Address', [COORDS_KEY]: coords }, { id: 'i-buy', category_id: 'c-buy', title: 'Handloom Store' }),
      ]

      const cats = [foodCat, templeCat, buyCat]

      // Filter: 'try'
      const tryRes = queryNearbyLocations(items, cats, { userLocation: USER_LOC, radiusKm: 5, categoryBucket: 'try' })
      expect(tryRes.map((r) => r.itemId)).toEqual(['i-food'])

      // Filter: 'visit'
      const visitRes = queryNearbyLocations(items, cats, { userLocation: USER_LOC, radiusKm: 5, categoryBucket: 'visit' })
      expect(visitRes.map((r) => r.itemId)).toEqual(['i-temple'])

      // Filter: 'buy'
      const buyRes = queryNearbyLocations(items, cats, { userLocation: USER_LOC, radiusKm: 5, categoryBucket: 'buy' })
      expect(buyRes.map((r) => r.itemId)).toEqual(['i-buy'])

      // Filter: 'all'
      const allRes = queryNearbyLocations(items, cats, { userLocation: USER_LOC, radiusKm: 5, categoryBucket: 'all' })
      expect(allRes).toHaveLength(3)
    })

    it('includes unknown custom categories under "all" with categoryBucket === null, but excludes them from specific buckets', () => {
      const customCat = makeCategory({ id: 'c-custom', name: 'Secret Stash of Vintage Vinyls' })
      const coords = makeCoords(17.41, 78.47, 'Vinyl Shop')
      const item = makeItem({ location: 'Vinyl Shop', [COORDS_KEY]: coords }, { id: 'i-custom', category_id: 'c-custom', title: 'Vinyl Spot' })

      // Under 'all'
      const allRes = queryNearbyLocations([item], [customCat], { userLocation: USER_LOC, radiusKm: 5, categoryBucket: 'all' })
      expect(allRes).toHaveLength(1)
      expect(allRes[0].categoryBucket).toBeNull()
      expect(allRes[0].categoryName).toBe('Secret Stash of Vintage Vinyls')

      // Under specific buckets like 'visit' or 'try', it must NOT be misclassified
      const visitRes = queryNearbyLocations([item], [customCat], { userLocation: USER_LOC, radiusKm: 5, categoryBucket: 'visit' })
      expect(visitRes).toHaveLength(0)

      const tryRes = queryNearbyLocations([item], [customCat], { userLocation: USER_LOC, radiusKm: 5, categoryBucket: 'try' })
      expect(tryRes).toHaveLength(0)
    })

    it('filters strictly by specific categoryId when supplied', () => {
      const cat1 = makeCategory({ id: 'cat-1', name: 'Places To Visit' })
      const cat2 = makeCategory({ id: 'cat-2', name: 'Temples' })
      const coords = makeCoords(17.41, 78.47, 'Location')

      const items = [
        makeItem({ location: 'Location', [COORDS_KEY]: coords }, { id: 'i-1', category_id: 'cat-1', title: 'Park' }),
        makeItem({ location: 'Location', [COORDS_KEY]: coords }, { id: 'i-2', category_id: 'cat-2', title: 'Temple' }),
      ]

      const res = queryNearbyLocations(items, [cat1, cat2], {
        userLocation: USER_LOC,
        radiusKm: 5,
        categoryId: 'cat-2',
      })

      expect(res.map((r) => r.itemId)).toEqual(['i-2'])
    })

    describe('queryNearbyLocations - Status filtering', () => {
      it('filters to explore and visited items while retaining category filtering', () => {
        const foodCategory = makeCategory({ id: 'food', name: 'Food Spots' })
        const visitCategory = makeCategory({ id: 'visit', name: 'Places To Visit' })
        const coords = makeCoords(USER_LOC.lat, USER_LOC.lng, 'Hyderabad')
        const items = [
          makeItem({ address: 'Hyderabad', [COORDS_KEY]: coords }, { id: 'food-saved', category_id: 'food', status: 'saved' }),
          makeItem({ address: 'Hyderabad', [COORDS_KEY]: coords }, { id: 'food-done', category_id: 'food', status: 'done' }),
          makeItem({ address: 'Hyderabad', [COORDS_KEY]: coords }, { id: 'visit-saved', category_id: 'visit', status: 'saved' }),
          makeItem({ address: 'Hyderabad', [COORDS_KEY]: coords }, { id: 'visit-done', category_id: 'visit', status: 'done' }),
        ]
        const categories = [foodCategory, visitCategory]

        expect(queryNearbyLocations(items, categories, {
          userLocation: USER_LOC,
          radiusKm: 5,
          status: 'to_explore',
          categoryBucket: 'try',
        }).map((result) => result.itemId)).toEqual(['food-saved'])
        expect(queryNearbyLocations(items, categories, {
          userLocation: USER_LOC,
          radiusKm: 5,
          status: 'visited',
          categoryBucket: 'visit',
        }).map((result) => result.itemId)).toEqual(['visit-done'])
        expect(queryNearbyLocations(items, categories, {
          userLocation: USER_LOC,
          radiusKm: 5,
          status: 'all',
        })).toHaveLength(4)
      })
    })
  })

  describe('queryNearbyLocations - Safety, input validation & immutability', () => {
    it('returns empty array cleanly if userLocation is invalid, NaN or out-of-range', () => {
      const coords = makeCoords(17.41, 78.47, 'Location')
      const items = [makeItem({ location: 'Location', [COORDS_KEY]: coords })]
      const cats = [makeCategory()]

      expect(queryNearbyLocations(items, cats, { userLocation: { lat: NaN, lng: 78.4 }, radiusKm: 5 })).toEqual([])
      expect(queryNearbyLocations(items, cats, { userLocation: { lat: 95, lng: 78.4 }, radiusKm: 5 })).toEqual([])
      expect(queryNearbyLocations(items, cats, { userLocation: { lat: 17.4, lng: 200 }, radiusKm: 5 })).toEqual([])
      expect(queryNearbyLocations(items, cats, { userLocation: null as unknown as { lat: number; lng: number }, radiusKm: 5 })).toEqual([])
    })

    it('returns empty array cleanly if radiusKm is not a valid positive number', () => {
      const coords = makeCoords(17.41, 78.47, 'Location')
      const items = [makeItem({ location: 'Location', [COORDS_KEY]: coords })]
      const cats = [makeCategory()]

      expect(queryNearbyLocations(items, cats, { userLocation: USER_LOC, radiusKm: 0 as NearbyRadiusKm })).toEqual([])
      expect(queryNearbyLocations(items, cats, { userLocation: USER_LOC, radiusKm: -5 as NearbyRadiusKm })).toEqual([])
      expect(queryNearbyLocations(items, cats, { userLocation: USER_LOC, radiusKm: NaN as NearbyRadiusKm })).toEqual([])
    })

    it('never mutates input items, metadata, branches or categories', () => {
      const coords = makeCoords(17.41, 78.47, 'Location')
      const branch: FoodSpotBranch = { id: 'b1', name: 'Outlet', address: 'Location', mapUrl: 'https://map', coords }
      const item = makeItem({
        address: 'Location',
        [COORDS_KEY]: coords,
        [BRANCHES_KEY]: [branch],
      })
      const cat = makeCategory()

      const itemSnapshot = JSON.parse(JSON.stringify(item))
      const catSnapshot = JSON.parse(JSON.stringify(cat))

      queryNearbyLocations([item], [cat], { userLocation: USER_LOC, radiusKm: 10 })

      expect(item).toEqual(itemSnapshot)
      expect(cat).toEqual(catSnapshot)
    })
  })
})
