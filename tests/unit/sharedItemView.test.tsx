// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SharedNote } from '../../src/lib/share'
import { fetchSharedItem } from '../../src/lib/share'
import { SharedItemView } from '../../src/components/SharedItemView'

vi.mock('../../src/lib/share', () => ({
  buildShareUrl: vi.fn((token: string) => `https://vault-nu-tan.vercel.app/s/${token}`),
  fetchSharedItem: vi.fn(),
}))

const snapshot: SharedNote = {
  id: 'snapshot-id',
  token: 'exact-share-token',
  kind: 'note',
  title: 'The exact shared note',
  notes: 'Snapshot body from the shared URL.',
  checklist: [{ id: 'check-1', text: 'Snapshot checklist entry', done: false }],
  created_at: '2026-12-01T00:00:00.000Z',
}

describe('SharedItemView route content', () => {
  beforeEach(() => {
    vi.mocked(fetchSharedItem).mockResolvedValue(snapshot)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('loads and displays the exact shared snapshot identified by the route token', async () => {
    render(
      <SharedItemView
        token="exact-share-token"
        signedIn={false}
        onAddToVault={vi.fn(async () => true)}
        onBack={vi.fn()}
      />,
    )

    expect(await screen.findByRole('heading', { name: 'The exact shared note' })).toBeTruthy()
    expect(screen.getByText('Snapshot body from the shared URL.')).toBeTruthy()
    expect(screen.getByText('Snapshot checklist entry')).toBeTruthy()
    expect(fetchSharedItem).toHaveBeenCalledOnce()
    expect(fetchSharedItem).toHaveBeenCalledWith('exact-share-token')
  })
})
