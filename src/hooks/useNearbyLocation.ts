import { useCallback, useEffect, useRef, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'
import {
  checkLocationPermission,
  getCurrentLocation,
  openAppSettings,
  requestLocationPermission,
  type CoordinatesLiteral,
  type LocationAccuracyType,
  type LocationError,
  type LocationPermissionState,
} from '../native/locationBridge'

export type NearbyLocationStatus =
  | 'idle'
  | 'checking'
  | 'prompt_needed'
  | 'acquiring'
  | 'acquired'
  | 'denied'
  | 'permanently_denied'
  | 'services_disabled'
  | 'timeout'
  | 'unavailable'

export type UseNearbyLocationReturn = {
  status: NearbyLocationStatus
  coordinates: CoordinatesLiteral | null
  accuracy: number | null
  accuracyType: LocationAccuracyType
  permissionState: LocationPermissionState | null
  isLoading: boolean
  error: LocationError | null
  acquireLocation: () => Promise<CoordinatesLiteral | null>
  refreshLocation: () => Promise<CoordinatesLiteral | null>
  openSettings: () => Promise<void>
  reset: () => void
}

const LOCATION_MAX_AGE_MS = 30000

export function useNearbyLocation(): UseNearbyLocationReturn {
  const [status, setStatus] = useState<NearbyLocationStatus>('idle')
  const [coordinates, setCoordinates] = useState<CoordinatesLiteral | null>(null)
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const [accuracyType, setAccuracyType] = useState<LocationAccuracyType>('none')
  const [permissionState, setPermissionState] = useState<LocationPermissionState | null>(null)
  const [error, setError] = useState<LocationError | null>(null)

  // Track the timestamp of the last successful coordinate acquisition for cache reuse
  const lastAcquiredAtRef = useRef<number | null>(null)
  // Track whether we sent the user to settings to recheck on foreground resume
  const pendingSettingsCheckRef = useRef<boolean>(false)
  // Prevent duplicate concurrent acquisition requests
  const isAcquiringRef = useRef<boolean>(false)

  const reset = useCallback(() => {
    setStatus('idle')
    setCoordinates(null)
    setAccuracy(null)
    setAccuracyType('none')
    setError(null)
    lastAcquiredAtRef.current = null
    pendingSettingsCheckRef.current = false
    isAcquiringRef.current = false
  }, [])

  /**
   * Performs the location acquisition workflow.
   * Only executes when explicitly triggered by the user.
   */
  const acquireLocation = useCallback(
    async (forceFresh = false): Promise<CoordinatesLiteral | null> => {
      // 1. In-memory cache reuse:
      // If we already have fresh coordinates within 30s and user didn't force refresh, reuse them.
      if (
        !forceFresh &&
        coordinates !== null &&
        lastAcquiredAtRef.current !== null &&
        Date.now() - lastAcquiredAtRef.current < LOCATION_MAX_AGE_MS
      ) {
        return coordinates
      }

      if (isAcquiringRef.current) {
        return coordinates
      }

      isAcquiringRef.current = true
      setError(null)
      setStatus('checking')

      try {
        // 2. Check permission status
        let permResult = await checkLocationPermission()
        setPermissionState(permResult.state)
        setAccuracyType(permResult.accuracy)

        // 3. Request permission if not yet granted
        const browserCanPromptOnPositionRequest =
          !Capacitor.isNativePlatform() &&
          (permResult.state === 'prompt' || permResult.state === 'prompt-with-rationale')

        if (!permResult.granted && !browserCanPromptOnPositionRequest) {
          if (permResult.state === 'prompt' || permResult.state === 'prompt-with-rationale') {
            permResult = await requestLocationPermission()
            setPermissionState(permResult.state)
            setAccuracyType(permResult.accuracy)
          }

          if (!permResult.granted) {
            isAcquiringRef.current = false
            if (permResult.state === 'denied') {
              setStatus('permanently_denied')
              const err: LocationError = {
                code: 'permission_permanently_denied',
                message: 'Location access is disabled. Please enable location permissions in settings.',
              }
              setError(err)
              return null
            }

            setStatus('prompt_needed')
            const err: LocationError = {
              code: 'permission_denied',
              message: 'Location permission is required to discover nearby places.',
            }
            setError(err)
            return null
          }
        }

        // 4. Acquire position
        setStatus('acquiring')
        const positionResult = await getCurrentLocation({
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: forceFresh ? 0 : LOCATION_MAX_AGE_MS,
        })

        if (!positionResult.success) {
          isAcquiringRef.current = false
          setError(positionResult.error)

          switch (positionResult.error.code) {
            case 'services_disabled':
              setStatus('services_disabled')
              break
            case 'timeout':
              setStatus('timeout')
              break
            case 'permission_denied':
            case 'permission_permanently_denied':
              setStatus('denied')
              break
            default:
              setStatus('unavailable')
              break
          }
          return null
        }

        // 5. Success: store in transient memory
        const freshCoords = positionResult.coords
        setCoordinates(freshCoords)
        setAccuracy(positionResult.accuracy)
        lastAcquiredAtRef.current = positionResult.timestamp
        setStatus('acquired')
        setError(null)
        isAcquiringRef.current = false
        return freshCoords
      } catch (err) {
        isAcquiringRef.current = false
        const fallbackError: LocationError = {
          code: 'unknown',
          message: err instanceof Error ? err.message : 'Failed to acquire location.',
          originalError: err,
        }
        setError(fallbackError)
        setStatus('unavailable')
        return null
      }
    },
    [coordinates],
  )

  /**
   * Forces a fresh GPS lock with maximumAge: 0.
   */
  const refreshLocation = useCallback(async (): Promise<CoordinatesLiteral | null> => {
    return acquireLocation(true)
  }, [acquireLocation])

  /**
   * Opens application settings and marks a pending recheck on resume.
   */
  const handleOpenSettings = useCallback(async () => {
    pendingSettingsCheckRef.current = true
    try {
      const result = await openAppSettings()
      if (!result.opened) {
        pendingSettingsCheckRef.current = false
        setError({
          code: 'unsupported',
          message: 'Open your device Settings and enable Location for Raj’s Vault.',
        })
      }
    } catch (err) {
      pendingSettingsCheckRef.current = false
      setError({
        code: 'unknown',
        message: err instanceof Error ? err.message : 'Could not open device settings.',
        originalError: err,
      })
    }
  }, [])

  /**
   * Listens for app foreground/resume to re-check permissions once if returning from Settings.
   */
  useEffect(() => {
    let listenerHandle: PluginListenerHandle | null = null

    const setupListener = async () => {
      try {
        listenerHandle = await CapApp.addListener('appStateChange', async (state) => {
          if (state.isActive && pendingSettingsCheckRef.current) {
            pendingSettingsCheckRef.current = false
            const perm = await checkLocationPermission()
            setPermissionState(perm.state)
            setAccuracyType(perm.accuracy)

            if (perm.granted) {
              void acquireLocation(false)
            }
          }
        })
      } catch {
        // Web fallback or unsupported app listener
      }
    }

    void setupListener()

    return () => {
      if (listenerHandle) {
        void listenerHandle.remove()
      }
    }
  }, [acquireLocation])

  const isLoading = status === 'checking' || status === 'acquiring'

  return {
    status,
    coordinates,
    accuracy,
    accuracyType,
    permissionState,
    isLoading,
    error,
    acquireLocation,
    refreshLocation,
    openSettings: handleOpenSettings,
    reset,
  }
}
