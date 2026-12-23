import { RefreshCw } from 'lucide-react'
import { VaultButton } from '../ui/VaultButton'
import type { LocationAccuracyType } from '../../native/locationBridge'

export type NearbyHeaderProps = {
  hasCoordinates: boolean
  accuracy: number | null
  accuracyType: LocationAccuracyType
  isRefreshing: boolean
  onRefresh: () => void
}

export function NearbyHeader({
  hasCoordinates,
  accuracy,
  accuracyType,
  isRefreshing,
  onRefresh,
}: NearbyHeaderProps) {
  if (!hasCoordinates) {
    return null
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {accuracyType !== 'none' ? (
        <span
          className="vault-label inline-flex items-center gap-1.5 rounded border border-ink/15 bg-ink/5 px-2.5 py-1 text-[11px] text-ink-soft"
          title={accuracy ? `Estimated accuracy: ±${Math.round(accuracy)}m` : undefined}
          data-testid="nearby-accuracy-badge"
        >
          {accuracyType === 'precise' ? (
            <>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>Precise</span>
              {accuracy !== null ? (
                <span className="font-mono text-ink-soft/80">(±{Math.round(accuracy)}m)</span>
              ) : null}
            </>
          ) : (
            <>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
              <span>Approximate</span>
              {accuracy !== null ? (
                <span className="font-mono text-ink-soft/80">(~{Math.round(accuracy)}m)</span>
              ) : null}
            </>
          )}
        </span>
      ) : null}

      <VaultButton
        type="button"
        variant="chip"
        size="sm"
        icon={RefreshCw}
        onClick={onRefresh}
        disabled={isRefreshing}
        aria-label="Refresh location"
        className={isRefreshing ? 'animate-spin' : undefined}
        data-testid="nearby-refresh-button"
      >
        Refresh
      </VaultButton>
    </div>
  )
}

