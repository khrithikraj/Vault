import { useEffect, useMemo, useState } from 'react'
import { Compass, MapPin, Navigation } from 'lucide-react'
import { VaultSection } from '../ui/VaultSection'
import { VaultEmptyState } from '../ui/VaultEmptyState'
import { VaultButton } from '../ui/VaultButton'
import { NearbyHeader } from './NearbyHeader'
import { NearbyFilterBar } from './NearbyFilterBar'
import { NearbyCard } from './NearbyCard'
import { NearbyLocationState } from './NearbyLocationState'
import { NearbyBackfillDialog } from './NearbyBackfillDialog'
import { LocationResolutionControl } from '../item-detail/LocationResolutionControl'
import { APPROVED_PILOT_TARGETS, extractUnresolvedLocations } from '../../hooks/useLocationBackfill'
import { useNearbyLocation } from '../../hooks/useNearbyLocation'
import {
  extractPhysicalLocations,
  queryNearbyLocations,
  type NearbyCategoryBucket,
  type NearbyRadiusKm,
  type NearbyStatusFilter,
} from '../../lib/nearbyQuery'
import {
  fetchRoadDistances,
  isRoadRouteResult,
  MAX_ROAD_ROUTE_DESTINATIONS,
  type DistanceMode,
  type RoadRouteResult,
} from '../../lib/roadDistance'
import type { Category, VaultItem } from '../../types/app'

export type NearbyPanelProps = {
  items: VaultItem[]
  categories: Category[]
  onOpenItem: (itemId: string, branchId?: string) => void
  onRefreshItems?: () => Promise<void>
  onItemUpdated?: (item: VaultItem) => void
}

