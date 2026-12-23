import type { CoordinateAccuracy, LocationResolutionRecord, ResolutionStatus, VaultCoords } from '../../types/app'

export type { CoordinateAccuracy, LocationResolutionRecord, ResolutionStatus, VaultCoords }

export type GeocodingRawCandidate = {
  place_id?: number | string
  lat: string | number
  lon?: string | number
  lng?: string | number
  name?: string
  display_name: string
  class?: string
  type?: string
  place_rank?: number
  importance?: number
  boundingbox?: string[] | number[]
  address?: Record<string, string>
}

export type GeocodingSearchResult = {
  lat: number
  lng: number
  accuracy: CoordinateAccuracy
  displayName: string
  rawClass?: string
  rawType?: string
  placeRank?: number
  confidence: number
}

export type AccuracyValidationResult =
  | {
      accepted: true
      accuracy: CoordinateAccuracy
      lat: number
      lng: number
      displayName: string
      confidence: number
      reason: string
    }
  | {
      accepted: false
      reason: 'coarse_centroid' | 'out_of_bounds' | 'irrelevant' | 'invalid_coordinates'
      message: string
    }

export interface GeocodingProvider {
  readonly id: string
  readonly name: string
  search(query: string, options?: { countryCode?: string; timeoutMs?: number }): Promise<GeocodingRawCandidate[]>
}

export type GeocodingRuntimeConfig = {
  providerId: 'nominatim' | 'photon' | 'custom'
  endpoint: string
  rateLimitMs: number
}

