import { delayMs, executeHttpGet } from './transport'
import type { GeocodingProvider, GeocodingRawCandidate, GeocodingRuntimeConfig } from './types'

export class NominatimProvider implements GeocodingProvider {
  readonly id = 'nominatim'
  readonly name = 'OpenStreetMap (Nominatim)'

  private endpoint: string
  private rateLimitMs: number
  private lastRequestTime = 0

  constructor(config?: GeocodingRuntimeConfig) {
    this.endpoint = config?.endpoint ?? 'https://nominatim.openstreetmap.org/search'
    this.rateLimitMs = config?.rateLimitMs ?? 1100
  }

  async search(
    query: string,
    options?: {
      countryCode?: string
      timeoutMs?: number
    },
  ): Promise<GeocodingRawCandidate[]> {
    const trimmed = query.trim()
    if (!trimmed) return []

    // 1. Enforce strict sequential rate limit
    const now = Date.now()
    const elapsed = now - this.lastRequestTime
    if (elapsed < this.rateLimitMs) {
      await delayMs(this.rateLimitMs - elapsed)
    }
    this.lastRequestTime = Date.now()

    // 2. Build search URL
    const params = new URLSearchParams({
      q: trimmed,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '5',
      countrycodes: options?.countryCode ?? 'in',
    })

    const url = `${this.endpoint}?${params.toString()}`

    // 3. Execute HTTP GET via universal transport
    const response = await executeHttpGet<GeocodingRawCandidate[]>(url, {
      timeoutMs: options?.timeoutMs ?? 10000,
    })

    if (response.status === 429) {
      throw new Error('Nominatim rate limit exceeded (HTTP 429). Pacing queue paused.')
    }

    if (response.status >= 500) {
      throw new Error(`Nominatim server error (HTTP ${response.status}).`)
    }

    if (response.status !== 200 || !Array.isArray(response.data)) {
      return []
    }

    return response.data
  }
}

