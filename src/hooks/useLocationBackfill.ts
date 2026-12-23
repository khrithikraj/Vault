import { useCallback, useRef, useState } from 'react'
import type { Category, VaultItem } from '../types/app'
import { BRANCHES_KEY, getBranches } from '../lib/branches'
import { areCoordsFresh, getItemAddress, parseCoords } from '../lib/geo'
import {
  isEligiblePhysicalCategory,
  LocationTarget,
  ResolutionRunCache,
  resolveLocationUnit,
} from '../lib/geocoding/locationResolver'
import { NominatimProvider } from '../lib/geocoding/nominatimProvider'

export type BackfillStatus = 'idle' | 'running' | 'paused' | 'completed' | 'error'

export type BackfillProgress = {
  total: number
  current: number
  resolved: number
  notFound: number
  ambiguous: number
  failed: number
}

export type PilotTargetIdentity = {
  itemId: string
  branchId?: string
}

export const APPROVED_PILOT_TARGETS: PilotTargetIdentity[] = [
  { itemId: '6dc54e3d-71b6-4a01-b6ff-23406a06056a' }, // Thom's Bakery
  { itemId: '910d0c41-c772-4671-82ad-ea1c9e23521a' }, // Sri Someshwara Swamy Temple
  { itemId: '54fc07fc-6bac-4103-a168-3c0b45eaf5f6', branchId: 'c34d6f73-5833-4275-bd7a-7df49f7a0c33' }, // O.G. Variar and Sons, Branch 0
]

export function extractUnresolvedLocations(
  items: VaultItem[],
  categories: Category[],
  options?: {
    includeFailedOrNotFound?: boolean
    maxItems?: number
    pilotAllowlist?: PilotTargetIdentity[]
  },
): LocationTarget[] {
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const targets: LocationTarget[] = []

  for (const item of items) {
    if (item.deleted_at !== null || item.status !== 'saved') continue

    const category = categoryMap.get(item.category_id)
    if (!isEligiblePhysicalCategory(category)) continue

    // 1. Multi-branch items
    if (item.metadata && BRANCHES_KEY in item.metadata) {
      const branches = getBranches(item)
      for (const branch of branches) {
        const address = branch.address.trim()
        if (!address) continue

        const fresh = branch.coords ? areCoordsFresh(branch.coords, address) : false
        if (fresh) continue

        const resolution = branch.resolution
        // Skip previously failed or not-found unless force retry is requested
        if (!options?.includeFailedOrNotFound && resolution) {
          if (resolution.status === 'not_found' || resolution.status === 'ambiguous') {
            continue
          }
        }

        if (options?.pilotAllowlist) {
          const isAllowed = options.pilotAllowlist.some(
            (allowed) =>
              allowed.itemId === item.id &&
              (!allowed.branchId || allowed.branchId === branch.id),
          )
          if (!isAllowed) continue
        }

        targets.push({
          type: 'branch',
          item,
          branch,
          address,
          mapUrl: branch.mapUrl,
        })
      }
      continue
    }

    // 2. Single-address items
    const address = getItemAddress(item)
    if (!address) continue

    const existing = parseCoords(item.metadata?.__coords)
    const fresh = existing ? areCoordsFresh(existing, address) : false
    if (fresh) continue

    const resolution = item.metadata?.__resolution as { status?: string } | undefined
    if (!options?.includeFailedOrNotFound && resolution) {
      if (resolution.status === 'not_found' || resolution.status === 'ambiguous') {
        continue
      }
    }

    if (options?.pilotAllowlist) {
      const isAllowed = options.pilotAllowlist.some(
        (allowed) => allowed.itemId === item.id && !allowed.branchId,
      )
      if (!isAllowed) continue
    }

    const mapUrl = typeof item.metadata?.mapUrl === 'string' ? item.metadata.mapUrl : undefined

    targets.push({
      type: 'item',
      item,
      address,
      mapUrl,
    })
  }

  if (typeof options?.maxItems === 'number' && options.maxItems > 0) {
    return targets.slice(0, options.maxItems)
  }

  return targets
}

