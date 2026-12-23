import type { Category, FoodSpotBranch, LocationResolutionRecord, VaultCoords, VaultItem } from '../../types/app'
import { getBranches, withBranches } from '../branches'
import { areCoordsFresh, COORDS_KEY, createVaultCoords, getItemAddress, normalizeAddress, parseCoords, withBranchCoords } from '../geo'
import { parseMapUrl } from '../mapUrlParser'
import { RESOLUTION_KEY } from '../ratings'
import { getCategoryCapability } from '../categoryCapabilities'
import { supabase } from '../supabase'
import { validateGeocodingCandidate } from './accuracyValidator'
import { NominatimProvider } from './nominatimProvider'
import type { GeocodingProvider } from './types'

export type LocationTarget =
  | {
      type: 'item'
      item: VaultItem
      address: string
      mapUrl?: string
    }
  | {
      type: 'branch'
      item: VaultItem
      branch: FoodSpotBranch
      address: string
      mapUrl?: string
    }

export type ResolveLocationResult = {
  success: boolean
  coords: VaultCoords | null
  resolution: LocationResolutionRecord
  source: 'cache' | 'url_extractor' | 'geocoder'
  conflict?: boolean
  item?: VaultItem
}

export function createLocationTarget(
  item: VaultItem,
  category: Category | null | undefined,
  branchId?: string,
): LocationTarget | null {
  if (
    item.deleted_at !== null ||
    item.status !== 'saved' ||
    !isEligiblePhysicalCategory(category)
  ) {
    return null
  }

  if (branchId !== undefined) {
    const branch = getBranches(item).find((candidate) => candidate.id === branchId)
    if (!branch || !branch.address.trim()) return null
    if (branch.coords && areCoordsFresh(branch.coords, branch.address)) return null
    return {
      type: 'branch',
      item,
      branch,
      address: branch.address.trim(),
      mapUrl: branch.mapUrl.trim() || undefined,
    }
  }

  if (item.metadata && '__branches' in item.metadata) return null
  const address = getItemAddress(item)
  if (!address) return null
  const coords = parseCoords(item.metadata?.[COORDS_KEY])
  if (coords && areCoordsFresh(coords, address)) return null
  return {
    type: 'item',
    item,
    address,
    mapUrl: typeof item.metadata?.mapUrl === 'string'
      ? item.metadata.mapUrl
      : item.source_url ?? undefined,
  }
}

/**
 * Checks if a category is an approved public physical category eligible for geocoding.
 */
export function isEligiblePhysicalCategory(category?: Category | null): boolean {
  const capability = getCategoryCapability(category)
  return capability === 'food' || capability === 'visit'
}

/**
 * In-memory deduplication cache for an active resolution session.
 */
export class ResolutionRunCache {
  private cache = new Map<
    string,
    { coords: VaultCoords | null; resolution: LocationResolutionRecord }
  >()

  get(address: string) {
    const key = normalizeAddress(address)
    if (!key) return undefined
    return this.cache.get(key)
  }

  set(address: string, coords: VaultCoords | null, resolution: LocationResolutionRecord) {
    const key = normalizeAddress(address)
    if (!key) return
    this.cache.set(key, { coords, resolution })
  }

  clear() {
    this.cache.clear()
  }
}

/**
 * Resolves a single location target (item or branch) following the strict priority:
 * 1. Skip if already fresh.
 * 2. Local Google Maps URL extraction (free, instant, 0 network).
 * 3. Session run-cache deduplication (reuse same address result).
 * 4. Geocoding provider query + multi-signal validation.
 * 5. Atomic write to Supabase using Optimistic Concurrency Control (OCC).
 */
