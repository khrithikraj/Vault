import type { CoordinateAccuracy, CoordinateProvenance, FoodSpotBranch, VaultCoords, VaultItem } from '../types/app'

/**
 * Key inside `item.metadata` where coordinate data for an ordinary location is stored.
 */
export const COORDS_KEY = '__coords'

/**
 * Standard mean Earth radius in kilometres used for Haversine great-circle calculations.
 */
export const EARTH_RADIUS_KM = 6371

export type LatLngLiteral = {
  lat: number
  lng: number
}

/**
 * Validates that a latitude value is a finite number between -90 and 90 degrees inclusive.
 */
export function isValidLatitude(lat: unknown): lat is number {
  return typeof lat === 'number' && !Number.isNaN(lat) && Number.isFinite(lat) && lat >= -90 && lat <= 90
}

/**
 * Validates that a longitude value is a finite number between -180 and 180 degrees inclusive.
 */
export function isValidLongitude(lng: unknown): lng is number {
  return typeof lng === 'number' && !Number.isNaN(lng) && Number.isFinite(lng) && lng >= -180 && lng <= 180
}

/**
 * Validates a coordinate pair (latitude and longitude).
 */
export function isValidCoordinatePair(lat: unknown, lng: unknown): boolean {
  return isValidLatitude(lat) && isValidLongitude(lng)
}

export function googleMapsDirectionsUrl(coords: LatLngLiteral): string | null {
  if (!isValidCoordinatePair(coords.lat, coords.lng)) return null
  const url = new URL('https://www.google.com/maps/dir/')
  url.searchParams.set('api', '1')
  url.searchParams.set('destination', `${coords.lat},${coords.lng}`)
  return url.toString()
}

/**
 * Validates that a provenance value matches the accepted coordinate source provenance.
 */
export function isValidProvenance(provenance: unknown): provenance is CoordinateProvenance {
  return provenance === 'manual' || provenance === 'geocoding'
}

/**
 * Type guard for complete, valid VaultCoords.
 */
export function isValidCoords(value: unknown): value is VaultCoords {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return (
    isValidLatitude(candidate.lat) &&
    isValidLongitude(candidate.lng) &&
    isValidProvenance(candidate.provenance) &&
    typeof candidate.addressSnapshot === 'string' &&
    typeof candidate.resolvedAt === 'string' &&
    candidate.resolvedAt.trim().length > 0
  )
}

/**
 * Canonical address normalization for comparisons and freshness checks.
 * Normalizes Unicode (NFKC), collapses whitespace, converts to lowercase, and trims.
 */
export function normalizeAddress(address: unknown): string {
  if (address === null || address === undefined) return ''
  const str = typeof address === 'string' ? address : String(address)
  return str
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Safely parses any input into a canonical VaultCoords object, or returns null if invalid.
 * Tolerates string numbers for lat/lng, snake_case properties, and missing optional metadata in loose inputs.
 */
export function parseCoords(value: unknown): VaultCoords | null {
  if (!value) return null
  let record: Record<string, unknown>
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (!parsed || typeof parsed !== 'object') return null
      record = parsed
    } catch {
      return null
    }
  } else if (typeof value === 'object') {
    record = value as Record<string, unknown>
  } else {
    return null
  }

  const rawLat = typeof record.lat === 'string' ? Number(record.lat) : record.lat
  const rawLng = typeof record.lng === 'string' ? Number(record.lng) : record.lng

  if (!isValidLatitude(rawLat) || !isValidLongitude(rawLng)) {
    return null
  }

  const rawProv = record.provenance ?? record.source
  const provenance: CoordinateProvenance = rawProv === 'geocoding' ? 'geocoding' : 'manual'

  const addressSnapshot =
    typeof record.addressSnapshot === 'string'
      ? record.addressSnapshot
      : typeof record.address_snapshot === 'string'
        ? record.address_snapshot
        : typeof record.address === 'string'
          ? record.address
          : ''

  const resolvedAt =
    typeof record.resolvedAt === 'string' && record.resolvedAt.trim()
      ? record.resolvedAt.trim()
      : typeof record.resolved_at === 'string' && record.resolved_at.trim()
        ? record.resolved_at.trim()
        : typeof record.geocoded_at === 'string' && record.geocoded_at.trim()
          ? record.geocoded_at.trim()
          : new Date().toISOString()

  const rawAccuracy = record.accuracy
  const accuracy: CoordinateAccuracy | undefined =
    rawAccuracy === 'exact' || rawAccuracy === 'street' || rawAccuracy === 'locality'
      ? rawAccuracy
      : undefined

  const coords: VaultCoords = {
    lat: rawLat,
    lng: rawLng,
    provenance,
    addressSnapshot,
    resolvedAt,
  }
  if (accuracy) {
    coords.accuracy = accuracy
  }
  return coords
}