export function useLocationBackfill(
  items: VaultItem[],
  categories: Category[],
  options?: {
    onItemResolved?: (updatedItem: VaultItem) => void
    defaultMaxItems?: number
    pilotAllowlist?: PilotTargetIdentity[]
  },
) {
  const [status, setStatus] = useState<BackfillStatus>('idle')
  const [progress, setProgress] = useState<BackfillProgress>({
    total: 0,
    current: 0,
    resolved: 0,
    notFound: 0,
    ambiguous: 0,
    failed: 0,
  })
  const [currentTargetTitle, setCurrentTargetTitle] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const isPausedRef = useRef(false)
  const isCancelledRef = useRef(false)
  const queueRef = useRef<LocationTarget[]>([])
  const currentIndexRef = useRef(0)
  const runCacheRef = useRef(new ResolutionRunCache())
  const providerRef = useRef(new NominatimProvider())

  const unresolvedTargets = extractUnresolvedLocations(items, categories)
  const unresolvedCount = unresolvedTargets.length

  const processQueue = useCallback(async () => {
    const queue = queueRef.current
    const cache = runCacheRef.current
    const provider = providerRef.current

    while (currentIndexRef.current < queue.length) {
      if (isCancelledRef.current) {
        setStatus('idle')
        setCurrentTargetTitle('')
        return
      }

      if (isPausedRef.current) {
        setStatus('paused')
        return
      }

      const target = queue[currentIndexRef.current]
      const label = target.type === 'branch'
        ? `${target.branch.name || target.item.title} (Branch)`
        : target.item.title

      setCurrentTargetTitle(label)

      try {
        const result = await resolveLocationUnit(target, provider, cache)

        setProgress((prev) => {
          const next = { ...prev, current: prev.current + 1 }
          if (result.success && result.resolution.status === 'resolved') {
            next.resolved++
          } else if (result.resolution.status === 'not_found') {
            next.notFound++
          } else if (result.resolution.status === 'ambiguous') {
            next.ambiguous++
          } else {
            next.failed++
          }
          return next
        })

        if (result.success && result.item && options?.onItemResolved) {
          options.onItemResolved(result.item)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        setProgress((prev) => ({
          ...prev,
          current: prev.current + 1,
          failed: prev.failed + 1,
        }))
        if (msg.includes('rate limit exceeded')) {
          setErrorMessage(msg)
          setStatus('error')
          return
        }
      }

      currentIndexRef.current++
    }

    setStatus('completed')
    setCurrentTargetTitle('')
  }, [options])

  const startBackfill = useCallback(
    (opts?: { forceRetry?: boolean; maxItems?: number; pilotAllowlist?: PilotTargetIdentity[] }) => {
      const limit = opts?.maxItems ?? options?.defaultMaxItems
      const allowlist = opts?.pilotAllowlist ?? options?.pilotAllowlist
      const targets = extractUnresolvedLocations(items, categories, {
        includeFailedOrNotFound: Boolean(opts?.forceRetry),
        maxItems: limit,
        pilotAllowlist: allowlist,
      })

      if (targets.length === 0) {
        setStatus('completed')
        setProgress({
          total: 0,
          current: 0,
          resolved: 0,
          notFound: 0,
          ambiguous: 0,
          failed: 0,
        })
        return
      }

      queueRef.current = targets
      currentIndexRef.current = 0
      isPausedRef.current = false
      isCancelledRef.current = false
      setErrorMessage(null)

      setProgress({
        total: targets.length,
        current: 0,
        resolved: 0,
        notFound: 0,
        ambiguous: 0,
        failed: 0,
      })

      setStatus('running')
      void processQueue()
    },
    [items, categories, processQueue, options?.defaultMaxItems, options?.pilotAllowlist],
  )

  const pauseBackfill = useCallback(() => {
    isPausedRef.current = true
    setStatus('paused')
  }, [])

  const resumeBackfill = useCallback(() => {
    if (status !== 'paused') return
    isPausedRef.current = false
    setStatus('running')
    void processQueue()
  }, [status, processQueue])

  const cancelBackfill = useCallback(() => {
    isCancelledRef.current = true
    isPausedRef.current = false
    setStatus('idle')
    setCurrentTargetTitle('')
  }, [])

  return {
    status,
    progress,
    unresolvedCount,
    currentTargetTitle,
    errorMessage,
    startBackfill,
    pauseBackfill,
    resumeBackfill,
    cancelBackfill,
  }
}
