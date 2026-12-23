// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, VaultItem } from '../../src/types/app'
import { createVaultCoords } from '../../src/lib/geo'
import { LocationResolutionControl } from '../../src/components/item-detail/LocationResolutionControl'

const { providerSearch, resolveLocationUnit } = vi.hoisted(() => ({
  providerSearch: vi.fn(),
  resolveLocationUnit: vi.fn(),
}))

vi.mock('../../src/lib/geocoding/locationResolver', async () => {
  const actual = await vi.importActual<typeof import('../../src/lib/geocoding/locationResolver')>(
    '../../src/lib/geocoding/locationResolver',
  )
  return {
    ...actual,
    resolveLocationUnit,
  }
})

vi.mock('../../src/lib/geocoding/nominatimProvider', () => ({
  NominatimProvider: class {
    search = providerSearch
  },
}))

const category: Category = {
  id: 'cat-food',
  user_id: 'user-1',
  name: 'Food Spots',
  color: '#fff',
  icon: 'food',
  is_default: true,
  field_schema: [],
  created_at: '2026-09-01T00:00:00Z',
}

const item: VaultItem = {
  id: 'item-1',
  user_id: 'user-1',
  category_id: category.id,
  title: 'Cafe',
  notes: null,
  image_url: null,
  source_url: null,
  tags: [],
  status: 'saved',
  is_favorite: false,
  metadata: { address: 'Exact address, Anantapur' },
  created_at: '2026-09-01T00:00:00Z',
  updated_at: '2026-09-01T00:00:00Z',
  deleted_at: null,
}

function persistedItem(): VaultItem {
  return {
    ...item,
    updated_at: '2026-09-01T00:00:01Z',
    metadata: {
      ...item.metadata,
      __coords: createVaultCoords({
        lat: 14.68,
        lng: 77.6,
        address: 'Exact address, Anantapur',
        provenance: 'geocoding',
        accuracy: 'street',
        resolvedAt: '2026-09-01T00:00:01Z',
      }),
    },
  }
}

function openConsent() {
  render(
    <LocationResolutionControl
      item={item}
      category={category}
      onResolved={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Resolve this address' }))
}

describe('LocationResolutionControl consent boundary', () => {
  afterEach(() => {
    cleanup()
  })

  beforeAll(() => {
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

  beforeEach(() => {
    vi.clearAllMocks()
    providerSearch.mockResolvedValue([])
    resolveLocationUnit.mockImplementation(async (target, provider) => {
      await provider.search(target.address)
      return {
        success: true,
        coords: persistedItem().metadata.__coords,
        resolution: {
          status: 'resolved',
          attemptedAt: '2026-09-01T00:00:00Z',
          providerId: 'nominatim',
          addressSnapshot: target.address,
        },
        source: 'geocoder',
        item: persistedItem(),
      }
    })
  })

  it('displays the exact selected address and Nominatim provider after opening', () => {
    openConsent()

    expect(screen.getByText('Exact address, Anantapur')).toBeTruthy()
    expect(screen.getByText(/OpenStreetMap Nominatim/)).toBeTruthy()
    expect(providerSearch).not.toHaveBeenCalled()
  })

  it('does not request before approval and cancel produces zero requests', () => {
    openConsent()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(providerSearch).not.toHaveBeenCalled()
    expect(resolveLocationUnit).not.toHaveBeenCalled()
  })

  it('closing the consent dialog produces zero requests', () => {
    openConsent()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel location resolution' }))
    expect(providerSearch).not.toHaveBeenCalled()
    expect(resolveLocationUnit).not.toHaveBeenCalled()
  })

  it('approval triggers exactly one provider search and reports the persisted item', async () => {
    const onResolved = vi.fn()
    render(<LocationResolutionControl item={item} category={category} onResolved={onResolved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Resolve this address' }))
    fireEvent.click(screen.getByRole('button', { name: 'Approve and resolve' }))

    await waitFor(() => expect(onResolved).toHaveBeenCalledWith(persistedItem()))
    expect(resolveLocationUnit).toHaveBeenCalledTimes(1)
    expect(providerSearch).toHaveBeenCalledTimes(1)
    expect(providerSearch).toHaveBeenCalledWith('Exact address, Anantapur')
  })

  it.each([
    ['failed persistence', { success: false, conflict: false, item: undefined }],
    ['OCC conflict', { success: false, conflict: true, item: undefined }],
  ])('%s does not report a resolved item', async (_label, result) => {
    const onResolved = vi.fn()
    resolveLocationUnit.mockResolvedValueOnce({
      ...result,
      coords: null,
      resolution: {
        status: 'temporarily_failed',
        attemptedAt: '2026-09-01T00:00:00Z',
        providerId: 'nominatim',
        addressSnapshot: 'Exact address, Anantapur',
      },
      source: 'geocoder',
    })

    render(<LocationResolutionControl item={item} category={category} onResolved={onResolved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Resolve this address' }))
    fireEvent.click(screen.getByRole('button', { name: 'Approve and resolve' }))

    await waitFor(() => expect(resolveLocationUnit).toHaveBeenCalledTimes(1))
    expect(onResolved).not.toHaveBeenCalled()
  })
})
