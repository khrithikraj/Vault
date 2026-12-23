import type { NearbyCategoryBucket, NearbyRadiusKm, NearbyStatusFilter } from '../../lib/nearbyQuery'
import type { DistanceMode } from '../../lib/roadDistance'

export type NearbyFilterBarProps = {
  radius: NearbyRadiusKm
  onSelectRadius: (radius: NearbyRadiusKm) => void
  category: NearbyCategoryBucket
  onSelectCategory: (category: NearbyCategoryBucket) => void
  status: NearbyStatusFilter
  onSelectStatus: (status: NearbyStatusFilter) => void
  distanceMode?: DistanceMode
  onSelectDistanceMode?: (mode: DistanceMode) => void
  isLoadingRoutes?: boolean
  totalCount?: number
}

const RADIUS_OPTIONS: readonly NearbyRadiusKm[] = [5, 10, 15, 25]

const CATEGORY_OPTIONS: readonly { key: NearbyCategoryBucket; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'buy', label: 'Buy' },
  { key: 'watch', label: 'Watch' },
  { key: 'try', label: 'Try' },
  { key: 'visit', label: 'Visit' },
]

const STATUS_OPTIONS: readonly { key: NearbyStatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'to_explore', label: 'To explore' },
  { key: 'visited', label: 'Visited' },
]

export function NearbyFilterBar({
  radius,
  onSelectRadius,
  category,
  onSelectCategory,
  status,
  onSelectStatus,
  distanceMode = 'straight_line',
  onSelectDistanceMode,
  isLoadingRoutes = false,
  totalCount,
}: NearbyFilterBarProps) {
  return (
    <div
      className="flex flex-col gap-3 rounded border border-ink/10 bg-ink/5 p-3 sm:flex-row sm:items-center sm:justify-between"
      aria-label="Nearby filters"
    >
      {/* Category selector */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by category">
        <span className="vault-label mr-1 text-[11px] text-ink-soft/70">Category:</span>
        {CATEGORY_OPTIONS.map((opt) => {
          const isActive = category === opt.key
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => onSelectCategory(opt.key)}
              aria-pressed={isActive}
              className={`vault-action rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-accent text-paper font-semibold shadow-sm'
                  : 'border border-ink/15 text-ink-soft hover:border-ink/30 hover:text-ink'
              }`}
              data-testid={`nearby-category-${opt.key}`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by visit status">
        <span className="vault-label mr-1 text-[11px] text-ink-soft/70">Status:</span>
        {STATUS_OPTIONS.map((option) => {
          const isActive = status === option.key
          return (
            <button
              key={option.key}
              type="button"
              onClick={() => onSelectStatus(option.key)}
              aria-pressed={isActive}
              className={`vault-action rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-accent text-paper font-semibold shadow-sm'
                  : 'border border-ink/15 text-ink-soft hover:border-ink/30 hover:text-ink'
              }`}
              data-testid={`nearby-status-${option.key}`}
            >
              {option.label}
            </button>
          )
        })}
      </div>

      {/* Radius selector & match count */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by radius">
          <span className="vault-label mr-1 text-[11px] text-ink-soft/70">Radius:</span>
          {RADIUS_OPTIONS.map((r) => {
            const isActive = radius === r
            return (
              <button
                key={r}
                type="button"
                onClick={() => onSelectRadius(r)}
                aria-pressed={isActive}
                className={`vault-action shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-accent text-paper font-semibold shadow-sm'
                    : 'border border-ink/15 text-ink-soft hover:border-ink/30 hover:text-ink'
                }`}
                data-testid={`nearby-radius-${r}`}
              >
                {r} km
              </button>
            )
          })}
        </div>

        {onSelectDistanceMode ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Distance mode">
            <span className="vault-label mr-1 text-[11px] text-ink-soft/70">Distance:</span>
            <button
              type="button"
              onClick={() => onSelectDistanceMode('straight_line')}
              aria-pressed={distanceMode === 'straight_line'}
              className={`vault-action shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                distanceMode === 'straight_line'
                  ? 'bg-accent text-paper font-semibold shadow-sm'
                  : 'border border-ink/15 text-ink-soft hover:border-ink/30 hover:text-ink'
              }`}
              data-testid="nearby-distance-straight"
            >
              Straight-line
            </button>
            <button
              type="button"
              onClick={() => onSelectDistanceMode('road')}
              aria-pressed={distanceMode === 'road'}
              disabled={isLoadingRoutes}
              className={`vault-action shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                distanceMode === 'road'
                  ? 'bg-accent text-paper font-semibold shadow-sm'
                  : 'border border-ink/15 text-ink-soft hover:border-ink/30 hover:text-ink'
              }`}
              data-testid="nearby-distance-road"
            >
              {isLoadingRoutes ? 'Loading road…' : 'Road (drive)'}
            </button>
          </div>
        ) : null}

        {typeof totalCount === 'number' ? (
          <span className="vault-data ml-auto whitespace-nowrap text-xs text-ink-soft/80 font-mono sm:ml-2">
            {totalCount} {totalCount === 1 ? 'place' : 'places'}
          </span>
        ) : null}
      </div>
    </div>
  )
}

