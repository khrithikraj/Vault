import type { GeocodingRuntimeConfig } from './types'

export const DEFAULT_GEOCODING_CONFIG: GeocodingRuntimeConfig = {
  providerId: 'nominatim',
  endpoint: 'https://nominatim.openstreetmap.org/search',
  rateLimitMs: 1100,
}

const ALLOWED_HOSTNAMES = new Set([
  'nominatim.openstreetmap.org',
  'photon.komoot.io',
])

/**
 * Validates a candidate endpoint against security rules:
 * - Must use HTTPS.
 * - Hostname must be in the strict allowlist.
 * - No credentials in URL.
 */
export function validateEndpointUrl(candidateUrl: string): boolean {
  if (!candidateUrl || typeof candidateUrl !== 'string') return false
  try {
    const parsed = new URL(candidateUrl.trim())
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    const hostname = parsed.hostname.toLowerCase()
    return ALLOWED_HOSTNAMES.has(hostname)
  } catch {
    return false
  }
}

/**
 * Resolves the active geocoding runtime configuration.
 * Validates any optional custom endpoint and falls back safely to the default.
 */
export function resolveRuntimeConfig(customConfig?: Partial<GeocodingRuntimeConfig> | null): GeocodingRuntimeConfig {
  if (!customConfig) {
    return DEFAULT_GEOCODING_CONFIG
  }

  const endpoint = customConfig.endpoint && validateEndpointUrl(customConfig.endpoint)
    ? customConfig.endpoint.trim()
    : DEFAULT_GEOCODING_CONFIG.endpoint

  const providerId = customConfig.providerId === 'photon'
    ? 'photon'
    : DEFAULT_GEOCODING_CONFIG.providerId

  const rateLimitMs = typeof customConfig.rateLimitMs === 'number' && customConfig.rateLimitMs >= 1000
    ? customConfig.rateLimitMs
    : DEFAULT_GEOCODING_CONFIG.rateLimitMs

  return {
    providerId,
    endpoint,
    rateLimitMs,
  }
}