/**
 * Factory to create a valid VaultCoords object from validated inputs.
 */
export function createVaultCoords(input: {
  lat: number
  lng: number
  address: string
  provenance?: CoordinateProvenance
  resolvedAt?: string
  accuracy?: CoordinateAccuracy
}): VaultCoords | null {
  if (!isValidLatitude(input.lat) || !isValidLongitude(input.lng)) {
    return null
  }
  const coords: VaultCoords = {
    lat: input.lat,
    lng: input.lng,
    provenance: input.provenance ?? 'manual',
    addressSnapshot: String(input.address ?? ''),
    resolvedAt: input.resolvedAt ?? new Date().toISOString(),
  }
  if (input.accuracy) {
    coords.accuracy = input.accuracy
  }
  return coords
}

/**
 * Validates whether the coordinates correspond to the current address string.
 * Coordinates are stale if the address was changed, or if either address is blank.
 */
export function areCoordsFresh(coords: VaultCoords | null | undefined, currentAddress: unknown): boolean {
  if (!coords || !isValidCoords(coords)) return false
  const normalizedCurrent = normalizeAddress(currentAddress)
  if (!normalizedCurrent) return false
  const normalizedSnapshot = normalizeAddress(coords.addressSnapshot)
  return normalizedCurrent === normalizedSnapshot
}

/**
 * Calculates great-circle distance between two points on Earth using the Haversine formula.
 *
 * Distance is returned in kilometres (unrounded floating-point number).
 * Returns null if any coordinate is invalid, out of range, or malformed.
 */
export function haversineDistanceKm(
  coord1: LatLngLiteral | VaultCoords | null | undefined,
  coord2: LatLngLiteral | VaultCoords | null | undefined,
): number | null
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number | null
export function haversineDistanceKm(
  arg1: LatLngLiteral | VaultCoords | number | null | undefined,
  arg2: LatLngLiteral | VaultCoords | number | null | undefined,
  arg3?: number,
  arg4?: number,
): number | null {
  let lat1: number
  let lng1: number
  let lat2: number
  let lng2: number

  if (typeof arg1 === 'number' && typeof arg2 === 'number' && typeof arg3 === 'number' && typeof arg4 === 'number') {
    lat1 = arg1
    lng1 = arg2
    lat2 = arg3
    lng2 = arg4
  } else if (arg1 && typeof arg1 === 'object' && arg2 && typeof arg2 === 'object') {
    lat1 = (arg1 as LatLngLiteral).lat
    lng1 = (arg1 as LatLngLiteral).lng
    lat2 = (arg2 as LatLngLiteral).lat
    lng2 = (arg2 as LatLngLiteral).lng
  } else {
    return null
  }

  if (!isValidLatitude(lat1) || !isValidLongitude(lng1) || !isValidLatitude(lat2) || !isValidLongitude(lng2)) {
    return null
  }

  if (lat1 === lat2 && lng1 === lng2) {
    return 0
  }

  const toRad = Math.PI / 180
  const dLat = (lat2 - lat1) * toRad
  const dLng = (lng2 - lng1) * toRad

  const sinDLat2 = Math.sin(dLat / 2)
  const sinDLng2 = Math.sin(dLng / 2)

  const a = sinDLat2 * sinDLat2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * sinDLng2 * sinDLng2

  // Clamp a to [0, 1] to avoid NaN due to floating-point imprecision
  const clampedA = Math.min(1, Math.max(0, a))
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA))

  return EARTH_RADIUS_KM * c
}

