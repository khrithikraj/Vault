import { describe, expect, it } from 'vitest'
import type { VaultItem } from '../../src/types/app'
import {
  averageRating,
  getCategoryReview,
  getTriedEntries,
  resolveItemSaveMetadata,
  withCategoryReviewUpdated,
} from '../../src/lib/ratings'

function makeItem(metadata: Record<string, unknown> = {}): VaultItem {
  return {
    id: 'item-1',
    user_id: 'user-1',
    category_id: 'category-1',
    title: 'Saved item',
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    status: 'done',
    metadata,
    is_favorite: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  }
}

describe('category review metadata', () => {
  it('stores an optional overall review without dropping legacy tried entries or unrelated metadata', () => {
    const triedEntries = [{ id: 'legacy-entry', name: 'Old log', rating: 3 }]
    const item = makeItem({ __triedEntries: triedEntries, address: '1 Main Street' })
    const metadata = withCategoryReviewUpdated(item, { rating: 4, note: 'Worth revisiting.' })

    expect(metadata.__triedEntries).toBe(triedEntries)
    expect(metadata.address).toBe('1 Main Street')
    expect(metadata.__categoryReview).toEqual({ rating: 4, note: 'Worth revisiting.' })
    expect(getTriedEntries({ ...item, metadata })).toEqual(triedEntries)
  })

  it('uses the overall review for display ratings while retaining legacy averages as fallback', () => {
    const item = makeItem({
      __triedEntries: [
        { id: 'a', name: 'A', rating: 3 },
        { id: 'b', name: 'B', rating: 5 },
      ],
      __categoryReview: { rating: 5, note: 'Good overall.' },
    })

    expect(averageRating(item)).toBe(5)
    expect(averageRating({ ...item, metadata: { __triedEntries: item.metadata.__triedEntries } })).toBe(4)
  })

  it('clears only the overall review when both optional fields are empty', () => {
    const item = makeItem({
      __triedEntries: [{ id: 'legacy-entry', name: 'Old log', rating: 3 }],
      __categoryReview: { rating: 5, note: 'Keep history' },
    })
    const metadata = withCategoryReviewUpdated(item, { rating: null, note: '  ' })

    expect(metadata).not.toHaveProperty('__categoryReview')
    expect(metadata.__triedEntries).toEqual(item.metadata.__triedEntries)
  })

  it('preserves the review through a generic item edit', () => {
    const item = makeItem({
      __categoryReview: { rating: 4, note: 'Saved review' },
      __triedEntries: [{ id: 'legacy-entry', name: 'Old log', rating: 3 }],
    })

    const metadata = resolveItemSaveMetadata(item, { title: 'Saved item' }, {})
    expect(getCategoryReview({ ...item, metadata })).toEqual({ rating: 4, note: 'Saved review' })
    expect(getTriedEntries({ ...item, metadata })).toEqual(item.metadata.__triedEntries)
  })
})
