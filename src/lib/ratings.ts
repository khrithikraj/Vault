/**
 * Favorites + "tried entries" ratings — both stored inside `VaultItem.metadata`
 * (no DB migration required) under reserved keys that never collide with
 * user-defined category field_schema keys because those are always plain,
 * non-prefixed identifiers.
 */
 
import type { VaultItem, VaultCoords } from '../types/app'
import { isItemFavorite } from './favorites'
import { BRANCHES_KEY } from './branches'
import { areCoordsFresh, COORDS_KEY, parseCoords } from './geo'

export type TriedEntry = {
  id: string
  name: string
  rating: number
  note?: string
}

export type CategoryReview = {
  rating: number | null
  note: string
}

const FAVORITE_KEY = '__favorite'
const TRIED_KEY = '__triedEntries'
const CATEGORY_REVIEW_KEY = '__categoryReview'

export const RESOLUTION_KEY = '__resolution'

/** Internal keys that must never be exposed to the generic per-category field editor
 * (and are always re-merged verbatim when a generic edit saves). */
export const INTERNAL_METADATA_KEYS = [
  FAVORITE_KEY,
  TRIED_KEY,
  CATEGORY_REVIEW_KEY,
  BRANCHES_KEY,
  COORDS_KEY,
  RESOLUTION_KEY,
] as const
 
/** Pulls just the internal keys out of an item's metadata, to be re-merged after a generic edit. */
export function internalMetadata(item: VaultItem): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of INTERNAL_METADATA_KEYS) {
    if (item.metadata?.[key] !== undefined) out[key] = item.metadata[key]
  }
  return out
}

/**
 * Resolves final item metadata when saving an edited item.
 * Preserves internal metadata (favorites, tried entries, branch locations).
 * Preserves valid coordinates if the address/location is unchanged or equivalent after normalization.
 * Invalidates coordinates if the address or location was changed or cleared.
 */
export function resolveItemSaveMetadata(
  item: VaultItem,
  cleanMeta: Record<string, unknown>,
  editMetadata?: Record<string, string>,
  explicitCoords?: VaultCoords | null,
): Record<string, unknown> {
  const merged: Record<string, unknown> = {
    ...cleanMeta,
    ...internalMetadata(item),
  }

  // Determine the effective address/location from the edited fields
  let effectiveAddress: string | null = null
  if (typeof cleanMeta.address === 'string') {
    effectiveAddress = cleanMeta.address.trim()
  } else if (typeof cleanMeta.location === 'string') {
    effectiveAddress = cleanMeta.location.trim()
  } else if (editMetadata && ('address' in editMetadata || 'location' in editMetadata)) {
    // Address/location field was present in the editor form but cleared by user
    effectiveAddress = ''
  }

  // If explicitCoords is passed (either VaultCoords or null):
  if (explicitCoords !== undefined) {
    if (explicitCoords === null) {
      delete merged[COORDS_KEY]
    } else {
      const parsedExplicit = parseCoords(explicitCoords)
      if (parsedExplicit) {
        if (effectiveAddress !== null) {
          if (areCoordsFresh(parsedExplicit, effectiveAddress)) {
            merged[COORDS_KEY] = parsedExplicit
          } else {
            // Address changed after coords were snapshotted
            delete merged[COORDS_KEY]
          }
        } else {
          // If no address field was in the edit form, check against existing item address
          const existingAddr =
            typeof item.metadata?.address === 'string'
              ? item.metadata.address
              : typeof item.metadata?.location === 'string'
                ? item.metadata.location
                : ''
          if (areCoordsFresh(parsedExplicit, existingAddr)) {
            merged[COORDS_KEY] = parsedExplicit
          } else {
            delete merged[COORDS_KEY]
          }
        }
      } else {
        delete merged[COORDS_KEY]
      }
    }
    return merged
  }

  const rawCoords = item.metadata?.[COORDS_KEY]
  const parsed = parseCoords(rawCoords)

  if (effectiveAddress !== null) {
    // An address or location field was edited or cleared
    if (parsed && areCoordsFresh(parsed, effectiveAddress)) {
      merged[COORDS_KEY] = parsed
    } else {
      delete merged[COORDS_KEY]
      delete merged[RESOLUTION_KEY]
    }
  } else if (parsed) {
    // No address or location field was part of this edit (e.g. non-location category or title/notes-only edit)
    merged[COORDS_KEY] = parsed
  } else {
    delete merged[COORDS_KEY]
  }

  return merged
}
 
export function isFavorite(item: VaultItem): boolean {
  return isItemFavorite(item)
}
 
/** Returns a full metadata patch (spreads existing metadata) with the favorite flag flipped. */
export function withFavoriteToggled(item: VaultItem): Record<string, unknown> {
  return { ...item.metadata, [FAVORITE_KEY]: !isFavorite(item) }
}
 
export function getTriedEntries(item: VaultItem): TriedEntry[] {
  const raw = item.metadata?.[TRIED_KEY]
  return Array.isArray(raw) ? (raw as TriedEntry[]) : []
}
 
/** Average of all tried-entry ratings, rounded to 1 decimal — null when there are none yet. */
export function averageRating(item: VaultItem): number | null {
  const reviewRating = getCategoryReview(item).rating
  if (reviewRating !== null) return reviewRating

  const entries = getTriedEntries(item)
  if (entries.length === 0) return null
  const sum = entries.reduce((total, entry) => total + entry.rating, 0)
  return Math.round((sum / entries.length) * 10) / 10
}

export function getCategoryReview(item: VaultItem): CategoryReview {
  const raw = item.metadata?.[CATEGORY_REVIEW_KEY]
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { rating: null, note: '' }
  }

  const review = raw as Record<string, unknown>
  const rating = typeof review.rating === 'number' &&
    Number.isFinite(review.rating) &&
    review.rating >= 1 &&
    review.rating <= 5
    ? Math.round(review.rating)
    : null
  const note = typeof review.note === 'string' ? review.note : ''
  return { rating, note }
}
 
export function withTriedEntryAdded(
  item: VaultItem,
  input: { name: string; rating: number; note?: string },
): Record<string, unknown> {
  const entry: TriedEntry = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    rating: Math.min(5, Math.max(1, Math.round(input.rating))),
    note: input.note?.trim() || undefined,
  }
  return { ...item.metadata, [TRIED_KEY]: [...getTriedEntries(item), entry] }
}
 
export function withTriedEntryRemoved(item: VaultItem, entryId: string): Record<string, unknown> {
  return {
    ...item.metadata,
    [TRIED_KEY]: getTriedEntries(item).filter((entry) => entry.id !== entryId),
  }
}

export function withCategoryReviewUpdated(
  item: VaultItem,
  input: { rating: number | null; note: string },
): Record<string, unknown> {
  const metadata = { ...item.metadata }
  const rating = input.rating === null || input.rating < 1
    ? null
    : Math.min(5, Math.max(1, Math.round(input.rating)))
  const note = input.note.trim()

  if (rating === null && !note) {
    delete metadata[CATEGORY_REVIEW_KEY]
  } else {
    metadata[CATEGORY_REVIEW_KEY] = { rating, note }
  }
  return metadata
}
 
 