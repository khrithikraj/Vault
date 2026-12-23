import { haversineDistanceKm, isValidLatitude, isValidLongitude, normalizeAddress } from '../geo'
import type { AccuracyValidationResult, GeocodingRawCandidate } from './types'

const VENUE_CLASSES = new Set([
  'amenity',
  'shop',
  'tourism',
  'leisure',
  'historic',
  'craft',
  'office',
])

const COARSE_TYPES = new Set([
  'city',
  'administrative',
  'state',
  'country',
  'continent',
  'county',
  'region',
  'state_district',
  'island',
])

const STOP_WORDS = new Set([
  'and',
  'the',
  'of',
  'to',
  'in',
  'at',
  'near',
  'opp',
  'opposite',
  'beside',
  'behind',
  'branch',
  'road',
  'cross',
  'main',
  'block',
  'stage',
  'phase',
  'layout',
  'street',
  'lane',
])

function extractTokens(str: string): string[] {
  return normalizeAddress(str)
    .split(/[^a-z0-9]+/i)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token))
}

function calculateBboxDiagonalKm(bbox: string[] | number[] | undefined): number | null {
  if (!bbox || bbox.length < 4) return null
  const south = Number(bbox[0])
  const north = Number(bbox[1])
  const west = Number(bbox[2])
  const east = Number(bbox[3])
  if (
    !isValidLatitude(south) ||
    !isValidLatitude(north) ||
    !isValidLongitude(west) ||
    !isValidLongitude(east)
  ) {
    return null
  }
  return haversineDistanceKm(south, west, north, east)
}

/**
 * Multi-signal geocoding accuracy validator.
 * Evaluates candidate against target title, address, class/type, and geographic bounding box.
 * Guarantees that city/state centroids and overly coarse matches are rejected.
 */
export function validateGeocodingCandidate(
  candidate: GeocodingRawCandidate,
  target: {
    title: string
    address: string
  },
): AccuracyValidationResult {
  const lat = typeof candidate.lat === 'number' ? candidate.lat : Number(candidate.lat)
  const lng = typeof candidate.lng === 'number'
    ? candidate.lng
    : typeof candidate.lon === 'number'
      ? candidate.lon
      : Number(candidate.lng ?? candidate.lon)

  if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
    return {
      accepted: false,
      reason: 'invalid_coordinates',
      message: 'Candidate latitude or longitude is invalid or out of range.',
    }
  }

  const rawClass = (candidate.class ?? '').toLowerCase().trim()
  const rawType = (candidate.type ?? '').toLowerCase().trim()
  const placeRank = typeof candidate.place_rank === 'number' ? candidate.place_rank : 0

  // 1. Immediate rejection of broad administrative, city, state, or country centroids
  if (COARSE_TYPES.has(rawType) || (placeRank > 0 && placeRank < 16)) {
    return {
      accepted: false,
      reason: 'coarse_centroid',
      message: `Match is an administrative or regional centroid (${rawType || 'rank ' + placeRank}), not a physical venue or street.`,
    }
  }

  // 2. Bounding box sanity check
  const bboxDiagonal = calculateBboxDiagonalKm(candidate.boundingbox)
  if (bboxDiagonal !== null && bboxDiagonal > 8.0) {
    return {
      accepted: false,
      reason: 'out_of_bounds',
      message: `Bounding box diagonal (${bboxDiagonal.toFixed(1)}km) exceeds maximum 8km locality threshold.`,
    }
  }

  const candidateDisplayName = normalizeAddress(candidate.display_name ?? '')
  const candidateName = normalizeAddress(candidate.name ?? '')

  // 3. Venue Name Relevance
  const titleTokens = extractTokens(target.title)
  let nameMatchCount = 0
  for (const token of titleTokens) {
    if (candidateName.includes(token) || candidateDisplayName.includes(token)) {
      nameMatchCount++
    }
  }
  const nameRelevance = titleTokens.length > 0 ? nameMatchCount / titleTokens.length : 0

  // 4. Address & Locality Relevance
  // Check for 6-digit Indian PIN code match
  const pinMatch = target.address.match(/\b\d{6}\b/)
  const targetPin = pinMatch ? pinMatch[0] : null
  const pinMatched = targetPin ? candidateDisplayName.includes(targetPin) : false

  const addressTokens = extractTokens(target.address)
  let addressMatchCount = 0
  for (const token of addressTokens) {
    if (candidateDisplayName.includes(token)) {
      addressMatchCount++
    }
  }
  const addressRelevance = addressTokens.length > 0 ? addressMatchCount / addressTokens.length : 0

  const isVenueClass = VENUE_CLASSES.has(rawClass)
  const isStreetOrBuilding =
    rawClass === 'highway' ||
    rawClass === 'building' ||
    (rawClass === 'place' && (rawType === 'house' || rawType === 'yes' || rawType === 'street' || rawType === 'residential'))

  // Evaluation: EXACT venue match
  if (isVenueClass && nameRelevance >= 0.5 && (bboxDiagonal === null || bboxDiagonal <= 1.0)) {
    return {
      accepted: true,
      accuracy: 'exact',
      lat,
      lng,
      displayName: candidate.display_name,
      confidence: Math.min(1.0, 0.7 + nameRelevance * 0.3),
      reason: `Exact venue match: amenity "${candidate.name || rawType}" matched title tokens.`,
    }
  }

  // Evaluation: STREET level match
  if (
    (isStreetOrBuilding || isVenueClass || placeRank >= 20) &&
    (pinMatched || addressRelevance >= 0.3) &&
    (bboxDiagonal === null || bboxDiagonal <= 3.0)
  ) {
    return {
      accepted: true,
      accuracy: 'street',
      lat,
      lng,
      displayName: candidate.display_name,
      confidence: Math.min(0.85, 0.5 + addressRelevance * 0.35),
      reason: `Street or building level match along target address.`,
    }
  }

  // Evaluation: LOCALITY match
  // Must match at least PIN code or significant address tokens, and bbox must be <= 8km
  if (
    (pinMatched || addressRelevance >= 0.25) &&
    (bboxDiagonal === null || bboxDiagonal <= 8.0) &&
    placeRank >= 16
  ) {
    return {
      accepted: true,
      accuracy: 'locality',
      lat,
      lng,
      displayName: candidate.display_name,
      confidence: 0.5,
      reason: `Locality / neighborhood centroid match (${rawType || 'place'}).`,
    }
  }

  return {
    accepted: false,
    reason: 'irrelevant',
    message: 'Candidate did not meet required name, street, or locality relevance thresholds.',
  }
}

