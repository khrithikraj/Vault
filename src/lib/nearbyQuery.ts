import type { Category, VaultCoords, VaultItem } from '../types/app'
import { BRANCHES_KEY, getBranches } from './branches'
import { getNearbyCategoryBucket } from './categoryCapabilities'
import {
  getBranchCoords,
  getItemAddress,
  getItemCoords,
  haversineDistanceKm,
  isValidCoordinatePair,
} from './geo'

export type NearbyCategoryBucket =
  | 'all'
  | 'buy'
  | 'watch'
  | 'try'
  | 'visit'

export type NearbyRadiusKm = 5 | 10 | 15 | 25
export type NearbyStatusFilter = 'all' | 'to_explore' | 'visited'

export type NearbyQueryFilter = {
  userLocation: { lat: number; lng: number }
  radiusKm: NearbyRadiusKm
  categoryBucket?: NearbyCategoryBucket
  categoryId?: string
  status?: NearbyStatusFilter
}

export type NearbyLocationResult = {
  resultKey: string
  itemId: string
  itemTitle: string
  categoryId: string
  categoryName: string
  categoryBucket: Exclude<NearbyCategoryBucket, 'all'> | null
  status: VaultItem['status']

  branchId?: string
  branchName?: string

  address: string
  mapUrl?: string

  coords: VaultCoords
  distanceKm: number
}

export type PhysicalLocationCandidate = {
  resultKey: string
  itemId: string
  itemTitle: string
  categoryId: string
  categoryName: string
  categoryBucket: Exclude<NearbyCategoryBucket, 'all'> | null
  status: VaultItem['status']

  branchId?: string
  branchName?: string

  address: string
  mapUrl?: string

  coords: VaultCoords
}

/**
 * Resolves the canonical action bucket for a category.
 * Category field keys preserve the capability when users rename a category.
 * Unknown custom categories return `null` so they are not misclassified.
 */
export function resolveCategoryBucket(
  category?: Category | null,
): Exclude<NearbyCategoryBucket, 'all'> | null {
  return getNearbyCategoryBucket(category)
}

/**
 * Extracts eligible, fresh physical locations from a single VaultItem.
 * Returns an empty array if the item is deleted or lacks fresh coordinates.
 * Multi-branch items return each eligible branch as an independent candidate.
 * Never mutates the source item or its metadata.
 */
export function extractPhysicalLocations(
  item: VaultItem,
  categoryMap?: Map<string, Category>,
): PhysicalLocationCandidate[] {
  if (item.deleted_at !== null) {
    return []
  }

  const category = categoryMap ? categoryMap.get(item.category_id) : undefined
  const categoryName = category?.name ?? ''
  const categoryBucket = resolveCategoryBucket(category)

  // 1. Food Spot multi-branch format
  if (item.metadata && BRANCHES_KEY in item.metadata) {
    const branches = getBranches(item)
    const candidates: PhysicalLocationCandidate[] = []

    for (const branch of branches) {
      const freshCoords = getBranchCoords(branch)
      if (freshCoords && branch.address.trim()) {
        candidates.push({
          resultKey: `${item.id}:${branch.id}`,
          itemId: item.id,
          itemTitle: item.title,
          categoryId: item.category_id,
          categoryName,
          categoryBucket,
          status: item.status,
          branchId: branch.id,
          branchName: branch.name.trim() || undefined,
          address: branch.address.trim(),
          mapUrl: branch.mapUrl.trim() || undefined,
          coords: freshCoords,
        })
      }
    }

    return candidates
  }

  // 2. Single-address items (Temples, Places To Visit, legacy Food Spots, or any physical item)
  const address = getItemAddress(item)
  if (!address) {
    return []
  }

  const freshCoords = getItemCoords(item)
  if (!freshCoords) {
    return []
  }

  const mapUrl =
    typeof item.metadata?.mapUrl === 'string' && item.metadata.mapUrl.trim()
      ? item.metadata.mapUrl.trim()
      : undefined

  return [
    {
      resultKey: `${item.id}:main`,
      itemId: item.id,
      itemTitle: item.title,
      categoryId: item.category_id,
      categoryName,
      categoryBucket,
      status: item.status,
      address,
      mapUrl,
      coords: freshCoords,
    },
  ]
}

/**
 * Pure local query engine:
 * Evaluates user location, radius, and category filters against vault items,
 * calculating distances locally with Haversine, and returning results sorted nearest-first.
 * Guaranteed to be pure and read-only without mutations or network calls.
 */
export function queryNearbyLocations(
  items: VaultItem[],
  categories: Category[],
  filter: NearbyQueryFilter,
): NearbyLocationResult[] {
  // 1. Validate user GPS coordinates
  if (
    !filter.userLocation ||
    !isValidCoordinatePair(filter.userLocation.lat, filter.userLocation.lng)
  ) {
    return []
  }

  // Validate radius
  if (typeof filter.radiusKm !== 'number' || filter.radiusKm <= 0 || Number.isNaN(filter.radiusKm)) {
    return []
  }

  const categoryMap = new Map<string, Category>(categories.map((c) => [c.id, c]))
  const results: NearbyLocationResult[] = []

  for (const item of items) {
    if (item.deleted_at !== null) {
      continue
    }

    // 3. Exact Category ID filtering
    if (filter.categoryId && item.category_id !== filter.categoryId) {
      continue
    }

    const category = categoryMap.get(item.category_id)
    const categoryBucket = resolveCategoryBucket(category)

    // 4. Category Bucket filtering
    if (filter.categoryBucket && filter.categoryBucket !== 'all') {
      if (categoryBucket !== filter.categoryBucket) {
        continue
      }
    }

    if (filter.status === 'to_explore' && item.status !== 'saved') continue
    if (filter.status === 'visited' && item.status !== 'done') continue

    // 5. Extract physical locations
    const candidates = extractPhysicalLocations(item, categoryMap)

    for (const candidate of candidates) {
      // 6. Calculate distance using local Haversine
      const distance = haversineDistanceKm(filter.userLocation, candidate.coords)
      if (distance === null) {
        continue
      }

      // 7. Radius filter (inclusive boundary)
      if (distance <= filter.radiusKm) {
        results.push({
          ...candidate,
          distanceKm: distance,
        })
      }
    }
  }

  // 8. Deterministic sorting:
  //    - Distance ascending
  //    - Item title alphabetically
  //    - Branch name alphabetically
  results.sort((a, b) => {
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm
    }
    const titleCmp = a.itemTitle.localeCompare(b.itemTitle)
    if (titleCmp !== 0) {
      return titleCmp
    }
    return (a.branchName ?? '').localeCompare(b.branchName ?? '')
  })

  return results
}
