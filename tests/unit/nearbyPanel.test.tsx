// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Category, VaultItem } from '../../src/types/app'
import { NearbyPanel } from '../../src/components/nearby/NearbyPanel'
import { BRANCHES_KEY } from '../../src/lib/branches'
import { COORDS_KEY } from '../../src/lib/geo'

const { resetLocation, refreshLocation, openSettings } = vi.hoisted(() => ({
  resetLocation: vi.fn(),
  refreshLocation: vi.fn(async () => ({ lat: 17.4, lng: 78.4 })),
  openSettings: vi.fn(async () => {}),
}))

vi.mock('../../src/hooks/useNearbyLocation', () => ({
  useNearbyLocation: () => ({
    status: 'acquired',
    coordinates: { lat: 17.4, lng: 78.4 },
    accuracy: 18,
    accuracyType: 'precise',
    isLoading: false,
    error: null,
    acquireLocation: vi.fn(),
    refreshLocation,
    openSettings,
    reset: resetLocation,
  }),
}))

vi.mock('../../src/components/nearby/NearbyBackfillDialog', () => ({
  NearbyBackfillDialog: () => null,
}))

afterEach(cleanup)

const category: Category = {
  id: 'food-category',
  user_id: 'user-1',
  name: 'Food Spots',
  color: '#ffd9c3',
  icon: '🍜',
  is_default: true,
  field_schema: [],
  created_at: '2026-01-01T00:00:00.000Z',
}

function makeItem(id: string, title: string, metadata: Record<string, unknown>): VaultItem {
  return {
    id,
    user_id: 'user-1',
    category_id: category.id,
    title,
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    status: 'saved',
    metadata,
    is_favorite: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  }
}

describe('NearbyPanel unresolved location discovery', () => {
  it('lists unresolved addresses and opens the exact item or branch', () => {
    const item = makeItem('item-1', 'Cafe', { address: '1 Main Street' })
    const branchItem = makeItem('item-2', 'Bakery', {
      [BRANCHES_KEY]: [
        { id: 'branch-1', name: 'North', address: '2 Main Street', mapUrl: '' },
      ],
    })
    const completedItem = makeItem('item-3', 'Visited Park', {
      location: 'Park Road',
      [COORDS_KEY]: {
        lat: 17.4,
        lng: 78.4,
        provenance: 'manual',
        addressSnapshot: 'Park Road',
        resolvedAt: '2026-01-01T00:00:00.000Z',
      },
    })
    completedItem.status = 'done'
    const onOpenItem = vi.fn()

    render(
      <NearbyPanel
        items={[item, branchItem, completedItem]}
        categories={[category]}
        onOpenItem={onOpenItem}
      />,
    )

    expect(screen.getByText('Completed place')).toBeTruthy()
    expect(screen.getByText('straight-line')).toBeTruthy()
    const directions = screen.getByRole('link', {
      name: 'Get directions to Visited Park at 17.4, 78.4',
    })
    expect(new URL(directions.getAttribute('href')!).searchParams.get('destination')).toBe('17.4,78.4')

    fireEvent.click(screen.getByTestId('nearby-status-visited'))
    expect(screen.getByTestId('nearby-status-visited').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('1 place')).toBeTruthy()
    fireEvent.click(screen.getByTestId('nearby-status-to_explore'))
    expect(screen.getByText('0 places')).toBeTruthy()

    fireEvent.click(screen.getByText('Show unresolved places and branches'))
    expect(screen.getByText('Cafe')).toBeTruthy()
    expect(screen.getByText('1 Main Street')).toBeTruthy()
    expect(screen.getByText('Bakery · North')).toBeTruthy()
    expect(screen.getByText('2 Main Street')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit address' })[1])
    expect(onOpenItem).toHaveBeenCalledWith('item-2', 'branch-1')
  })
})
