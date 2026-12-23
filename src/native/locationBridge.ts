import { Capacitor, registerPlugin } from '@capacitor/core'
import {
  Geolocation,
  type GeolocationPluginPermissions,
  type PermissionStatus,
  type PositionOptions,
} from '@capacitor/geolocation'
import { isValidCoordinatePair } from '../lib/geo'

/**
 * Geolocation driver adapter allowing clean method spying in tests and platform overrides.
 */
export const VaultGeolocation = {
  checkPermissions: () => Geolocation.checkPermissions(),
  requestPermissions: (options?: GeolocationPluginPermissions) => Geolocation.requestPermissions(options),
  getCurrentPosition: (options?: PositionOptions) => Geolocation.getCurrentPosition(options),
}

type LocationSettingsPlugin = {
  openAppSettings: () => Promise<{ opened: boolean }>
}

const NativeLocationSettings = registerPlugin<LocationSettingsPlugin>('VaultLocationSettings')

export const VaultAppSettings = {
  openAppSettings: () => NativeLocationSettings.openAppSettings(),
}

export type LocationPermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'prompt-with-rationale'

export type LocationAccuracyType = 'precise' | 'approximate' | 'none'

export type LocationPermissionCheckResult = {
  granted: boolean
  state: LocationPermissionState
  accuracy: LocationAccuracyType
  isCoarseOnly: boolean
}

export type LocationErrorCode =
  | 'permission_denied'
  | 'permission_permanently_denied'
  | 'services_disabled'
  | 'timeout'
  | 'position_unavailable'
  | 'invalid_coordinates'
  | 'unsupported'
  | 'unknown'

export type LocationError = {
  code: LocationErrorCode
  message: string
  originalError?: unknown
}

export type CoordinatesLiteral = {
  lat: number
  lng: number
}

export type LocationPositionResult =
  | {
      success: true
      coords: CoordinatesLiteral
      accuracy: number
      timestamp: number
    }
  | {
      success: false
      error: LocationError
    }

export type LocationAcquisitionOptions = {
  enableHighAccuracy?: boolean
  timeout?: number
  maximumAge?: number
}

export const DEFAULT_LOCATION_OPTIONS: LocationAcquisitionOptions = {
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 30000,
}

/**
 * Evaluates Capacitor Geolocation PermissionStatus into a domain-friendly result.
 * Supports approximate (coarse) location without rejecting it.
 */
export function evaluatePermissionStatus(status: PermissionStatus): LocationPermissionCheckResult {
  const isFineGranted = status.location === 'granted'
  const isCoarseGranted = status.coarseLocation === 'granted'
  const isGranted = isFineGranted || isCoarseGranted

  let accuracy: LocationAccuracyType = 'none'
  if (isFineGranted) {
    accuracy = 'precise'
  } else if (isCoarseGranted) {
    accuracy = 'approximate'
  }

  let state: LocationPermissionState = status.location
  if (isGranted) {
    state = 'granted'
  } else if (status.location === 'prompt-with-rationale' || status.coarseLocation === 'prompt-with-rationale') {
    state = 'prompt-with-rationale'
  } else if (status.location === 'prompt' || status.coarseLocation === 'prompt') {
    state = 'prompt'
  } else if (status.location === 'denied' && status.coarseLocation === 'denied') {
    state = 'denied'
  }

  return {
    granted: isGranted,
    state,
    accuracy,
    isCoarseOnly: isCoarseGranted && !isFineGranted,
  }
}

/**
 * Normalizes plugin, browser, and device errors into typed domain LocationError objects.
 */
