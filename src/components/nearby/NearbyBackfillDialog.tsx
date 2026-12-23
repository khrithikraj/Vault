import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Compass, Pause, Play, RefreshCw, ShieldCheck, X } from 'lucide-react'
import type { Category, VaultItem } from '../../types/app'
import {
  extractUnresolvedLocations,
  type PilotTargetIdentity,
  useLocationBackfill,
} from '../../hooks/useLocationBackfill'
import { VaultDialog } from '../ui/VaultDialog'
import { VaultButton } from '../ui/VaultButton'

type NearbyBackfillDialogProps = {
  open: boolean
  items: VaultItem[]
  categories: Category[]
  onClose: () => void
  onResolved?: (updatedItem: VaultItem) => void
  /** When set, restricts a single backfill run to at most this many locations (pilot mode). */
  pilotMaxItems?: number
  /** When set, only items/branches matching this allowlist are eligible for this run. */
  pilotAllowlist?: PilotTargetIdentity[]
}

export function NearbyBackfillDialog({
  open,
  items,
  categories,
  onClose,
  onResolved,
  pilotMaxItems,
  pilotAllowlist,
}: NearbyBackfillDialogProps) {
  const [hasConsented, setHasConsented] = useState(false)

  const {
    status,
    progress,
    unresolvedCount,
    currentTargetTitle,
    errorMessage,
    startBackfill,
    pauseBackfill,
    resumeBackfill,
    cancelBackfill,
  } = useLocationBackfill(items, categories, {
    onItemResolved: onResolved,
    defaultMaxItems: pilotMaxItems,
    pilotAllowlist,
  })

  const handleStart = (forceRetry = false) => {
    setHasConsented(true)
    startBackfill({ forceRetry, maxItems: pilotMaxItems, pilotAllowlist })
  }

  const handleClose = () => {
    if (status === 'running') {
      cancelBackfill()
    }
    setHasConsented(false)
    onClose()
  }

  const pct = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0

  const pilotTargets = useMemo(() => {
    if (!pilotAllowlist && !pilotMaxItems) return null
    return extractUnresolvedLocations(items, categories, {
      pilotAllowlist,
      maxItems: pilotMaxItems,
    })
  }, [items, categories, pilotAllowlist, pilotMaxItems])

  const effectiveRunCount =
    pilotTargets !== null
      ? pilotTargets.length
      : Math.min(pilotMaxItems ?? unresolvedCount, unresolvedCount)

  return (
    <VaultDialog
      open={open}
      onClose={handleClose}
      variant="dialog"
      showClose={status !== 'running'}
      title={
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-accent" />
          <span className="vault-heading-3">Resolve Missing Locations</span>
        </div>
      }
      footer={
        <div className="flex w-full flex-col gap-2 pt-2 border-t border-ink/10">
          <div className="flex items-center justify-between text-[11px] text-ink-soft">
            <span>Data © OpenStreetMap contributors</span>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline"
            >
              License & Policy
            </a>
          </div>
        </div>
      }
    >
      <div className="grid gap-4 py-1">
        {/* State 1: Consent & Privacy Notice before starting */}
        {!hasConsented && status === 'idle' ? (
          <div className="grid gap-3">
            <div className="flex items-start gap-3 rounded-none border border-accent/30 bg-accent/5 p-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
              <div className="text-xs text-ink-soft leading-relaxed">
                <p className="font-semibold text-ink">Privacy & Location Policy</p>
                <p className="mt-1">
                  To calculate physical distance for Nearby Vault, addresses from your saved{' '}
                  <strong className="text-ink">Food Spots</strong>,{' '}
                  <strong className="text-ink">Places To Visit</strong>, and{' '}
                  <strong className="text-ink">Temples</strong> will be queried via OpenStreetMap (Nominatim).
                </p>
                <ul className="mt-2 list-disc list-inside space-y-0.5 text-[11px]">
                  <li>Personal notes, wishlist, and private records are strictly excluded.</li>
                  <li>Requests are paced at 1 request per second in compliance with OSM usage policy.</li>
                  <li>Coordinates are cached permanently so no address is queried twice.</li>
                </ul>
              </div>
            </div>

            <div className="rounded-none border border-ink/10 bg-ink/5 p-3">
              <div className="flex justify-between text-xs">
                <span className="text-ink-soft">Locations needing coordinates:</span>
                <span className="font-semibold text-ink">{unresolvedCount}</span>
              </div>
              {(pilotMaxItems !== undefined && pilotMaxItems > 0) || pilotAllowlist ? (
                <div className="mt-1 flex justify-between text-xs">
                  <span className="text-ink-soft">
                    {pilotAllowlist ? 'This run (pilot allowlist):' : 'This run (pilot limit):'}
                  </span>
                  <span className="font-semibold text-amber-500">
                    {effectiveRunCount} of {unresolvedCount}
                  </span>
                </div>
              ) : null}
              <div className="mt-1 flex justify-between text-xs">
                <span className="text-ink-soft">Estimated time:</span>
                <span className="font-semibold text-ink">
                  ~{Math.ceil(effectiveRunCount * 1.1)} seconds
                </span>
              </div>
            </div>

            <div className="mt-2 flex justify-end gap-2">
              <VaultButton type="button" variant="ghost" size="sm" onClick={handleClose}>
                Cancel
              </VaultButton>
              <VaultButton
                type="button"
                variant="solid"
                size="sm"
                onClick={() => handleStart(false)}
                disabled={effectiveRunCount === 0 || unresolvedCount === 0}
              >
                Allow & Resolve ({effectiveRunCount})
              </VaultButton>
            </div>
          </div>
        ) : null}

        {/* State 2: Resolution in Progress or Paused */}
        {status === 'running' || status === 'paused' ? (
          <div className="grid gap-3">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-ink-soft">
                  {status === 'paused' ? 'Paused' : 'Resolving locations...'}
                </span>
                <span className="font-mono font-medium text-ink">
                  {progress.current} / {progress.total} ({pct}%)
                </span>
              </div>

              {/* Progress bar */}
              <div className="mt-2 h-2 w-full overflow-hidden bg-ink/10">
                <div
                  className="h-full bg-accent transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>

              {currentTargetTitle ? (
                <p className="mt-2 truncate text-xs text-ink-soft">
                  <span className="italic">Current:</span> {currentTargetTitle}
                </p>
              ) : null}
            </div>

            {/* Metrics counter */}
            <div className="grid grid-cols-4 gap-1 rounded-none border border-ink/10 bg-ink/5 p-2 text-center text-[11px]">
              <div>
                <p className="font-mono font-semibold text-emerald-500">{progress.resolved}</p>
                <p className="text-[10px] text-ink-soft">Resolved</p>
              </div>
              <div>
                <p className="font-mono font-semibold text-amber-500">{progress.notFound}</p>
                <p className="text-[10px] text-ink-soft">Not found</p>
              </div>
              <div>
                <p className="font-mono font-semibold text-purple-400">{progress.ambiguous}</p>
                <p className="text-[10px] text-ink-soft">Ambiguous</p>
              </div>
              <div>
                <p className="font-mono font-semibold text-rose-500">{progress.failed}</p>
                <p className="text-[10px] text-ink-soft">Failed</p>
              </div>
            </div>

            <p className="text-[11px] text-ink-soft/70">
              ⏱ Paced at 1 request/sec for OpenStreetMap policy compliance.
            </p>

            <div className="mt-2 flex justify-between gap-2">
              <VaultButton type="button" variant="ghost" size="sm" icon={X} onClick={handleClose}>
                Cancel
              </VaultButton>
              <div className="flex gap-2">
                {status === 'running' ? (
                  <VaultButton
                    type="button"
                    variant="chip"
                    size="sm"
                    icon={Pause}
                    onClick={pauseBackfill}
                  >
                    Pause
                  </VaultButton>
                ) : (
                  <VaultButton
                    type="button"
                    variant="solid"
                    size="sm"
                    icon={Play}
                    onClick={resumeBackfill}
                  >
                    Resume
                  </VaultButton>
                )}
              </div>
            </div>
          </div>
        ) : null}

        {/* State 3: Completed */}
        {status === 'completed' ? (
          <div className="grid gap-3 py-2 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="vault-heading-3 text-ink">Resolution Complete</p>
              <p className="mt-1 text-xs text-ink-soft">
                Finished processing {progress.total} locations.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-none border border-ink/10 bg-ink/5 p-2.5 text-xs">
              <div>
                <p className="font-semibold text-emerald-500">{progress.resolved}</p>
                <p className="text-[10px] text-ink-soft">Resolved</p>
              </div>
              <div>
                <p className="font-semibold text-amber-500">{progress.notFound + progress.ambiguous}</p>
                <p className="text-[10px] text-ink-soft">Unmatched</p>
              </div>
              <div>
                <p className="font-semibold text-rose-500">{progress.failed}</p>
                <p className="text-[10px] text-ink-soft">Errors</p>
              </div>
            </div>

            {progress.notFound + progress.ambiguous + progress.failed > 0 ? (
              <p className="text-left text-[11px] text-ink-soft">
                Unmatched items either had coarse city-level matches or were not found in OpenStreetMap.
                You can copy full Google Maps links for those items to extract exact coordinates instantly.
              </p>
            ) : null}

            <div className="mt-3 flex justify-end gap-2">
              {progress.failed > 0 || progress.notFound > 0 ? (
                <VaultButton
                  type="button"
                  variant="chip"
                  size="sm"
                  icon={RefreshCw}
                  onClick={() => handleStart(true)}
                >
                  Retry unmatched
                </VaultButton>
              ) : null}
              <VaultButton type="button" variant="solid" size="sm" onClick={handleClose}>
                Done
              </VaultButton>
            </div>
          </div>
        ) : null}

        {/* State 4: Error */}
        {status === 'error' ? (
          <div className="grid gap-3 py-2 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/10 text-rose-500">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div>
              <p className="vault-heading-3 text-ink">Resolution Halted</p>
              <p className="mt-1 text-xs text-rose-400">{errorMessage || 'An error occurred during resolution.'}</p>
            </div>
            <div className="mt-2 flex justify-end gap-2">
              <VaultButton type="button" variant="ghost" size="sm" onClick={handleClose}>
                Close
              </VaultButton>
              <VaultButton
                type="button"
                variant="solid"
                size="sm"
                icon={RefreshCw}
                onClick={resumeBackfill}
              >
                Resume
              </VaultButton>
            </div>
          </div>
        ) : null}
      </div>
    </VaultDialog>
  )
}