export async function resolveLocationUnit(
  target: LocationTarget,
  provider: GeocodingProvider = new NominatimProvider(),
  runCache?: ResolutionRunCache,
): Promise<ResolveLocationResult> {
  const address = target.address.trim()
  const mapUrl = target.mapUrl?.trim() || ''
  const title = target.type === 'branch' ? target.branch.name || target.item.title : target.item.title
  const now = new Date().toISOString()

  // 1. Check if already fresh
  const existingCoords = target.type === 'branch'
    ? target.branch.coords
    : parseCoords(target.item.metadata?.[COORDS_KEY])

  if (existingCoords && areCoordsFresh(existingCoords, address)) {
    const resolution: LocationResolutionRecord = {
      status: 'resolved',
      attemptedAt: existingCoords.resolvedAt || now,
      providerId: existingCoords.provenance === 'manual' ? 'manual' : provider.id,
      addressSnapshot: address,
      accuracy: existingCoords.accuracy ?? 'exact',
    }
    return {
      success: true,
      coords: existingCoords,
      resolution,
      source: 'cache',
      item: target.item,
    }
  }

  // 2. Local Map URL Extraction Priority
  if (mapUrl) {
    const urlResult = parseMapUrl(mapUrl)
    if (urlResult.success) {
      const extractedCoords = createVaultCoords({
        lat: urlResult.coords.lat,
        lng: urlResult.coords.lng,
        address,
        provenance: 'manual',
        accuracy: 'exact',
      })

      const resolution: LocationResolutionRecord = {
        status: 'resolved',
        attemptedAt: now,
        providerId: 'url_extractor',
        addressSnapshot: address,
        accuracy: 'exact',
      }

      const saveRes = await commitCoordsWithOCC(target, extractedCoords, resolution)
      if (saveRes.success && runCache) runCache.set(address, extractedCoords, resolution)
      return {
        success: saveRes.success,
        coords: saveRes.success ? extractedCoords : null,
        resolution: saveRes.success
          ? resolution
          : {
              ...resolution,
              status: 'temporarily_failed',
              errorMessage: 'Database persistence failed or concurrency conflict.',
            },
        source: 'url_extractor',
        conflict: saveRes.conflict,
        item: saveRes.success ? saveRes.item : undefined,
      }
    }
  }

  // 3. Check Session Run Cache (Address Deduplication)
  if (runCache) {
    const cached = runCache.get(address)
    if (cached) {
      const saveRes = await commitCoordsWithOCC(target, cached.coords, cached.resolution)
      return {
        success: saveRes.success,
        coords: saveRes.success ? cached.coords : null,
        resolution: saveRes.success
          ? cached.resolution
          : {
              ...cached.resolution,
              status: 'temporarily_failed',
              errorMessage: 'Database persistence failed or concurrency conflict.',
            },
        source: 'cache',
        conflict: saveRes.conflict,
        item: saveRes.success ? saveRes.item : undefined,
      }
    }
  }

  // 4. Geocoding Provider Execution with Multi-Signal Validation
  let resolution: LocationResolutionRecord = {
    status: 'pending',
    attemptedAt: now,
    providerId: provider.id,
    addressSnapshot: address,
  }
  let resolvedCoords: VaultCoords | null = null

  try {
    const candidates = await provider.search(address)

    if (!candidates || candidates.length === 0) {
      resolution = {
        status: 'not_found',
        attemptedAt: now,
        providerId: provider.id,
        addressSnapshot: address,
        errorMessage: 'Provider returned 0 matches.',
        candidateCount: 0,
      }
    } else {
      let acceptedMatch = false

      for (const candidate of candidates) {
        const validation = validateGeocodingCandidate(candidate, { title, address })
        if (validation.accepted) {
          resolvedCoords = createVaultCoords({
            lat: validation.lat,
            lng: validation.lng,
            address,
            provenance: 'geocoding',
            accuracy: validation.accuracy,
          })

          resolution = {
            status: 'resolved',
            attemptedAt: now,
            providerId: provider.id,
            addressSnapshot: address,
            accuracy: validation.accuracy,
          }
          acceptedMatch = true
          break
        }
      }

      if (!acceptedMatch) {
        resolution = {
          status: 'ambiguous',
          attemptedAt: now,
          providerId: provider.id,
          addressSnapshot: address,
          errorMessage: 'Candidates returned were coarse centroids or did not meet relevance thresholds.',
          candidateCount: candidates.length,
        }
      }
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    resolution = {
      status: 'temporarily_failed',
      attemptedAt: now,
      providerId: provider.id,
      addressSnapshot: address,
      errorMessage: msg,
    }
  }

  if (runCache) {
    runCache.set(address, resolvedCoords, resolution)
  }

  // 5. Commit Coordinates & Resolution Record with OCC
  const saveRes = await commitCoordsWithOCC(target, resolvedCoords, resolution)
  const isPersisted = saveRes.success

  const finalResolution: LocationResolutionRecord = isPersisted
    ? resolution
    : {
        ...resolution,
        status: 'temporarily_failed',
        errorMessage: 'Database persistence failed or concurrency conflict.',
      }

  return {
    success: isPersisted && resolution.status === 'resolved',
    coords: isPersisted ? resolvedCoords : null,
    resolution: finalResolution,
    source: 'geocoder',
    conflict: saveRes.conflict,
    item: isPersisted ? saveRes.item : undefined,
  }
}

/**
 * Commits resolved coordinates to Supabase using Optimistic Concurrency Control (OCC).
 * Guards against overwriting concurrent user edits or newly entered manual coordinates.
 */
export async function commitCoordsWithOCC(
  target: LocationTarget,
  coords: VaultCoords | null,
  resolution: LocationResolutionRecord,
): Promise<{ success: boolean; conflict?: boolean; item?: VaultItem }> {
  // 1. Fetch fresh item state directly from Supabase
  const { data: latestRow, error: fetchErr } = await supabase
    .from('items')
    .select('*')
    .eq('id', target.item.id)
    .single()

  if (fetchErr || !latestRow) {
    return { success: false }
  }

  const latestItem = latestRow as VaultItem

  // 2. Concurrency Safety: Preserve newly entered manual coordinates
  if (target.type === 'item') {
    const existingCoords = parseCoords(latestItem.metadata?.[COORDS_KEY])
    if (
      existingCoords?.provenance === 'manual' &&
      areCoordsFresh(existingCoords, getItemAddress(latestItem))
    ) {
      // User entered manual coordinates concurrently: do not overwrite!
      return { success: true, item: latestItem }
    }

    // Check if address was changed concurrently
    if (normalizeAddress(getItemAddress(latestItem)) !== normalizeAddress(resolution.addressSnapshot)) {
      return { success: false, conflict: true, item: latestItem }
    }

    const nextMetadata: Record<string, unknown> = {
      ...latestItem.metadata,
      [RESOLUTION_KEY]: resolution,
    }
    if (coords) {
      nextMetadata[COORDS_KEY] = coords
    } else {
      delete nextMetadata[COORDS_KEY]
    }

    // Guarded atomic update using updated_at check
    const { data: updated, error: updateErr } = await supabase
      .from('items')
      .update({ metadata: nextMetadata })
      .eq('id', latestItem.id)
      .eq('updated_at', latestItem.updated_at)
      .select('*')
      .single()

    if (updateErr || !updated) {
      return { success: false, conflict: true }
    }

    return { success: true, item: updated as VaultItem }
  }

  // Branch resolution write safety
  if (target.type === 'branch') {
    const branches = getBranches(latestItem)
    const targetBranch = branches.find((b) => b.id === target.branch.id)

    if (!targetBranch) {
      return { success: false, conflict: true }
    }

    // Preserve manual coords entered on branch
    const existingBranchCoords = parseCoords(targetBranch.coords)
    if (
      existingBranchCoords?.provenance === 'manual' &&
      areCoordsFresh(existingBranchCoords, targetBranch.address)
    ) {
      return { success: true, item: latestItem }
    }

    // Check if branch address changed concurrently
    if (normalizeAddress(targetBranch.address) !== normalizeAddress(resolution.addressSnapshot)) {
      return { success: false, conflict: true, item: latestItem }
    }

    // Update target branch while strictly isolating sibling branches
    const updatedBranches = branches.map((b) => {
      if (b.id !== target.branch.id) return b
      const copy = withBranchCoords(b, coords)
      copy.resolution = resolution
      return copy
    })

    const nextMetadata = withBranches(latestItem, updatedBranches)
    nextMetadata[RESOLUTION_KEY] = resolution

    // Guarded atomic update using updated_at check
    const { data: updated, error: updateErr } = await supabase
      .from('items')
      .update({ metadata: nextMetadata })
      .eq('id', latestItem.id)
      .eq('updated_at', latestItem.updated_at)
      .select('*')
      .single()

    if (updateErr || !updated) {
      return { success: false, conflict: true }
    }

    return { success: true, item: updated as VaultItem }
  }

  return { success: false }
}
