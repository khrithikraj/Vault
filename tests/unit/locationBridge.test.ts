import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PermissionStatus, Position } from '@capacitor/geolocation'
import { Capacitor } from '@capacitor/core'
import {
  VaultGeolocation,
  VaultAppSettings,
  checkLocationPermission,
  evaluatePermissionStatus,
  getCurrentLocation,
  normalizeLocationError,
  openAppSettings,
  requestLocationPermission,
} from '../../src/native/locationBridge'

describe('Location Bridge (Phase 3B GPS Foundation)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('evaluatePermissionStatus', () => {
    it('recognizes precise location when fine permission is granted', () => {
      const status: PermissionStatus = {
        location: 'granted',
        coarseLocation: 'granted',
      }
      const evaluated = evaluatePermissionStatus(status)
      expect(evaluated.granted).toBe(true)
      expect(evaluated.accuracy).toBe('precise')
      expect(evaluated.state).toBe('granted')
      expect(evaluated.isCoarseOnly).toBe(false)
    })

    it('supports approximate location when only coarse permission is granted without rejecting it', () => {
      const status: PermissionStatus = {
        location: 'denied',
        coarseLocation: 'granted',
      }
      const evaluated = evaluatePermissionStatus(status)
      expect(evaluated.granted).toBe(true)
      expect(evaluated.accuracy).toBe('approximate')
      expect(evaluated.state).toBe('granted')
      expect(evaluated.isCoarseOnly).toBe(true)
    })

    it('identifies prompt and prompt-with-rationale states correctly', () => {
      const promptStatus: PermissionStatus = {
        location: 'prompt',
        coarseLocation: 'prompt',
      }
      expect(evaluatePermissionStatus(promptStatus).granted).toBe(false)
      expect(evaluatePermissionStatus(promptStatus).state).toBe('prompt')

      const rationaleStatus: PermissionStatus = {
        location: 'prompt-with-rationale',
        coarseLocation: 'prompt',
      }
      expect(evaluatePermissionStatus(rationaleStatus).granted).toBe(false)
      expect(evaluatePermissionStatus(rationaleStatus).state).toBe('prompt-with-rationale')
    })

    it('identifies denied status when both permissions are denied', () => {
      const deniedStatus: PermissionStatus = {
        location: 'denied',
        coarseLocation: 'denied',
      }
      const evaluated = evaluatePermissionStatus(deniedStatus)
      expect(evaluated.granted).toBe(false)
      expect(evaluated.state).toBe('denied')
      expect(evaluated.accuracy).toBe('none')
    })
  })

  describe('normalizeLocationError', () => {
    it('normalizes location services disabled error (GPS switch turned off on device)', () => {
      const err = new Error('Location services are not enabled')
      const normalized = normalizeLocationError(err)
      expect(normalized.code).toBe('services_disabled')
      expect(normalized.message).toContain('Location services are disabled')
    })

    it('normalizes GPS acquisition timeout error', () => {
      const err = { code: 3, message: 'Timeout expired' }
      const normalized = normalizeLocationError(err)
      expect(normalized.code).toBe('timeout')
      expect(normalized.message).toContain('timed out')
    })

    it('normalizes user denied permission error', () => {
      const err = { code: 1, message: 'User denied Geolocation' }
      const normalized = normalizeLocationError(err)
      expect(normalized.code).toBe('permission_denied')
      expect(normalized.message).toContain('denied')
    })

    it('normalizes position unavailable error', () => {
      const err = { code: 2, message: 'Position unavailable' }
      const normalized = normalizeLocationError(err)
      expect(normalized.code).toBe('position_unavailable')
    })

    it('handles unexpected and nullish errors cleanly', () => {
      expect(normalizeLocationError(null).code).toBe('unknown')
      expect(normalizeLocationError(undefined).code).toBe('unknown')
      expect(normalizeLocationError('unexpected string error').code).toBe('unknown')
    })
  })

  describe('checkLocationPermission & requestLocationPermission', () => {
    it('calls VaultGeolocation.checkPermissions and maps to domain result', async () => {
      vi.spyOn(VaultGeolocation, 'checkPermissions').mockResolvedValue({
        location: 'granted',
        coarseLocation: 'granted',
      })

      const res = await checkLocationPermission()
      expect(res.granted).toBe(true)
      expect(res.accuracy).toBe('precise')
    })

    it('requests both fine and coarse permissions together on Android', async () => {
      const requestSpy = vi.spyOn(VaultGeolocation, 'requestPermissions').mockResolvedValue({
        location: 'granted',
        coarseLocation: 'granted',
      })

      const res = await requestLocationPermission()
      expect(requestSpy).toHaveBeenCalledWith({
        permissions: ['location', 'coarseLocation'],
      })
      expect(res.granted).toBe(true)
    })

    it('handles web platform when requestPermissions is not supported by plugin', async () => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false)
      vi.spyOn(VaultGeolocation, 'requestPermissions').mockRejectedValue(new Error('not implemented on web'))

      const res = await requestLocationPermission()
      expect(res.granted).toBe(false)
      expect(res.state).toBe('prompt')
    })
  })

  describe('openAppSettings', () => {
    it('opens the native app settings bridge on Android', async () => {
      vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android')
      const openSpy = vi.spyOn(VaultAppSettings, 'openAppSettings').mockResolvedValue({ opened: true })

      await expect(openAppSettings()).resolves.toEqual({ opened: true })
      expect(openSpy).toHaveBeenCalledOnce()
    })

    it('does not call an Android plugin on web', async () => {
      vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('web')
      const openSpy = vi.spyOn(VaultAppSettings, 'openAppSettings')

      await expect(openAppSettings()).resolves.toEqual({ opened: false })
      expect(openSpy).not.toHaveBeenCalled()
    })
  })

  describe('getCurrentLocation', () => {
    it('acquires valid coordinates and returns success result', async () => {
      const mockPosition: Position = {
        timestamp: 1789461000000,
        coords: {
          latitude: 17.4065,
          longitude: 78.4691,
          accuracy: 12.5,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
      }

      vi.spyOn(VaultGeolocation, 'getCurrentPosition').mockResolvedValue(mockPosition)

      const result = await getCurrentLocation({ enableHighAccuracy: true })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.coords.lat).toBe(17.4065)
        expect(result.coords.lng).toBe(78.4691)
        expect(result.accuracy).toBe(12.5)
        expect(result.timestamp).toBe(1789461000000)
      }
    })

    it('rejects invalid or out-of-range coordinates from hardware provider', async () => {
      const invalidPosition: Position = {
        timestamp: Date.now(),
        coords: {
          latitude: 95.0, // out of range
          longitude: 78.4691,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
      }

      vi.spyOn(VaultGeolocation, 'getCurrentPosition').mockResolvedValue(invalidPosition)

      const result = await getCurrentLocation()
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe('invalid_coordinates')
      }
    })

    it('normalizes errors thrown during position acquisition', async () => {
      vi.spyOn(VaultGeolocation, 'getCurrentPosition').mockRejectedValue({
        code: 3,
        message: 'Timeout acquiring location',
      })

      const result = await getCurrentLocation()
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe('timeout')
      }
    })

    it('passes default options with 10s timeout and 30s maximumAge', async () => {
      const getSpy = vi.spyOn(VaultGeolocation, 'getCurrentPosition').mockResolvedValue({
        timestamp: Date.now(),
        coords: { latitude: 17.4, longitude: 78.4, accuracy: 10 },
      } as Position)

      await getCurrentLocation()
      expect(getSpy).toHaveBeenCalledWith({
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000,
      })
    })

    it('allows overriding options for explicit refresh with maximumAge 0', async () => {
      const getSpy = vi.spyOn(VaultGeolocation, 'getCurrentPosition').mockResolvedValue({
        timestamp: Date.now(),
        coords: { latitude: 17.4, longitude: 78.4, accuracy: 10 },
      } as Position)

      await getCurrentLocation({ maximumAge: 0, timeout: 8000 })
      expect(getSpy).toHaveBeenCalledWith({
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 0,
      })
    })
  })
})

