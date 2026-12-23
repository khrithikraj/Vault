import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { APP_USER_AGENT } from './geocoding/transport'
import { parseMapUrl } from './mapUrlParser'

/**
 * Exact allowlist of supported Google Maps short-link origin hostnames.
 * Wildcards are strictly forbidden.
 */
export const ALLOWED_SHORT_ORIGIN_HOSTS = new Set([
  'share.google',
  'maps.app.goo.gl',
  'goo.gl',
])

/**
 * Exact allowlist of supported redirect destination hostnames.
 * Wildcards are strictly forbidden.
 */
export const ALLOWED_DESTINATION_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'maps.google.com',
  'www.google.co.in',
  'google.co.in',
  'maps.app.goo.gl',
  'share.google',
  'goo.gl',
])

export const MAX_REDIRECT_HOPS = 5
export const RESOLVER_TIMEOUT_MS = 5000

export type ShortUrlResolutionSuccess = {
  success: true
  expandedUrl: string
  coords: {
    lat: number
    lng: number
  }
  provider: 'google'
}

export type ShortUrlResolutionFailure = {
  success: false
  reason:
    | 'unsupported_domain'
    | 'invalid_protocol'
    | 'invalid_port'
    | 'credentials_present'
    | 'ip_literal_forbidden'
    | 'loop_detected'
    | 'excessive_redirects'
    | 'timeout'
    | 'no_coordinates'
    | 'web_unsupported'
    | 'network_error'
  message: string
}

export type ShortUrlResolutionResult =
  | ShortUrlResolutionSuccess
  | ShortUrlResolutionFailure

/**
 * Validates a URL against strict security criteria before making any network call.
 */