export function normalizeLocationError(error: unknown): LocationError {
  if (!error) {
    return {
      code: 'unknown',
      message: 'An unknown error occurred while retrieving location.',
    }
  }

  const errObj = typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : null
  const code = typeof errObj?.code === 'number' ? errObj.code : null
  const rawMessage = typeof errObj?.message === 'string' ? errObj.message : String(error)
  const lowerMessage = rawMessage.toLowerCase()

  // 1. Services disabled (device GPS / Location toggle is OFF)
  if (
    lowerMessage.includes('services are not enabled') ||
    lowerMessage.includes('location services disabled') ||
    lowerMessage.includes('location services are disabled') ||
    lowerMessage.includes('location disabled') ||
    lowerMessage.includes('provider is disabled')
  ) {
    return {
      code: 'services_disabled',
      message: 'Location services are disabled on this device. Please turn on Location in quick settings.',
      originalError: error,
    }
  }

  // 2. Timeout (code 3 in W3C GeolocationPositionError)
  if (code === 3 || lowerMessage.includes('timeout') || lowerMessage.includes('timed out')) {
    return {
      code: 'timeout',
      message: 'GPS acquisition timed out. Please check your signal and try again.',
      originalError: error,
    }
  }

  // 3. Permission denied (code 1 in W3C GeolocationPositionError)
  if (
    code === 1 ||
    lowerMessage.includes('permission denied') ||
    lowerMessage.includes('denied') ||
    lowerMessage.includes('not permitted') ||
    lowerMessage.includes('user denied')
  ) {
    return {
      code: 'permission_denied',
      message: 'Location permission was denied.',
      originalError: error,
    }
  }

  // 4. Position unavailable (code 2 in W3C GeolocationPositionError)
  if (
    code === 2 ||
    lowerMessage.includes('position unavailable') ||
    lowerMessage.includes('unavailable') ||
    lowerMessage.includes('no location provider')
  ) {
    return {
      code: 'position_unavailable',
      message: 'Location information is currently unavailable. Please try again.',
      originalError: error,
    }
  }

  return {
    code: 'unknown',
    message: rawMessage || 'Could not retrieve your location.',
    originalError: error,
  }
}

/**
 * Checks current foreground location permission status across native Android and Web.
 */
export async function checkLocationPermission(): Promise<LocationPermissionCheckResult> {
  try {
    const status = await VaultGeolocation.checkPermissions()
    return evaluatePermissionStatus(status)
  } catch (error) {
    const normalized = normalizeLocationError(error)
    if (normalized.code === 'services_disabled') {
      return {
        granted: false,
        state: 'denied',
        accuracy: 'none',
        isCoarseOnly: false,
      }
    }
    // Web environment fallback if navigator.permissions is not fully supported
    if (typeof window !== 'undefined' && 'navigator' in window && 'geolocation' in navigator) {
      return {
        granted: false,
        state: 'prompt',
        accuracy: 'none',
        isCoarseOnly: false,
      }
    }
    return {
      granted: false,
      state: 'denied',
      accuracy: 'none',
      isCoarseOnly: false,
    }
  }
}

/**
 * Requests foreground location permission.
 * Requests coarse and fine permissions together as required by Android 12+.
 */
export async function requestLocationPermission(): Promise<LocationPermissionCheckResult> {
  try {
    const status = await VaultGeolocation.requestPermissions({
      permissions: ['location', 'coarseLocation'],
    })
    return evaluatePermissionStatus(status)
  } catch {
    // Web browsers do not support requestPermissions() via plugin; they prompt on getCurrentPosition
    if (!Capacitor.isNativePlatform()) {
      return {
        granted: false,
        state: 'prompt',
        accuracy: 'none',
        isCoarseOnly: false,
      }
    }
    return {
      granted: false,
      state: 'denied',
      accuracy: 'none',
      isCoarseOnly: false,
    }
  }
}

/**
 * Acquires the current user position via GPS / location provider.
 * Validates coordinate integrity before returning.
 */
export async function getCurrentLocation(
  options?: LocationAcquisitionOptions,
): Promise<LocationPositionResult> {
  const mergedOptions: LocationAcquisitionOptions = {
    ...DEFAULT_LOCATION_OPTIONS,
    ...options,
  }

  try {
    const position = await VaultGeolocation.getCurrentPosition({
      enableHighAccuracy: mergedOptions.enableHighAccuracy,
      timeout: mergedOptions.timeout,
      maximumAge: mergedOptions.maximumAge,
    })

    const lat = position?.coords?.latitude
    const lng = position?.coords?.longitude

    if (!isValidCoordinatePair(lat, lng)) {
      return {
        success: false,
        error: {
          code: 'invalid_coordinates',
          message: 'Received invalid coordinates from location provider.',
        },
      }
    }

    return {
      success: true,
      coords: { lat, lng },
      accuracy: position.coords.accuracy ?? 0,
      timestamp: position.timestamp ?? Date.now(),
    }
  } catch (error) {
    return {
      success: false,
      error: normalizeLocationError(error),
    }
  }
}

/**
 * Attempts to open system application settings when location permission is permanently denied.
 */
export async function openAppSettings(): Promise<{ opened: boolean }> {
  if (Capacitor.getPlatform() !== 'android') {
    return { opened: false }
  }
  return VaultAppSettings.openAppSettings()
}
