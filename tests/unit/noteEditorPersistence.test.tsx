// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note } from '../../src/types/app'
import { NoteEditor } from '../../src/components/NoteEditor'

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async () => ({ remove: vi.fn(async () => {}) })),
  },
}))

const note: Note = {
  id: 'note-1',
  user_id: 'user-1',
  title: 'Initial title',
  body: 'Initial body',
  checklist: [],
  is_favorite: false,
  created_at: '2026-09-01T00:00:00.000Z',
  updated_at: '2026-09-01T00:00:00.000Z',
  deleted_at: null,
}

function renderEditor(onUpdate: (patch: Partial<Pick<Note, 'title' | 'body' | 'checklist' | 'is_favorite'>>) => Promise<boolean>) {
  let closeHandler: (() => Promise<boolean>) | null = null
  render(
    <NoteEditor
      note={note}
      onDelete={async () => true}
      onUpdate={onUpdate}
      onClose={() => {}}
      reminders={[]}
      dailyCompletions={[]}
      onUpsertReminder={() => {}}
      onRemoveReminder={() => {}}
      onToggleDailyCompletion={() => {}}
      onEnableNotifications={async () => ({})}
      onDisableNotifications={async () => ({})}
      registerCloseHandler={(handler) => {
        closeHandler = handler
      }}
    />,
  )
  return {
    close: () => {
      if (!closeHandler) throw new Error('Note close handler was not registered')
      return closeHandler()
    },
  }
}

function SavingParentHarness({ onSave }: {
  onSave: (patch: Partial<Pick<Note, 'title' | 'body' | 'checklist' | 'is_favorite'>>) => Promise<boolean>
}) {
  const [liveNote, setLiveNote] = useState(note)
  const onUpdate = async (patch: Partial<Pick<Note, 'title' | 'body' | 'checklist' | 'is_favorite'>>) => {
    const saved = await onSave(patch)
    if (saved) {
      setLiveNote((current) => ({ ...current, ...patch, updated_at: '2026-09-02T00:00:00.000Z' }))
    }
    return saved
  }
  return (
    <NoteEditor
      note={liveNote}
      onDelete={async () => true}
      onUpdate={onUpdate}
      onClose={() => {}}
      reminders={[]}
      dailyCompletions={[]}
      onUpsertReminder={() => {}}
      onRemoveReminder={() => {}}
      onToggleDailyCompletion={() => {}}
      onEnableNotifications={async () => ({})}
      onDisableNotifications={async () => ({})}
      registerCloseHandler={() => {}}
    />
  )
}

