import { isValidLatitude, isValidLongitude } from './geo'

export type MapUrlProvider = 'google' | 'apple' | 'osm' | 'generic'

export type MapUrlParseSuccess = {
  success: true
  coords: {
    lat: number
    lng: number
  }
  provider: MapUrlProvider
}

export type MapUrlParseFailureReason = 'invalid_url' | 'no_coordinates' | 'out_of_range'

export type MapUrlParseFailure = {
  success: false
  reason: MapUrlParseFailureReason
  message: string
  isShortUrl?: boolean
}

export type MapUrlParseResult = MapUrlParseSuccess | MapUrlParseFailure

const SHORT_URL_HOSTS = ['maps.app.goo.gl', 'goo.gl', 'share.google', 'bit.ly', 'tinyurl.com', 't.co']

/**
 * Checks if a hostname belongs to a known URL shortener.
 */
export function isShortUrlHost(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  return SHORT_URL_HOSTS.some((host) => lower === host || lower.endsWith('.' + host))
}

/**
 * Validates extracted latitude and longitude and returns a typed result.
 */
function validateExtracted(lat: number, lng: number, provider: MapUrlProvider): MapUrlParseResult {
  if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
    return {
      success: false,
      reason: 'out_of_range',
      message: `Extracted coordinates (${lat}, ${lng}) are out of valid geographic range (-90 to 90 lat, -180 to 180 lng).`,
    }
  }
  return {
    success: true,
    coords: { lat, lng },
    provider,
  }
}

/**
 * Parses a string coordinate pair of the form "lat,lng" or "lat, lng".
 */
export function parseCoordinatePairString(str: string): { lat: number; lng: number } | null {
  const parts = str.split(',')
  if (parts.length !== 2) return null
  const lat = Number(parts[0].trim())
  const lng = Number(parts[1].trim())
  if (Number.isNaN(lat) || Number.isNaN(lng) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null
  }
  return { lat, lng }
}

/**
 * Validates and returns a coordinate pair if the string matches "lat, lng" and values are in range.
 */
export function parseCoordinatePair(str: string): { lat: number; lng: number } | null {
  const pair = parseCoordinatePairString(str)
  if (!pair) return null
  if (!isValidLatitude(pair.lat) || !isValidLongitude(pair.lng)) return null
  return pair
}

/**
 * Pure function to extract geographic coordinates from supported map URLs.
 *
 * Supported formats:
 * - Google Maps:
 *   - Path coordinates: `/@17.4401,78.3489`
 *   - Query coordinates: `?q=17.4401,78.3489` or `?query=17.4401,78.3489`
 *   - Data payload: `!3d17.4401!4d78.3489`
 * - Apple Maps:
 *   - Location param: `?ll=17.4401,78.3489` or `?sll=17.4401,78.3489`
 *   - Query coordinates: `?q=17.4401,78.3489`
 * - OpenStreetMap:
 *   - Fragment map view: `#map=16/17.4401/78.3489`
 *   - Marker params: `?mlat=17.4401&mlon=78.3489`
 *   - Coordinate params: `?lat=17.4401&lon=78.3489`
 */
