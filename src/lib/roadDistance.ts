import { supabase } from './supabase'

export type DistanceMode = 'straight_line' | 'road'

export type RoadRouteResult = {
  distanceMeters: number
  durationSeconds: number
}

export type RoadRouteError = {
  error: string
}

export type ComputeRoutesResponse = {
  travelMode: 'DRIVE'
  attribution: string
  remainingToday?: number
  results: Record<string, RoadRouteResult | RoadRouteError>
}

export const MAX_ROAD_ROUTE_DESTINATIONS = 5

export function isRoadRouteResult(
  value: RoadRouteResult | RoadRouteError | undefined,
): value is RoadRouteResult {
  return Boolean(
    value &&
      'distanceMeters' in value &&
      typeof value.distanceMeters === 'number' &&
      Number.isFinite(value.distanceMeters) &&
      'durationSeconds' in value &&
      typeof value.durationSeconds === 'number' &&
      Number.isFinite(value.durationSeconds),
  )
}

export function formatRoadDistanceKm(distanceMeters: number): string {
  const km = distanceMeters / 1000
  if (km < 0.05) return '< 0.1 km'
  if (km < 10) return `${km.toFixed(1)} km`
  return `${Math.round(km)} km`
}

export function formatDurationMinutes(durationSeconds: number): string {
  const mins = Math.max(1, Math.round(durationSeconds / 60))
  if (mins < 60) return `${mins} min`
  const hours = Math.floor(mins / 60)
  const rem = mins % 60
  return rem === 0 ? `${hours} hr` : `${hours} hr ${rem} min`
}

export async function fetchRoadDistances(
  origin: { lat: number; lng: number },
  destinations: Array<{ id: string; coords: { lat: number; lng: number } }>,
): Promise<{ ok: true; data: ComputeRoutesResponse } | { ok: false; error: string }> {
  const capped = destinations.slice(0, MAX_ROAD_ROUTE_DESTINATIONS)
  if (capped.length === 0) {
    return {
      ok: true,
      data: {
        travelMode: 'DRIVE',
        attribution: 'Routes data © Google Maps',
        results: {},
      },
    }
  }

  try {
    const { data, error } = await supabase.functions.invoke<ComputeRoutesResponse>('compute-routes', {
      body: { origin, destinations: capped },
    })

    if (error || !data || typeof data.results !== 'object') {
      return {
        ok: false,
        error: 'Road distance is currently unavailable. Showing straight-line estimates.',
      }
    }

    return { ok: true, data }
  } catch {
    return {
      ok: false,
      error: 'Road distance is currently unavailable. Showing straight-line estimates.',
    }
  }
}