export function NearbyPanel({
  items,
  categories,
  onOpenItem,
  onRefreshItems,
  onItemUpdated,
}: NearbyPanelProps) {
  const [selectedRadius, setSelectedRadius] = useState<NearbyRadiusKm>(5)
  const [selectedCategory, setSelectedCategory] = useState<NearbyCategoryBucket>('all')
  const [selectedStatus, setSelectedStatus] = useState<NearbyStatusFilter>('all')
  const [distanceMode, setDistanceMode] = useState<DistanceMode>('straight_line')
  const [roadRoutes, setRoadRoutes] = useState<Record<string, RoadRouteResult>>({})
  const [isLoadingRoutes, setIsLoadingRoutes] = useState(false)
  const [routeError, setRouteError] = useState<string | null>(null)
  const [backfillOpen, setBackfillOpen] = useState(false)

  const {
    status,
    coordinates,
    accuracy,
    accuracyType,
    isLoading,
    error,
    acquireLocation,
    refreshLocation,
    openSettings,
    reset,
  } = useNearbyLocation()

  // Clear transient in-memory location state when leaving Nearby section
  useEffect(() => {
    return () => {
      reset()
    }
  }, [reset])

  // Clear stale road-distance results whenever GPS origin or filters change.
  useEffect(() => {
    setRoadRoutes({})
    setRouteError(null)
    setDistanceMode('straight_line')
  }, [coordinates, selectedRadius, selectedCategory, selectedStatus])

  const categoryMap = useMemo(() => {
    return new Map<string, Category>(categories.map((c) => [c.id, c]))
  }, [categories])

  // Check whether any non-deleted item in the vault has valid physical coordinates
  const hasAnyPhysicalPlaces = useMemo(() => {
    return items.some((item) => {
      if (item.deleted_at !== null) return false
      return extractPhysicalLocations(item, categoryMap).length > 0
    })
  }, [items, categoryMap])

  // Pure query engine calculation — reuses existing coordinates when radius/category changes
  const results = useMemo(() => {
    if (!coordinates) {
      return []
    }
    return queryNearbyLocations(items, categories, {
      userLocation: coordinates,
      radiusKm: selectedRadius,
      categoryBucket: selectedCategory,
      status: selectedStatus,
    })
  }, [items, categories, coordinates, selectedRadius, selectedCategory, selectedStatus])

  const handleSelectDistanceMode = async (mode: DistanceMode) => {
    setDistanceMode(mode)
    setRouteError(null)
    if (mode !== 'road' || !coordinates || results.length === 0) return

    setIsLoadingRoutes(true)
    const shortlist = results.slice(0, MAX_ROAD_ROUTE_DESTINATIONS).map((r) => ({
      id: r.resultKey,
      coords: { lat: r.coords.lat, lng: r.coords.lng },
    }))
    const response = await fetchRoadDistances(coordinates, shortlist)
    setIsLoadingRoutes(false)

    if (!response.ok) {
      setRouteError(response.error)
      return
    }

    const nextRoutes: Record<string, RoadRouteResult> = {}
    for (const [key, value] of Object.entries(response.data.results)) {
      if (isRoadRouteResult(value)) {
        nextRoutes[key] = value
      }
    }
    setRoadRoutes(nextRoutes)
    if (Object.keys(nextRoutes).length === 0) {
      setRouteError('No driving routes returned. Showing straight-line estimates.')
    }
  }

  const displayedResults = useMemo(() => {
    if (distanceMode !== 'road' || Object.keys(roadRoutes).length === 0) {
      return results
    }
    return [...results].sort((a, b) => {
      const ra = roadRoutes[a.resultKey]
      const rb = roadRoutes[b.resultKey]
      if (ra && rb) return ra.distanceMeters - rb.distanceMeters
      if (ra) return -1
      if (rb) return 1
      return a.distanceKm - b.distanceKm
    })
  }, [distanceMode, roadRoutes, results])

  const unresolvedTargets = useMemo(() => {
    return extractUnresolvedLocations(items, categories, { includeFailedOrNotFound: true })
  }, [items, categories])
  const unresolvedCount = unresolvedTargets.length

  const isLocationAcquired = coordinates !== null && status !== 'checking' && status !== 'acquiring'

  return (
    <VaultSection
      className="mt-10 pb-28"
      label="Radar"
      folio="05"
      title="Nearby Vault"
      right={
        <NearbyHeader
          hasCoordinates={coordinates !== null}
          accuracy={accuracy}
          accuracyType={accuracyType}
          isRefreshing={isLoading}
          onRefresh={async () => {
            await Promise.all([
              refreshLocation(),
              onRefreshItems ? onRefreshItems() : Promise.resolve(),
            ])
          }}
        />
      }
    >
      {/* Unresolved Locations Banner */}
      {unresolvedCount > 0 ? (
        <div className="mb-4 flex flex-col gap-2 rounded border border-accent/30 bg-accent/5 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 shrink-0 text-accent" />
            <span className="text-ink-soft">
              <strong className="text-ink">{unresolvedCount}</strong> saved {unresolvedCount === 1 ? 'place needs' : 'places need'} coordinates to appear on Radar.
            </span>
          </div>
          <VaultButton
            type="button"
            variant="solid"
            size="sm"
            onClick={() => setBackfillOpen(true)}
          >
            Resolve locations
          </VaultButton>
        </div>
      ) : null}
      {unresolvedCount > 0 ? (
        <details className="mb-4 rounded border border-ink/15 bg-ink/5 px-3 py-2.5" data-testid="nearby-unresolved-details">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-ink">
            <span>Show unresolved places and branches</span>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-ink/10 px-2 py-0.5 text-[11px] font-medium text-ink-soft">
              {unresolvedCount}
            </span>
          </summary>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">
            These saved places need coordinates before they can appear on Radar. Review the address or resolve a single location below.
          </p>
          <ul className="mt-3 divide-y divide-ink/10">
            {unresolvedTargets.map((target) => {
              const isBranch = target.type === 'branch'
              const label = isBranch
                ? `${target.item.title} · ${target.branch.name || 'Branch'}`
                : target.item.title
              const resolution = isBranch
                ? target.branch.resolution
                : target.item.metadata?.__resolution as { status?: string; errorMessage?: string } | undefined
              const statusLabel = resolution?.status === 'not_found'
                ? 'No matching location found'
                : resolution?.status === 'ambiguous'
                  ? 'Needs review'
                  : resolution?.status === 'temporarily_failed'
                    ? 'Resolution failed'
                    : 'Not resolved'

              return (
                <li
                  key={`${target.item.id}:${isBranch ? target.branch.id : 'main'}`}
                  className="flex flex-col gap-2 py-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="break-words text-xs font-semibold text-ink">{label}</p>
                    <p className="break-words text-[11px] leading-relaxed text-ink-soft">{target.address}</p>
                    <p className="text-[11px] font-medium text-ink-soft/80">
                      {statusLabel}
                    </p>
                    {resolution?.errorMessage ? (
                      <p className="break-words text-[11px] text-amber-400/90">
                        {resolution.errorMessage}
                      </p>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                    <VaultButton
                      type="button"
                      variant="chip"
                      size="sm"
                      className="w-full justify-center sm:w-auto"
                      onClick={() => onOpenItem(target.item.id, isBranch ? target.branch.id : undefined)}
                    >
                      Edit address
                    </VaultButton>
                    <LocationResolutionControl
                      item={target.item}
                      category={categoryMap.get(target.item.category_id)}
                      branch={isBranch ? target.branch : undefined}
                      onResolved={(updatedItem) => onItemUpdated?.(updatedItem)}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </details>
      ) : null}

      {!isLocationAcquired ? (
        <NearbyLocationState
          status={status}
          error={error}
          onAcquire={() => void acquireLocation()}
          onOpenSettings={() => void openSettings()}
        />
      ) : (
        <div className="space-y-4">
          {/* Filter Bar */}
          <NearbyFilterBar
            radius={selectedRadius}
            onSelectRadius={setSelectedRadius}
            category={selectedCategory}
            onSelectCategory={setSelectedCategory}
            status={selectedStatus}
            onSelectStatus={setSelectedStatus}
            distanceMode={distanceMode}
            onSelectDistanceMode={(mode) => void handleSelectDistanceMode(mode)}
            isLoadingRoutes={isLoadingRoutes}
            totalCount={results.length}
          />

          {distanceMode === 'road' ? (
            <p className="text-[11px] text-ink-soft" role="status">
              {routeError
                ? routeError
                : `Initial radius uses straight-line distance. Driving routes fetched for up to ${MAX_ROAD_ROUTE_DESTINATIONS} nearest places.`}
            </p>
          ) : null}

          {/* Results Grid or Empty States */}
          {!hasAnyPhysicalPlaces ? (
            <VaultEmptyState
              icon={<MapPin size={22} className="text-ink-soft" />}
              title="No Places with Coordinates"
              description="None of your saved vault items have coordinates or physical addresses. Edit an item to add coordinates or a map link."
            />
          ) : results.length === 0 ? (
            <VaultEmptyState
              icon={<Navigation size={22} className="text-ink-soft" />}
              title={`No places within ${selectedRadius} km`}
              description="Try expanding the search radius or selecting a different category to see more places."
              action={
                selectedRadius < 25 ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {([10, 15, 25] as const)
                      .filter((r) => r > selectedRadius)
                      .map((r) => (
                        <VaultButton
                          key={r}
                          type="button"
                          variant="chip"
                          size="sm"
                          onClick={() => setSelectedRadius(r)}
                        >
                          Try {r} km
                        </VaultButton>
                      ))}
                  </div>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {displayedResults.map((result) => (
                <NearbyCard
                  key={result.resultKey}
                  result={result}
                  category={categoryMap.get(result.categoryId)}
                  locationAccuracyMeters={accuracy}
                  roadRoute={distanceMode === 'road' ? roadRoutes[result.resultKey] : undefined}
                  onClick={() => onOpenItem(result.itemId, result.branchId)}
                />
              ))}
            </div>
          )}

          {/* Attribution Footer */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3 text-[11px] text-ink-soft/70">
            <span>
              Map data © OpenStreetMap contributors
              {distanceMode === 'road' ? ' · Routes data © Google Maps' : ''}
            </span>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline hover:text-ink"
            >
              OpenStreetMap policy & license
            </a>
          </div>
        </div>
      )}

      {/* Backfill Dialog */}
      <NearbyBackfillDialog
        open={backfillOpen}
        items={items}
        categories={categories}
        onClose={async () => {
          setBackfillOpen(false)
          if (onRefreshItems) {
            await onRefreshItems()
          }
        }}
        onResolved={onItemUpdated}
        pilotMaxItems={3}
        pilotAllowlist={APPROVED_PILOT_TARGETS}
      />
    </VaultSection>
  )
}

