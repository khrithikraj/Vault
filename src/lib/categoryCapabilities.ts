import type { Category } from '../types/app'

export type CategoryCapability = 'food' | 'buy' | 'watch' | 'visit'

const LEGACY_NAME_CAPABILITIES: Record<string, CategoryCapability> = {
  'food spots': 'food',
  'things to buy': 'buy',
  'shopping wishlist': 'buy',
  'movies & series': 'watch',
  'education reels': 'watch',
  temples: 'visit',
  'places to visit': 'visit',
}

export function getCategoryCapability(
  category?: Category | null,
): CategoryCapability | null {
  if (!category || !Array.isArray(category.field_schema)) return null

  const keys = new Set(category.field_schema.map((field) => field.key))
  if (keys.has('dish')) return 'food'
  if (keys.has('genre') || keys.has('platform') || keys.has('topic')) return 'watch'
  if (keys.has('best_time') || keys.has('best_season')) return 'visit'
  if (keys.has('brand') || (keys.has('price') && keys.has('link'))) return 'buy'

  if (keys.size > 0) return null
  return LEGACY_NAME_CAPABILITIES[category.name.trim().toLowerCase()] ?? null
}

export function isFoodCategory(category?: Category | null): boolean {
  return getCategoryCapability(category) === 'food'
}

export function getNearbyCategoryBucket(
  category?: Category | null,
): 'buy' | 'watch' | 'try' | 'visit' | null {
  const capability = getCategoryCapability(category)
  if (capability === 'food') return 'try'
  return capability
}
