import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, LoaderCircle, MapPin, ShieldCheck } from 'lucide-react'
import type { Category, FoodSpotBranch, VaultItem } from '../../types/app'
import {
  createLocationTarget,
  ResolutionRunCache,
  resolveLocationUnit,
  type LocationTarget,
} from '../../lib/geocoding/locationResolver'
import { NominatimProvider } from '../../lib/geocoding/nominatimProvider'
import { VaultButton } from '../ui/VaultButton'
import { VaultDialog } from '../ui/VaultDialog'

type LocationResolutionControlProps = {
  item: VaultItem
  category?: Category | null
  branch?: FoodSpotBranch
  onResolved: (item: VaultItem) => void
}

function getTarget(
  item: VaultItem,
  category: Category | null | undefined,
  branch?: FoodSpotBranch,
): LocationTarget | null {
  return createLocationTarget(item, category, branch?.id)
}

function getExistingStatus(target: LocationTarget): 'idle' | 'not_found' | 'ambiguous' | 'failed' {
  const resolution = target.type === 'branch'
    ? target.branch.resolution
    : target.item.metadata?.__resolution as { status?: string } | undefined
  if (resolution?.status === 'not_found') return 'not_found'
  if (resolution?.status === 'ambiguous') return 'ambiguous'
  if (resolution?.status === 'temporarily_failed') return 'failed'
  return 'idle'
}

export function LocationResolutionControl({
  item,
  category,
  branch,
  onResolved,
}: LocationResolutionControlProps) {
  const target = useMemo(() => getTarget(item, category, branch), [branch, category, item])
  const [consentOpen, setConsentOpen] = useState(false)
  const [status, setStatus] = useState<'idle' | 'resolving' | 'resolved' | 'not_found' | 'ambiguous' | 'failed'>(
    target ? getExistingStatus(target) : 'idle',
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  if (!target) return null

  const isRetry = status !== 'idle'

  const handleResolve = async () => {
    if (!target || status === 'resolving') return
    setConsentOpen(false)
    setStatus('resolving')
    setErrorMessage(null)

    try {
      const result = await resolveLocationUnit(target, new NominatimProvider(), new ResolutionRunCache())
      if (result.success && result.item) {
        onResolved(result.item)
        setStatus('resolved')
        return
      }
      if (result.resolution.status === 'not_found' || result.resolution.status === 'ambiguous') {
        setStatus(result.resolution.status)
        return
      }
      setStatus('failed')
      setErrorMessage(
        result.conflict
          ? 'This location changed while it was being resolved. Review the current address before retrying.'
          : 'Vault could not save the resolved coordinates. No unpersisted location was applied.',
      )
    } catch (error) {
      setStatus('failed')
      setErrorMessage(error instanceof Error ? error.message : 'Location resolution failed.')
    }
  }

  const address = target.address
  const actionLabel = isRetry ? 'Retry address resolution' : 'Resolve this address'
  const displayStatus = status === 'not_found'
    ? 'No matching location was found. This address will not be retried automatically.'
    : status === 'ambiguous'
      ? 'The provider returned only ambiguous results. This address will not be retried automatically.'
      : status === 'resolved'
        ? 'Coordinates saved. Nearby can now use this location.'
        : errorMessage

  return (
    <div className="mt-1">
      {status !== 'resolving' && status !== 'resolved' ? (
        <VaultButton
          type="button"
          variant="chip"
          size="sm"
          icon={MapPin}
          onClick={() => setConsentOpen(true)}
        >
          {actionLabel}
        </VaultButton>
      ) : null}
      {status === 'resolving' ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-soft" role="status">
          <LoaderCircle size={13} className="animate-spin" /> Resolving and saving…
        </span>
      ) : null}
      {displayStatus ? (
        <p className={`mt-1 flex items-start gap-1.5 text-xs ${status === 'resolved' ? 'text-emerald-700' : 'text-ink-soft'}`} role={status === 'failed' ? 'alert' : undefined}>
          {status === 'resolved' ? <CheckCircle2 size={13} className="mt-0.5 shrink-0" /> : status === 'failed' ? <AlertCircle size={13} className="mt-0.5 shrink-0" /> : null}
          {displayStatus}
        </p>
      ) : null}
      <VaultDialog
        open={consentOpen}
        onClose={() => setConsentOpen(false)}
        title={actionLabel}
        showClose
        closeLabel="Cancel location resolution"
        className="max-w-md"
        footer={
          <>
            <VaultButton type="button" variant="solid" size="md" icon={ShieldCheck} onClick={() => void handleResolve()}>
              Approve and resolve
            </VaultButton>
            <VaultButton type="button" variant="ghost" size="md" onClick={() => setConsentOpen(false)}>
              Cancel
            </VaultButton>
          </>
        }
      >
        <div className="grid gap-3">
          <p className="vault-body-secondary text-ink-soft">
            This will share only the selected address with OpenStreetMap Nominatim for an external geocoding request.
          </p>
          <div className="border border-ink/15 bg-ink/5 p-3">
            <p className="vault-label text-ink-soft">Address to share</p>
            <p className="vault-body mt-1 break-words font-medium text-ink">{address}</p>
          </div>
          <p className="vault-body-secondary text-ink-soft">
            Only this {target.type === 'branch' ? 'branch' : 'saved location'} will be processed. No request or database write happens until you approve.
          </p>
        </div>
      </VaultDialog>
    </div>
  )
}