export function validateRedirectUrlSecurity(
  rawUrl: string,
  options?: { isOrigin?: boolean },
): { valid: true; parsed: URL } | { valid: false; reason: ShortUrlResolutionFailure['reason']; message: string } {
  let parsed: URL
  try {
    const trimmed = String(rawUrl ?? '').trim()
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`)
  } catch {
    return {
      valid: false,
      reason: 'unsupported_domain',
      message: 'Invalid URL format.',
    }
  }

  // 1. Protocol must be HTTPS
  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: 'invalid_protocol',
      message: 'Only secure HTTPS URLs are permitted.',
    }
  }

  // 2. Port must be standard
  if (parsed.port !== '' && parsed.port !== '443') {
    return {
      valid: false,
      reason: 'invalid_port',
      message: 'Non-standard network ports are strictly prohibited.',
    }
  }

  // 3. Credentials (user/pass in URL) are forbidden
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: 'credentials_present',
      message: 'Embedded URL credentials are not permitted.',
    }
  }

  const host = parsed.hostname.toLowerCase()

  // 4. IP literals and localhost are forbidden (SSRF protection)
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    host.includes(':') ||
    host.startsWith('[')
  ) {
    return {
      valid: false,
      reason: 'ip_literal_forbidden',
      message: 'Direct IP literals and local network destinations are strictly prohibited.',
    }
  }

  // 5. Origin vs Destination Host Allowlist check (Exact matches only)
  if (options?.isOrigin) {
    if (!ALLOWED_SHORT_ORIGIN_HOSTS.has(host)) {
      return {
        valid: false,
        reason: 'unsupported_domain',
        message: 'Only supported Google Maps short links (share.google, maps.app.goo.gl, goo.gl/maps) can be resolved.',
      }
    }
    if (host === 'goo.gl' && !parsed.pathname.startsWith('/maps')) {
      return {
        valid: false,
        reason: 'unsupported_domain',
        message: 'Only goo.gl/maps links are supported.',
      }
    }
  } else {
    if (!ALLOWED_DESTINATION_HOSTS.has(host)) {
      return {
        valid: false,
        reason: 'unsupported_domain',
        message: `Redirect to unauthorized destination (${host}) was blocked.`,
      }
    }
  }

  return { valid: true, parsed }
}

/**
 * Checks if a string is a supported Google Maps short link that can be resolved.
 */
export function isSupportedShortMapUrl(url: string): boolean {
  const validation = validateRedirectUrlSecurity(url, { isOrigin: true })
  return validation.valid
}

/**
 * Resolves a supported Google Maps short URL to its full destination URL
 * and extracts geographic coordinates.
 *
 * Enforces:
 * - Exact allowlisted source and destination hosts
 * - HTTPS only
 * - No IP literals / localhost
 * - Max 5 redirect hops
 * - 5-second timeout
 * - No forwarded credentials or cookies
 * - Client-side native Android execution via CapacitorHttp
 */
export async function resolveShortMapUrl(
  shortUrl: string,
  platformOverride?: { isNative?: boolean },
): Promise<ShortUrlResolutionResult> {
  const isNative = platformOverride?.isNative ?? Capacitor.isNativePlatform()

  // 1. Initial URL validation
  const initialCheck = validateRedirectUrlSecurity(shortUrl, { isOrigin: true })
  if (!initialCheck.valid) {
    return {
      success: false,
      reason: initialCheck.reason,
      message: initialCheck.message,
    }
  }

  // 2. Browser / PWA environment handling
  if (!isNative) {
    return {
      success: false,
      reason: 'web_unsupported',
      message:
        'Short links cannot be resolved directly in browser due to CORS. Please open the link in your browser and copy the full Google Maps URL with coordinates.',
    }
  }

  // 3. Step-by-step redirect resolution with loop and hop limits
  let currentUrl = initialCheck.parsed.toString()
  const visitedUrls = new Set<string>()
  let hops = 0

  while (hops < MAX_REDIRECT_HOPS) {
    if (visitedUrls.has(currentUrl)) {
      return {
        success: false,
        reason: 'loop_detected',
        message: 'A redirect loop was detected while resolving this link.',
      }
    }
    visitedUrls.add(currentUrl)

    try {
      const response = await CapacitorHttp.get({
        url: currentUrl,
        headers: {
          'User-Agent': APP_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        connectTimeout: RESOLVER_TIMEOUT_MS,
        readTimeout: RESOLVER_TIMEOUT_MS,
        disableRedirects: true,
      })

      const status = response.status
      const locationHeader = response.headers?.['Location'] || response.headers?.['location']

      // A. Redirect response (301, 302, 303, 307, 308)
      if ((status === 301 || status === 302 || status === 303 || status === 307 || status === 308) && locationHeader) {
        hops++
        // Resolve relative redirects against current URL
        let nextTarget: string
        try {
          nextTarget = new URL(locationHeader, currentUrl).toString()
        } catch {
          return {
            success: false,
            reason: 'unsupported_domain',
            message: 'Redirect response contained an invalid destination URL.',
          }
        }

        const hopCheck = validateRedirectUrlSecurity(nextTarget, { isOrigin: false })
        if (!hopCheck.valid) {
          return {
            success: false,
            reason: hopCheck.reason,
            message: hopCheck.message,
          }
        }

        // Fast-path: if the redirect destination URL already contains coordinates, return immediately
        const parsedRedirect = parseMapUrl(nextTarget)
        if (parsedRedirect.success) {
          return {
            success: true,
            expandedUrl: nextTarget,
            coords: parsedRedirect.coords,
            provider: 'google',
          }
        }

        currentUrl = nextTarget
        continue
      }

      // B. Terminal response (status 200 or following completed)
      // Check if the current URL or response.url has coordinates
      const candidateUrls = [currentUrl]
      if (response.url && response.url !== currentUrl) {
        const resUrlCheck = validateRedirectUrlSecurity(response.url, { isOrigin: false })
        if (resUrlCheck.valid) {
          candidateUrls.unshift(response.url)
        }
      }

      for (const candidate of candidateUrls) {
        const parsed = parseMapUrl(candidate)
        if (parsed.success) {
          return {
            success: true,
            expandedUrl: candidate,
            coords: parsed.coords,
            provider: 'google',
          }
        }
      }

      // If response body contains a meta refresh or canonical link with coordinates
      if (typeof response.data === 'string') {
        const metaMatch = response.data.match(/<meta[^>]*content=["']\d+;\s*url=([^"']+)["']/i)
        if (metaMatch?.[1]) {
          try {
            const metaUrl = new URL(metaMatch[1], currentUrl).toString()
            const metaCheck = validateRedirectUrlSecurity(metaUrl, { isOrigin: false })
            if (metaCheck.valid) {
              const parsedMeta = parseMapUrl(metaUrl)
              if (parsedMeta.success) {
                return {
                  success: true,
                  expandedUrl: metaUrl,
                  coords: parsedMeta.coords,
                  provider: 'google',
                }
              }
            }
          } catch {
            // Ignore malformed meta tag
          }
        }
      }

      return {
        success: false,
        reason: 'no_coordinates',
        message: 'The link was resolved successfully, but did not contain coordinates.',
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      if (msg.toLowerCase().includes('timeout') || msg.toLowerCase().includes('timed out')) {
        return {
          success: false,
          reason: 'timeout',
          message: 'Resolving the short link timed out after 5 seconds.',
        }
      }
      return {
        success: false,
        reason: 'network_error',
        message: 'Could not resolve the link due to a network connection error.',
      }
    }
  }

  return {
    success: false,
    reason: 'excessive_redirects',
    message: `Exceeded maximum allowable redirect limit (${MAX_REDIRECT_HOPS} hops).`,
  }
}
