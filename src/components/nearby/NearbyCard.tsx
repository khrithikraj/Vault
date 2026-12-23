import { ArrowUpRight, MapPin, Navigation } from 'lucide-react'
import type { NearbyLocationResult } from '../../lib/nearbyQuery'
import type { Category } from '../../types/app'
import { CategoryIcon } from '../../lib/icons'
import { googleMapsDirectionsUrl } from '../../lib/geo'
import { formatDurationMinutes, formatRoadDistanceKm, type RoadRouteResult } from '../../lib/roadDistance'

export type NearbyCardProps = {
  result: NearbyLocationResult
  category?: Category
  locationAccuracyMeters?: number | null
  roadRoute?: RoadRouteResult
  onClick: () => void
}

function formatDistance(distanceKm: number): string {
  if (distanceKm < 0.05) {
    return '< 0.1 km'
  }
  if (distanceKm < 10) {
    return `${distanceKm.toFixed(1)} km`
  }
  return `${Math.round(distanceKm)} km`
}

export function NearbyCard({
  result,
  category,
  locationAccuracyMeters,
  roadRoute,
  onClick,
}: NearbyCardProps) {
  const isBranch = Boolean(result.branchName && result.branchName.trim().length > 0)
  const accuracyDescription = locationAccuracyMeters != null
    ? ` Current location accuracy is approximately ±${Math.round(locationAccuracyMeters)} m.`
    : ''
  const directionsUrl = googleMapsDirectionsUrl(result.coords)

  return (
    <article
      onClick={onClick}
      className="group relative flex flex-col justify-between rounded border border-ink/10 bg-ink/5 p-4 transition-all duration-150 hover:border-ink/25 hover:bg-ink/8 focus-within:ring-1 focus-within:ring-accent cursor-pointer"
      data-testid={`nearby-card-${result.resultKey}`}
    >
      <div>
        {/* Top header row: Category badge + Distance pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {category ? (
              <CategoryIcon icon={category.icon} color={category.color} size={15} />
            ) : null}
            <span className="vault-label truncate text-[11px] text-ink-soft">
              {result.categoryName}
            </span>
          </div>

          {roadRoute ? (
            <div
              className="vault-data shrink-0 rounded bg-accent/10 px-2 py-0.5 text-right font-mono text-xs font-semibold text-accent"
              title={`Driving route distance via Google Maps.${accuracyDescription}`}
              aria-label={`${formatRoadDistanceKm(roadRoute.distanceMeters)}, ${formatDurationMinutes(roadRoute.durationSeconds)} drive. Straight-line: ${formatDistance(result.distanceKm)}.`}
            >
              <span>{formatRoadDistanceKm(roadRoute.distanceMeters)} · {formatDurationMinutes(roadRoute.durationSeconds)}</span>
              <span className="block text-[9px] font-normal text-ink-soft/80">
                drive · straight-line {formatDistance(result.distanceKm)}
              </span>
            </div>
          ) : (
            <div
              className="vault-data shrink-0 rounded bg-accent/10 px-2 py-0.5 font-mono text-xs font-semibold text-accent"
              title={`Estimated straight-line distance.${accuracyDescription}`}
              aria-label={`${formatDistance(result.distanceKm)} straight-line distance.${accuracyDescription}`}
            >
              {formatDistance(result.distanceKm)}
              <span className="block text-[9px] font-normal uppercase tracking-wide">straight-line</span>
            </div>
          )}
        </div>

        {/* Title */}
        <h3 className="vault-card-title mt-2 text-ink transition-colors group-hover:text-accent">
          {result.itemTitle}
        </h3>

        {/* Branch badge if Food Spot branch */}
        {isBranch ? (
          <div className="mt-1 flex items-center gap-1">
            <span className="vault-label inline-flex items-center rounded border border-ink/15 bg-ink/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-ink-soft">
              Branch: {result.branchName}
            </span>
          </div>
        ) : null}

        {/* Locality centroid warning badge if not exact venue */}
        {result.coords.accuracy === 'locality' ? (
          <div className="mt-1 flex items-center gap-1">
            <span
              className="vault-label inline-flex items-center rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-400"
              title="Exact venue was not found in OpenStreetMap. Distance is estimated from the neighborhood center."
            >
              📍 Neighborhood Centroid
            </span>
          </div>
        ) : null}

        {/* Physical Address */}
        {result.address ? (
          <div className="mt-2.5 flex items-start gap-1.5 text-ink-soft/80">
            <MapPin size={13} className="mt-0.5 shrink-0 text-accent/70" aria-hidden="true" />
            <p className="vault-body-secondary line-clamp-2 text-xs leading-relaxed">
              {result.address}
            </p>
          </div>
        ) : null}
      </div>

      {/* Footer: Open in Vault and navigate to the exact stored coordinates */}
      <div className="mt-4 flex items-center justify-between border-t border-ink/10 pt-2.5">
        <span className="vault-label text-[10px] text-ink-soft/60">
          {result.status === 'done' ? 'Completed place' : 'Saved place'}
        </span>
        <div className="flex items-center gap-3">
          {directionsUrl ? (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
              className="vault-action inline-flex items-center gap-1 text-xs font-semibold text-ink-soft transition-colors hover:text-ink focus:outline-none"
              aria-label={`Get directions to ${result.itemTitle} at ${result.coords.lat}, ${result.coords.lng}`}
            >
              <Navigation size={13} aria-hidden="true" />
              <span>Directions</span>
            </a>
          ) : null}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onClick()
            }}
            className="vault-action inline-flex items-center gap-1 text-xs font-semibold text-accent transition-colors hover:text-ink focus:outline-none"
            aria-label={`Open ${result.itemTitle} in Vault`}
          >
            <span>Open in Vault</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  )
}

