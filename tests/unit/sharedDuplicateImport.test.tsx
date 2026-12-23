// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { SharedItem } from '../../src/lib/share'

vi.mock('../../src/lib/share', () => ({
  fetchSharedItem: vi.fn(),
  buildShareUrl: (token: string) => `https://vault-nu-tan.vercel.app/s/${token}`,
}))

import { fetchSharedItem } from '../../src/lib/share'
import { SharedItemView } from '../../src/components/SharedItemView'

const sampleShared: SharedItem = {
  kind: 'item',
  id: 'shared-1',
  token: 'tok-smash-1',
  title: 'Smash Guys - Burger Kitchen',
  category_name: 'Food Spots',
  category_icon: 'utensils',
  category_color: '#dc5000',
  fields: [{ label: 'Dish to try', value: { kind: 'text', value: 'Burger' } }],
  notes: null,
  image_url: null,
  source_url: null,
  created_at: '2026-12-20T10:00:00Z',
}

describe('SharedItemView duplicate warning flow', () => {
  it('shows Already in your Vault with metadata and routes View existing item without re-adding', async () => {
    vi.mocked(fetchSharedItem).mockResolvedValueOnce(sampleShared)

    const onAddToVault = vi.fn().mockResolvedValueOnce({
      status: 'duplicate',
      match: {
        item: {
          id: 'existing-1',
          user_id: 'u1',
          category_id: 'cat-food',
          title: 'Smash Guys - Burger Kitchen',
          status: 'saved',
          notes: null,
          source_url: null,
          image_url: null,
          metadata: { dish: 'Burger' },
          is_favorite: false,
          created_at: '2026-12-10T08:00:00Z',
          updated_at: '2026-12-10T08:00:00Z',
          deleted_at: null,
        },
        category: {
          id: 'cat-food',
          user_id: 'u1',
          name: 'Food Spots',
          icon: 'utensils',
          color: '#dc5000',
          is_default: false,
          field_schema: [],
          sort_order: 0,
          created_at: '2026-01-01T00:00:00Z',
        },
        matchedFields: ['Address'],
      },
    })
    const onViewExisting = vi.fn()
    const onBack = vi.fn()

    render(
      <SharedItemView
        token="tok-smash-1"
        signedIn
        onAddToVault={onAddToVault}
        onViewExisting={onViewExisting}
        onBack={onBack}
      />,
    )

    const addBtn = await screen.findByRole('button', { name: /Add to My Vault/i })
    fireEvent.click(addBtn)

    await waitFor(() => {
      expect(screen.getByTestId('shared-duplicate-warning')).toBeTruthy()
    })
    expect(screen.getByText('Already in your Vault')).toBeTruthy()
    expect(screen.getByText(/Matched: Address/)).toBeTruthy()
    expect(onAddToVault).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View existing item' }))
    expect(onViewExisting).toHaveBeenCalledWith('existing-1', 'cat-food')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })
})
