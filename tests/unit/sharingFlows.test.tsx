// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, Note, VaultItem } from '../../src/types/app'
import { ItemDetailOverlay } from '../../src/components/ItemDetailOverlay'
import { NoteEditor } from '../../src/components/NoteEditor'

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => false),
  nativeShare: vi.fn(async () => ({})),
  createSharedItem: vi.fn(async () => ({ token: 'item-token', url: 'https://vault.example/s/item-token' })),
  createSharedNote: vi.fn(async () => ({ token: 'note-token', url: 'https://vault.example/s/note-token' })),
}))

vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core')
  return {
    ...actual,
    Capacitor: {
      ...actual.Capacitor,
      isNativePlatform: mocks.isNativePlatform,
    },
  }
})

vi.mock('@capacitor/share', () => ({
  Share: { share: mocks.nativeShare },
}))

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async () => ({ remove: vi.fn(async () => {}) })),
  },
}))

vi.mock('../../src/lib/share', () => ({
  createSharedItem: mocks.createSharedItem,
  createSharedNote: mocks.createSharedNote,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

beforeEach(() => {
  mocks.isNativePlatform.mockReturnValue(false)
  mocks.nativeShare.mockResolvedValue({})
  mocks.createSharedItem.mockResolvedValue({
    token: 'item-token',
    url: 'https://vault.example/s/item-token',
  })
  mocks.createSharedNote.mockResolvedValue({
    token: 'note-token',
    url: 'https://vault.example/s/note-token',
  })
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

const category: Category = {
  id: 'category-1',
  user_id: 'user-1',
  name: 'Movies & Series',
  color: '#c44800',
  icon: '🎬',
  is_default: true,
  field_schema: [],
  created_at: '2026-01-01T00:00:00.000Z',
}

const item: VaultItem = {
  id: 'item-1',
  user_id: 'user-1',
  category_id: category.id,
  title: 'Shareable movie',
  notes: null,
  image_url: null,
  source_url: null,
  tags: [],
  status: 'saved',
  metadata: {},
  is_favorite: false,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
}

const note: Note = {
  id: 'note-1',
  user_id: 'user-1',
  title: 'Original title',
  body: 'Original body',
  checklist: [],
  is_favorite: false,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
}

describe('sharing flows', () => {
  it('keeps a browser share cancellation available for manual copy without claiming success', async () => {
    const clipboardWrite = vi.fn(async () => {})
    const browserShare = vi.fn(async () => {
      throw Object.assign(new Error('Share cancelled'), { name: 'AbortError' })
    })
    Object.defineProperty(navigator, 'share', { configurable: true, value: browserShare })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboardWrite },
    })
    render(
      <ItemDetailOverlay
        item={item}
        categories={[category]}
        category={category}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        onDelete={async () => true}
        onToggleFavorite={vi.fn()}
        onUpdate={async () => true}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share' }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Share link' })).toBeTruthy())

    expect(mocks.createSharedItem).toHaveBeenCalledTimes(1)
    expect(browserShare).toHaveBeenCalledTimes(1)
    expect(clipboardWrite).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('cancelled')
    expect(screen.queryByText('Share link copied to clipboard')).toBeNull()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
      await Promise.resolve()
    })
    expect(clipboardWrite).toHaveBeenCalledWith('https://vault.example/s/item-token')
    expect(screen.getByText('Share link copied to clipboard')).toBeTruthy()
  })

  it('uses the Capacitor share plugin for native note sharing and snapshots the current draft', async () => {
    mocks.isNativePlatform.mockReturnValue(true)
    const props = {
      onDelete: async () => true,
      onUpdate: async () => true,
      onClose: vi.fn(),
      reminders: [],
      dailyCompletions: [],
      onUpsertReminder: vi.fn(),
      onRemoveReminder: vi.fn(),
      onToggleDailyCompletion: vi.fn(),
      onEnableNotifications: async () => ({}),
      onDisableNotifications: async () => ({}),
    }
    render(<NoteEditor note={note} {...props} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Note title' }), {
      target: { value: 'Current draft title' },
    })
    fireEvent.change(screen.getByPlaceholderText('Write anything down (ideas, markdown, reminders, lists)...'), {
      target: { value: 'Current draft body' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share' }))

    await waitFor(() => expect(mocks.nativeShare).toHaveBeenCalledTimes(1))
    expect(mocks.createSharedNote).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Current draft title',
      body: 'Current draft body',
    }))
    expect(mocks.nativeShare).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Current draft title',
      url: 'https://vault.example/s/note-token',
    }))
    expect(screen.getByRole('textbox', { name: 'Share link' })).toBeTruthy()
    expect(screen.queryByText('Share link copied to clipboard')).toBeNull()
  })
})