/**
 * Extracts the primary address or location string from an item's metadata.
 * Food Spots commonly use `address`, while Temples/Places To Visit use `location`.
 */
export function getItemAddress(item: VaultItem): string {
  if (!item.metadata || typeof item.metadata !== 'object') return ''
  const address = item.metadata.address
  if (typeof address === 'string' && address.trim()) return address.trim()
  const location = item.metadata.location
  if (typeof location === 'string' && location.trim()) return location.trim()
  return ''
}

/**
 * Reads coordinates stored in `item.metadata.__coords`.
 * By default (`allowStale: false`), returns coordinates only if they are fresh against the item's current address.
 */
export function getItemCoords(
  item: VaultItem,
  options?: { allowStale?: boolean },
): VaultCoords | null {
  const raw = item.metadata?.[COORDS_KEY]
  const parsed = parseCoords(raw)
  if (!parsed) return null
  if (options?.allowStale) return parsed
  const address = getItemAddress(item)
  return areCoordsFresh(parsed, address) ? parsed : null
}

/**
 * Writes or removes coordinates on an item's metadata without modifying any other metadata fields.
 */
export function withItemCoords(
  target: VaultItem | Record<string, unknown>,
  coords: VaultCoords | null,
): Record<string, unknown> {
  const base = 'metadata' in target && target.metadata && typeof target.metadata === 'object'
    ? (target.metadata as Record<string, unknown>)
    : (target as Record<string, unknown>)

  const next = { ...base }
  if (coords === null) {
    delete next[COORDS_KEY]
  } else {
    const parsed = parseCoords(coords)
    if (parsed) {
      next[COORDS_KEY] = parsed
    } else {
      delete next[COORDS_KEY]
    }
  }
  return next
}

/**
 * Removes `__coords` from an item's metadata.
 */
export function withoutItemCoords(target: VaultItem | Record<string, unknown>): Record<string, unknown> {
  return withItemCoords(target, null)
}

/**
 * Returns updated metadata with `__coords` removed if the coordinates are stale against the specified or current address.
 */
export function invalidateItemCoordsIfStale(
  item: VaultItem,
  currentAddress?: string,
): Record<string, unknown> {
  const address = currentAddress !== undefined ? currentAddress : getItemAddress(item)
  const coords = parseCoords(item.metadata?.[COORDS_KEY])
  if (coords && !areCoordsFresh(coords, address)) {
    return withoutItemCoords(item)
  }
  return { ...item.metadata }
}

/**
 * Reads coordinates from an individual FoodSpotBranch.
 * By default (`allowStale: false`), returns coordinates only if they are fresh against the branch's address.
 */
export function getBranchCoords(
  branch: FoodSpotBranch,
  options?: { allowStale?: boolean },
): VaultCoords | null {
  const raw = branch.coords
  const parsed = parseCoords(raw)
  if (!parsed) return null
  if (options?.allowStale) return parsed
  return areCoordsFresh(parsed, branch.address) ? parsed : null
}

/**
 * Returns a copy of the branch with coordinates updated or removed.
 */
export function withBranchCoords(
  branch: FoodSpotBranch,
  coords: VaultCoords | null,
): FoodSpotBranch {
  const updated: FoodSpotBranch = {
    id: branch.id,
    name: branch.name,
    address: branch.address,
    mapUrl: branch.mapUrl,
  }
  if (branch.resolution) {
    updated.resolution = branch.resolution
  }
  if (coords !== null) {
    const parsed = parseCoords(coords)
    if (parsed) {
      updated.coords = parsed
    }
  }
  return updated
}