describe('NoteEditor persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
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
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('keeps focus and the draft through the 1/3/5/10/30-second autosave timeline', async () => {
    const onUpdate = vi.fn(async () => true)
    renderEditor(onUpdate)
    const titleInput = screen.getByRole('textbox', { name: 'Note title' }) as HTMLInputElement
    titleInput.focus()
    fireEvent.change(titleInput, {
      target: { value: 'Updated title' },
    })

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(onUpdate).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(onUpdate).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(1999)
    })
    expect(onUpdate).not.toHaveBeenCalled()

    titleInput.setSelectionRange(3, 3)
    await act(async () => {
      vi.advanceTimersByTime(1)
      await Promise.resolve()
    })
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ title: 'Updated title' }))
    expect(titleInput.value).toBe('Updated title')
    expect(document.activeElement).toBe(titleInput)
    expect(titleInput.selectionStart).toBe(3)

    await act(async () => {
      vi.advanceTimersByTime(25_000)
    })
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })

  it('keeps the same editor node focused through delayed saves and 1/3/5/10/30/60-second pauses', async () => {
    const onSave = vi.fn(async () => true)
    render(<SavingParentHarness onSave={onSave} />)
    const titleInput = screen.getByRole('textbox', { name: 'Note title' }) as HTMLInputElement
    titleInput.focus()
    const originalInput = titleInput

    let expectedSaveCount = 0
    for (const pauseMs of [1000, 3000, 5000, 10_000, 30_000, 60_000]) {
      fireEvent.change(titleInput, { target: { value: `Draft after ${pauseMs}` } })
      titleInput.setSelectionRange(titleInput.value.length, titleInput.value.length)

      await act(async () => {
        vi.advanceTimersByTime(Math.min(pauseMs, 5000))
        await Promise.resolve()
        await Promise.resolve()
      })
      if (pauseMs >= 5000) expectedSaveCount += 1
      if (pauseMs > 5000) {
        await act(async () => {
          vi.advanceTimersByTime(pauseMs - 5000)
        })
      }

      expect(onSave).toHaveBeenCalledTimes(expectedSaveCount)
      expect(screen.getByRole('textbox', { name: 'Note title' })).toBe(originalInput)
      expect(document.activeElement).toBe(originalInput)
      expect(originalInput.value).toBe(`Draft after ${pauseMs}`)
      expect(originalInput.selectionStart).toBe(originalInput.value.length)
    }
    expect(onSave).toHaveBeenCalledTimes(4)
  })

  it('keeps the body editor focused when a save response updates the parent note', async () => {
    const onSave = vi.fn(async () => true)
    render(<SavingParentHarness onSave={onSave} />)
    const bodyEditor = screen.getByPlaceholderText(
      'Write anything down (ideas, markdown, reminders, lists)...',
    ) as HTMLTextAreaElement
    bodyEditor.focus()
    fireEvent.change(bodyEditor, { target: { value: 'Body draft stays in the same editor.' } })
    bodyEditor.setSelectionRange(8, 8)

    await act(async () => {
      vi.advanceTimersByTime(5000)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(screen.getByPlaceholderText(
      'Write anything down (ideas, markdown, reminders, lists)...',
    )).toBe(bodyEditor)
    expect(document.activeElement).toBe(bodyEditor)
    expect(bodyEditor.selectionStart).toBe(8)
    expect(bodyEditor.value).toBe('Body draft stays in the same editor.')
  })

  it('keeps failed edits open and allows retry before closing', async () => {
    const onUpdate = vi.fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    const editor = renderEditor(onUpdate)
    const titleInput = screen.getByRole('textbox', { name: 'Note title' }) as HTMLInputElement
    titleInput.focus()
    fireEvent.change(titleInput, {
      target: { value: 'Retry me' },
    })

    await act(async () => {
      vi.advanceTimersByTime(5000)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(titleInput.value).toBe('Retry me')
    expect(document.activeElement).toBe(titleInput)
    await expect(editor.close()).resolves.toBe(false)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry save' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(onUpdate).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('alert')).toBeNull()
    await expect(editor.close()).resolves.toBe(true)
  })

  it('serializes overlapping flushes and then saves the latest draft', async () => {
    let finishFirst: ((persisted: boolean) => void) | undefined
    const onUpdate = vi.fn()
      .mockImplementationOnce(() => new Promise<boolean>((resolve) => {
        finishFirst = resolve
      }))
      .mockResolvedValueOnce(true)
    const editor = renderEditor(onUpdate)
    const titleInput = screen.getByRole('textbox', { name: 'Note title' })

    fireEvent.change(titleInput, { target: { value: 'First draft' } })
    let firstClose: Promise<boolean>
    await act(async () => {
      firstClose = editor.close()
      await Promise.resolve()
    })
    expect(onUpdate).toHaveBeenCalledTimes(1)

    fireEvent.change(titleInput, { target: { value: 'Latest draft' } })
    let secondClose: Promise<boolean>
    await act(async () => {
      secondClose = editor.close()
      await Promise.resolve()
    })
    expect(onUpdate).toHaveBeenCalledTimes(1)

    await act(async () => {
      finishFirst?.(true)
      await Promise.all([firstClose!, secondClose!])
    })
    expect(onUpdate).toHaveBeenCalledTimes(2)
    expect(onUpdate).toHaveBeenNthCalledWith(2, expect.objectContaining({ title: 'Latest draft' }))
    expect(titleInput).toHaveProperty('value', 'Latest draft')
    await expect(editor.close()).resolves.toBe(true)
  })

  it('does not show a previous account note draft after switching to another note', async () => {
    const otherNote: Note = {
      ...note,
      id: 'note-2',
      user_id: 'user-2',
      title: 'Other account title',
      body: 'Other account body',
    }
    const onUpdate = vi.fn(async () => true)
    const props = {
      onDelete: async () => true,
      onUpdate,
      onClose: () => {},
      reminders: [],
      dailyCompletions: [],
      onUpsertReminder: () => {},
      onRemoveReminder: () => {},
      onToggleDailyCompletion: () => {},
      onEnableNotifications: async () => ({}),
      onDisableNotifications: async () => ({}),
      registerCloseHandler: () => {},
    }
    const view = render(<NoteEditor note={note} {...props} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Note title' }), {
      target: { value: 'Private unsaved draft' },
    })

    view.rerender(<NoteEditor note={otherNote} {...props} />)

    expect((screen.getByRole('textbox', { name: 'Note title' }) as HTMLInputElement).value).toBe('Other account title')
    expect(
      (screen.getByPlaceholderText('Write anything down (ideas, markdown, reminders, lists)...') as HTMLTextAreaElement).value,
    ).toBe('Other account body')
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('flushes pending edits when the app becomes hidden', async () => {
    const onUpdate = vi.fn(async () => true)
    renderEditor(onUpdate)
    fireEvent.change(screen.getByRole('textbox', { name: 'Note title' }), {
      target: { value: 'Background draft' },
    })
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })

    await act(async () => {
      fireEvent(document, new Event('visibilitychange'))
      await Promise.resolve()
    })
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ title: 'Background draft' }))
  })
})
