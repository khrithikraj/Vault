import type { FoodSpotBranch, VaultItem } from '../types/app'
import { areCoordsFresh, getItemCoords, parseCoords } from './geo'

export const BRANCHES_KEY = '__branches'

function isBranch(value: unknown): value is FoodSpotBranch {
  if (!value || typeof value !== 'object') return false
  const branch = value as Record<string, unknown>
  return typeof branch.id === 'string' && typeof branch.name === 'string' &&
    typeof branch.address === 'string' && typeof branch.mapUrl === 'string'
}

export function getBranches(item: VaultItem): FoodSpotBranch[] {
  const raw = item.metadata?.[BRANCHES_KEY]
  if (!Array.isArray(raw)) return []
  return raw.filter(isBranch).map((branch) => {
    const copy: FoodSpotBranch = {
      id: branch.id,
      name: branch.name,
      address: branch.address,
      mapUrl: branch.mapUrl,
    }
    if (branch.resolution) {
      copy.resolution = branch.resolution
    }
    if (branch.coords) {
      const parsed = parseCoords(branch.coords)
      if (parsed) {
        copy.coords = parsed
      }
    }
    return copy
  })
}

/** Legacy address remains untouched; this only supplies an initial editable branch view.
 *
 * Explicit branch metadata wins over the legacy fallback:
 *   - __branches absent            -> legacy `address` MAY be synthesized
 *   - __branches has valid entries -> those branches are returned
 *   - __branches present but empty -> [] (an explicit "no branches" value must NOT
 *     resurrect the legacy address — the user deliberately removed the last branch)
 */
export function getBranchesWithLegacyAddress(item: VaultItem): FoodSpotBranch[] {
  const branches = getBranches(item)
  if (branches.length > 0) return branches
  // Only fall back to the legacy address when branch metadata was never set at all.
  if (item.metadata && BRANCHES_KEY in item.metadata) return []
  const address = typeof item.metadata?.address === 'string' ? item.metadata.address.trim() : ''
  if (!address) return []
  const coords = getItemCoords(item)
  const legacyBranch: FoodSpotBranch = {
    id: crypto.randomUUID(),
    name: item.title,
    address,
    mapUrl: '',
  }
  if (coords && areCoordsFresh(coords, address)) {
    legacyBranch.coords = coords
  }
  return [legacyBranch]
}

export function withBranches(item: VaultItem, branches: FoodSpotBranch[]): Record<string, unknown> {
  return {
    ...item.metadata,
    [BRANCHES_KEY]: branches.map((branch) => {
      const entry: FoodSpotBranch = {
        id: branch.id,
        name: branch.name.trim(),
        address: branch.address.trim(),
        mapUrl: branch.mapUrl.trim(),
      }
      if (branch.resolution) {
        entry.resolution = branch.resolution
      }
      if (branch.coords) {
        const parsed = parseCoords(branch.coords)
        if (parsed && areCoordsFresh(parsed, entry.address)) {
          entry.coords = parsed
        }
      }
      return entry
    }),
  }
}

export function sanitizeBranch(input: Partial<FoodSpotBranch>): FoodSpotBranch {
  const branch: FoodSpotBranch = {
    id: typeof input.id === 'string' && input.id ? input.id : crypto.randomUUID(),
    name: String(input.name ?? '').trim(),
    address: String(input.address ?? '').trim(),
    mapUrl: String(input.mapUrl ?? '').trim(),
  }
  if (input.resolution) {
    branch.resolution = input.resolution
  }
  if (input.coords) {
    const parsed = parseCoords(input.coords)
    if (parsed && areCoordsFresh(parsed, branch.address)) {
      branch.coords = parsed
    }
  }
  return branch
}

export function branchSearchText(item: VaultItem): string {
  return getBranches(item).flatMap((branch) => [branch.name, branch.address]).join(' ')
}