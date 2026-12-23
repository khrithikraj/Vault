// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, VaultItem } from '../../src/types/app'
import { FoodSpotBranches } from '../../src/components/item-detail/FoodSpotBranches'

vi.mock('../../src/components/item-detail/ManualCoordinateEditor', () => ({
  ManualCoordinateEditor: () => null,
}))

vi.mock('../../src/components/item-detail/LocationResolutionControl', () => ({
  LocationResolutionControl: () => null,
}))

const category: Category = {
  id: 'category-1',
  user_id: 'user-1',
  name: 'Food Spots',
  color: '#ffffff',
  icon: 'food',
  is_default: true,
  field_schema: [],
  created_at: '2026-09-01T00:00:00.000Z',
}

function makeItem(metadata: Record<string, unknown> = {}): VaultItem {
  return {
    id: 'item-1',
    user_id: 'user-1',
    category_id: category.id,
    title: 'Coffee House',
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    status: 'saved',
    metadata,
    is_favorite: false,
    created_at: '2026-09-01T00:00:00.000Z',
    updated_at: '2026-09-01T00:00:00.000Z',
    deleted_at: null,
  }
}

describe('FoodSpotBranches persistence', () => {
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
    window.requestAnimationFrame = (callback) => {
      callback(0)
      return 0
    }
    window.cancelAnimationFrame = () => {}
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('retains the add draft after a failed write and updates only after confirmed persistence', async () => {
    const onUpdate = vi.fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    render(<FoodSpotBranches item={makeItem()} category={category} onUpdate={onUpdate} />)

    fireEvent.click(screen.getByRole('button', { name: 'Add branch' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Branch address' }), {
      target: { value: '12 Main Road' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save branch' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('No branches added.')).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Branch address' })).toHaveProperty('value', '12 Main Road')

    fireEvent.click(screen.getByRole('button', { name: 'Save branch' }))
    await waitFor(() => expect(screen.getByText('12 Main Road')).toBeTruthy())
    expect(onUpdate).toHaveBeenCalledTimes(2)
  })

  it('keeps the existing branch visible when its deletion is not persisted', async () => {
    const onUpdate = vi.fn().mockResolvedValue(false)
    render(
      <FoodSpotBranches
        item={makeItem({ __branches: [{ id: 'branch-1', name: 'Downtown', address: '8 Market Street', mapUrl: '' }] })}
        category={category}
        onUpdate={onUpdate}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'More actions for Downtown' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete branch' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('8 Market Street')).toBeTruthy()
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })
})
