import { AlertCircle, Clock, Compass, Loader2, MapPinOff, Navigation, ShieldAlert } from 'lucide-react'
import { VaultEmptyState } from '../ui/VaultEmptyState'
import { VaultButton } from '../ui/VaultButton'
import type { NearbyLocationStatus } from '../../hooks/useNearbyLocation'
import type { LocationError } from '../../native/locationBridge'

export type NearbyLocationStateProps = {
  status: NearbyLocationStatus
  error: LocationError | null
  onAcquire: () => void
  onOpenSettings: () => void
}

export function NearbyLocationState({
  status,
  error,
  onAcquire,
  onOpenSettings,
}: NearbyLocationStateProps) {
  if (status === 'checking' || status === 'acquiring') {
    return (
      <VaultEmptyState
        icon={<Loader2 size={20} className="animate-spin text-accent" />}
        title="Locating your position..."
        description="Acquiring on-demand foreground coordinates. No background tracking occurs."
      />
    )
  }

  if (status === 'denied') {
    return (
      <VaultEmptyState
        icon={<MapPinOff size={20} className="text-amber-500" />}
        title="Location Permission Needed"
        description="Nearby Vault requires location permission to show saved places near you. Your coordinates stay strictly on your device and are never uploaded."
        action={
          <VaultButton
            type="button"
            variant="solid"
            size="md"
            icon={Navigation}
            onClick={onAcquire}
            data-testid="nearby-enable-location-btn"
          >
            Allow Location Access
          </VaultButton>
        }
      />
    )
  }

  if (status === 'permanently_denied') {
    return (
      <VaultEmptyState
        icon={<ShieldAlert size={20} className="text-amber-500" />}
        title="Location Access Blocked"
        description={error?.message ?? 'Location permission was previously denied. Please open your device application settings and enable Location to use Nearby Vault.'}
        action={
          <VaultButton
            type="button"
            variant="solid"
            size="md"
            onClick={onOpenSettings}
            data-testid="nearby-open-settings-btn"
          >
            Open Device Settings
          </VaultButton>
        }
      />
    )
  }

  if (status === 'services_disabled') {
    return (
      <VaultEmptyState
        icon={<MapPinOff size={20} className="text-amber-500" />}
        title="Location Services Turned Off"
        description="GPS or location services are disabled on your device. Turn on Location in your device quick settings, then try again."
        action={
          <VaultButton
            type="button"
            variant="solid"
            size="md"
            icon={Navigation}
            onClick={onAcquire}
            data-testid="nearby-retry-services-btn"
          >
            Try Again
          </VaultButton>
        }
      />
    )
  }

  if (status === 'timeout') {
    return (
      <VaultEmptyState
        icon={<Clock size={20} className="text-ink-soft" />}
        title="Location Request Timed Out"
        description="Unable to acquire GPS signal within the time limit. Please check your signal or try again."
        action={
          <VaultButton
            type="button"
            variant="solid"
            size="md"
            onClick={onAcquire}
            data-testid="nearby-retry-timeout-btn"
          >
            Try Again
          </VaultButton>
        }
      />
    )
  }

  if (status === 'unavailable') {
    return (
      <VaultEmptyState
        icon={<AlertCircle size={20} className="text-amber-500" />}
        title="Location Unavailable"
        description={error?.message || 'Unable to determine your position at this time. Please try again.'}
        action={
          <VaultButton
            type="button"
            variant="solid"
            size="md"
            onClick={onAcquire}
            data-testid="nearby-retry-unavailable-btn"
          >
            Try Again
          </VaultButton>
        }
      />
    )
  }

  // Default: 'idle' or 'prompt_needed'
  return (
    <VaultEmptyState
      icon={<Compass size={22} className="text-accent" />}
      title="Find Saved Places Near You"
      description="Raj's Vault searches your saved physical places on-demand. Your GPS coordinates remain strictly on your device and are never uploaded or tracked."
      action={
        <VaultButton
          type="button"
          variant="solid"
          size="md"
          icon={Navigation}
          onClick={onAcquire}
          data-testid="nearby-find-places-btn"
        >
          Find places near me
        </VaultButton>
      }
    />
  )
}

