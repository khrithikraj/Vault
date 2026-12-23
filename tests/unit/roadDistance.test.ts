import { describe, expect, it, vi } from 'vitest'

const invokeMock = vi.fn()
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
}))

import {
  fetchRoadDistances,
  formatDurationMinutes,
  formatRoadDistanceKm,
  isRoadRouteResult,
  MAX_ROAD_ROUTE_DESTINATIONS,
} from '../../src/lib/roadDistance'

describe('roadDistance helpers', () => {
  it('formats road distances in km with rounding', () => {
    expect(formatRoadDistanceKm(20)).toBe('< 0.1 km')
    expect(formatRoadDistanceKm(4162)).toBe('4.2 km')
    expect(formatRoadDistanceKm(12400)).toBe('12 km')
  })

  it('formats driving durations cleanly', () => {
    expect(formatDurationMinutes(20)).toBe('1 min')
    expect(formatDurationMinutes(1013)).toBe('17 min')
    expect(formatDurationMinutes(3600)).toBe('1 hr')
    expect(formatDurationMinutes(4500)).toBe('1 hr 15 min')
  })

  it('validates route results vs error entries', () => {
    expect(isRoadRouteResult({ distanceMeters: 4162, durationSeconds: 1013 })).toBe(true)
    expect(isRoadRouteResult({ error: 'NO_ROUTE' })).toBe(false)
    expect(isRoadRouteResult(undefined)).toBe(false)
  })

  it('caps destinations per request and returns mocked route results', async () => {
    invokeMock.mockResolvedValueOnce({
      data: {
        travelMode: 'DRIVE',
        attribution: 'Routes data © Google Maps',
        results: {
          a: { distanceMeters: 4162, durationSeconds: 1013 },
        },
      },
      error: null,
    })

    const many = Array.from({ length: 8 }, (_, i) => ({
      id: `d${i}`,
      coords: { lat: 12.9 + i * 0.01, lng: 77.6 },
    }))
    const res = await fetchRoadDistances({ lat: 12.9756, lng: 77.6066 }, many)
    expect(res.ok).toBe(true)
    expect(invokeMock).toHaveBeenCalledTimes(1)
    const callBody = invokeMock.mock.calls[0][1].body as { destinations: unknown[] }
    expect(callBody.destinations).toHaveLength(MAX_ROAD_ROUTE_DESTINATIONS)
  })

  it('returns a safe fallback error when the edge function fails', async () => {
    invokeMock.mockResolvedValueOnce({
      data: null,
      error: new Error('network error'),
    })
    const res = await fetchRoadDistances(
      { lat: 12.9756, lng: 77.6066 },
      [{ id: 'a', coords: { lat: 12.9784, lng: 77.6408 } }],
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error).toContain('straight-line')
    }
  })
})