export function parseMapUrl(inputUrl: string): MapUrlParseResult {
  const trimmed = String(inputUrl ?? '').trim()
  if (!trimmed) {
    return {
      success: false,
      reason: 'invalid_url',
      message: 'Please provide a map URL or coordinates.',
    }
  }

  // 0. Check if input is a direct coordinate pair: "14.6548, 77.5932"
  const directPair = parseCoordinatePairString(trimmed)
  if (directPair) {
    return validateExtracted(directPair.lat, directPair.lng, 'generic')
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(trimmed)
  } catch {
    // If user pasted without protocol, try prefixing https://
    try {
      parsedUrl = new URL(`https://${trimmed}`)
    } catch {
      return {
        success: false,
        reason: 'invalid_url',
        message: 'Invalid URL format. Please enter a valid web link.',
      }
    }
  }

  const hostname = parsedUrl.hostname.toLowerCase()
  const pathname = parsedUrl.pathname
  const searchParams = parsedUrl.searchParams
  const hash = parsedUrl.hash

  // 1. Check for URL shorteners (e.g. share.google, maps.app.goo.gl)
  if (isShortUrlHost(hostname)) {
    return {
      success: false,
      reason: 'no_coordinates',
      isShortUrl: true,
      message:
        'This is a shortened map link (such as share.google or maps.app.goo.gl). Tap "Resolve link" to expand it, or open it in a browser and copy the full URL.',
    }
  }

  // 2. OpenStreetMap formats
  if (hostname.includes('openstreetmap.org')) {
    // Check hash: #map=16/17.4401/78.3489
    if (hash) {
      const match = hash.match(/#map=\d+(?:\.\d+)?\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/)
      if (match) {
        const lat = Number(match[1])
        const lng = Number(match[2])
        return validateExtracted(lat, lng, 'osm')
      }
    }

    // Check query params: mlat/mlon or lat/lon
    const mlat = searchParams.get('mlat')
    const mlon = searchParams.get('mlon')
    if (mlat && mlon) {
      const lat = Number(mlat)
      const lng = Number(mlon)
      if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
        return validateExtracted(lat, lng, 'osm')
      }
    }

    const qLat = searchParams.get('lat')
    const qLon = searchParams.get('lon')
    if (qLat && qLon) {
      const lat = Number(qLat)
      const lng = Number(qLon)
      if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
        return validateExtracted(lat, lng, 'osm')
      }
    }
  }

  // 3. Apple Maps formats
  if (hostname.includes('maps.apple.com')) {
    const ll = searchParams.get('ll') || searchParams.get('sll')
    if (ll) {
      const pair = parseCoordinatePairString(ll)
      if (pair) {
        return validateExtracted(pair.lat, pair.lng, 'apple')
      }
    }

    const q = searchParams.get('q')
    if (q) {
      const pair = parseCoordinatePairString(q)
      if (pair) {
        return validateExtracted(pair.lat, pair.lng, 'apple')
      }
    }
  }

  // 4. Google Maps formats
  if (hostname.includes('google.') && (hostname.includes('maps') || pathname.startsWith('/maps'))) {
    // Check data parameter for !3dlat!4dlng (Google Place data payload)
    const dataMatches = Array.from(
      (pathname + parsedUrl.search).matchAll(/!3d(-?\d+(?:\.\d+)?)[!&]4d(-?\d+(?:\.\d+)?)/g),
    )
    if (dataMatches.length > 0) {
      const placePins = new Set(
        dataMatches.map((match) => `${Number(match[1])},${Number(match[2])}`),
      )
      if (placePins.size > 1) {
        return {
          success: false,
          reason: 'no_coordinates',
          message: 'This Google Maps link contains conflicting place pins. Verify the destination in Maps or enter coordinates manually before updating it.',
        }
      }
      const lat = Number(dataMatches[0][1])
      const lng = Number(dataMatches[0][2])
      return validateExtracted(lat, lng, 'google')
    }

    // Explicit destination query coordinates are more reliable than the map viewport.
    const q = searchParams.get('q') || searchParams.get('query')
    if (q) {
      // Could be "loc:17.44,78.49" or "17.44,78.49"
      const cleanQ = q.replace(/^loc:\s*/i, '').trim()
      const pair = parseCoordinatePairString(cleanQ)
      if (pair) {
        return validateExtracted(pair.lat, pair.lng, 'google')
      }
    }

    // The @lat,lng path can be the current map viewport rather than the selected place.
    // Keep it as a fallback only when no explicit destination coordinates are present.
    const atMatch = pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
    if (atMatch) {
      const lat = Number(atMatch[1])
      const lng = Number(atMatch[2])
      return validateExtracted(lat, lng, 'google')
    }
  }

  // 5. Generic fallback for any map URL that supplies q=lat,lng or ll=lat,lng
  const genericLl = searchParams.get('ll') || searchParams.get('sll')
  if (genericLl) {
    const pair = parseCoordinatePairString(genericLl)
    if (pair) {
      return validateExtracted(pair.lat, pair.lng, 'generic')
    }
  }

  const genericQ = searchParams.get('q') || searchParams.get('query')
  if (genericQ) {
    const cleanQ = genericQ.replace(/^loc:\s*/i, '').trim()
    const pair = parseCoordinatePairString(cleanQ)
    if (pair) {
      return validateExtracted(pair.lat, pair.lng, 'generic')
    }
  }

  // Check if pathname contains /@lat,lng on any domain
  const genericAtMatch = pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  if (genericAtMatch) {
    const lat = Number(genericAtMatch[1])
    const lng = Number(genericAtMatch[2])
    return validateExtracted(lat, lng, 'generic')
  }

  return {
    success: false,
    reason: 'no_coordinates',
    message: 'No coordinate data found in this map link. Please enter coordinates manually or use a link containing latitude and longitude.',
  }
}

