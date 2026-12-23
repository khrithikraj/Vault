// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ItemDetailOverlay } from '../../src/components/ItemDetailOverlay'
import type { Category, VaultItem } from '../../src/types/app'

afterEach(cleanup)

const foodCategory: Category = {
  id: 'food-category',
  user_id: 'user-1',
  name: 'Food Spots',
  color: '#c44800',
  icon: '🍜',
  is_default: true,
  field_schema: [],
  created_at: '2026-01-01T00:00:00.000Z',
}

const purchaseCategory: Category = {
  ...foodCategory,
  id: 'purchase-category',
  name: 'Things To Buy',
}

function makeItem(category: Category, metadata: Record<string, unknown> = {}): VaultItem {
  return {
    id: 'item-1',
    user_id: 'user-1',
    category_id: category.id,
    title: 'Saved record',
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

type UpdateItem = ComponentProps<typeof ItemDetailOverlay>['onUpdate']

function renderDetail(item: VaultItem, category: Category, onUpdate: UpdateItem) {
  render(
    <ItemDetailOverlay
      item={item}
      categories={[category]}
      category={category}
      onClose={vi.fn()}
      onToggle={vi.fn()}
      onDelete={async () => true}
      onToggleFavorite={vi.fn()}
      onUpdate={onUpdate}
    />,
  )
}

describe('ItemDetailOverlay category-aware reviews', () => {
  beforeEach(() => {
    window.matchMedia = (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia
  })

  it('lets non-food completed items save an optional overall review without requiring a named entry', async () => {
    const legacyEntries = [{ id: 'legacy', name: 'Old purchase', rating: 3 }]
    const item = makeItem(purchaseCategory, { __triedEntries: legacyEntries })
    const onUpdate = vi.fn<UpdateItem>(async () => true)
    renderDetail(item, purchaseCategory, onUpdate)

    expect(screen.getByText('Your review (optional)')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: 'What did you buy?' })).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Overall review' }), {
      target: { value: 'Useful and well made.' },
    })
    fireEvent.click(screen.getByRole('radio', { name: '4 stars' }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save review' }))
      await Promise.resolve()
    })

    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenCalledWith('item-1', {
      metadata: expect.objectContaining({
        __triedEntries: legacyEntries,
        __categoryReview: { rating: 4, note: 'Useful and well made.' },
      }),
    })
  })

  it('keeps the Food Spot tried-entry log and adds an optional overall experience review', () => {
    const item = makeItem(foodCategory)
    renderDetail(item, foodCategory, vi.fn<UpdateItem>(async () => true))

    expect(screen.getByRole('textbox', { name: 'What did you try?' })).toBeTruthy()
    expect(screen.getByText('Overall experience (optional)')).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Overall review' })).toBeTruthy()
  })
})
