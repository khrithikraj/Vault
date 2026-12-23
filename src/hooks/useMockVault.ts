import { useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { defaultCategorySeeds } from '../lib/defaults'
import { normalizeCategory } from '../lib/fields'
import { browserTimezone, isValidFireOnDate, localDateInTimezone, resolveNextFireAt, type ReminderRecurrence } from '../lib/reminders'
import { sortTrashedByDeletedAt } from '../lib/trash'
import { COORDS_KEY } from '../lib/geo'
import type { Category, ChecklistItem, ChecklistReminder, DailyChecklistCompletion, FieldDefinition, Note, VaultItem, Weekday } from '../types/app'
import type { AuthPresentationState } from '../types/auth'

const DEV_USER_ID = 'dev-preview-user'
const E2E_NEARBY_ITEMS_KEY = 'vault:e2e:nearby-items'

type E2ENearbyItem = Omit<VaultItem, 'category_id'> & { categoryName: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

function isE2ENearbyItem(value: unknown): value is E2ENearbyItem {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.user_id === 'string' &&
    typeof value.categoryName === 'string' &&
    typeof value.title === 'string' &&
    (typeof value.notes === 'string' || value.notes === null) &&
    (typeof value.image_url === 'string' || value.image_url === null) &&
    (typeof value.source_url === 'string' || value.source_url === null) &&
    isStringArray(value.tags) &&
    (value.status === 'saved' || value.status === 'done') &&
    isRecord(value.metadata) &&
    typeof value.is_favorite === 'boolean' &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    (typeof value.deleted_at === 'string' || value.deleted_at === null)
  )
}

function loadE2ENearbyItems(categories: Category[]): VaultItem[] {
  if (import.meta.env.MODE !== 'test-unconfigured' || typeof window === 'undefined') return []
  const serialized = window.localStorage.getItem(E2E_NEARBY_ITEMS_KEY)
  if (serialized === null) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(serialized)
  } catch {
    throw new Error('Invalid Nearby E2E fixture JSON in local storage.')
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Nearby E2E fixture data does not match the expected item shape.')
  }
  const fixtures = parsed.map((entry) => {
    if (!isE2ENearbyItem(entry)) {
      throw new Error('Nearby E2E fixture data does not match the expected item shape.')
    }
    return entry
  })

  return fixtures.map((fixture) => {
    const category = categories.find((candidate) => candidate.name === fixture.categoryName)
    if (!category) throw new Error(`Unknown Nearby E2E fixture category: ${fixture.categoryName}`)
    return { ...fixture, category_id: category.id }
  })
}

function makeId() {
  return crypto.randomUUID()
}

function seedCategories(): Category[] {
  return defaultCategorySeeds.map((seed) =>
    normalizeCategory({
      id: makeId(),
      user_id: DEV_USER_ID,
      name: seed.name,
      color: seed.color,
      icon: seed.icon,
      is_default: seed.is_default,
      field_schema: seed.field_schema,
      created_at: new Date().toISOString(),
    }),
  )
}

/**
 * A local, in-memory stand-in for `useVault` with the exact same interface — used only for
 * the dev-only "preview without signing in" path so the authenticated screens can be built
 * and QAed without depending on a live, confirmed Supabase session. Never touches the network.
 */
export function useMockVault() {
  const [session, setSession] = useState<Session>(
    { user: { id: DEV_USER_ID, email: 'preview@raj.local', user_metadata: {} } } as unknown as Session,
  )
  const [categories, setCategories] = useState<Category[]>(seedCategories)
  const [items, setItems] = useState<VaultItem[]>(() => loadE2ENearbyItems(categories))
  const [notes, setNotes] = useState<Note[]>([])
  const [trashedItems, setTrashedItems] = useState<VaultItem[]>([])
  const [trashedNotes, setTrashedNotes] = useState<Note[]>([])
  const [reminders, setReminders] = useState<ChecklistReminder[]>([])
  const [dailyCompletions, setDailyCompletions] = useState<DailyChecklistCompletion[]>([])
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [authState, setAuthState] = useState<AuthPresentationState>({ kind: 'idle' })

  const itemCountByCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of items) {
      map.set(item.category_id, (map.get(item.category_id) ?? 0) + 1)
    }
    return map
  }, [items])

  const selectedItems = useMemo(
    () =>
      selectedCategoryId
        ? items.filter((item) => item.category_id === selectedCategoryId)
        : items,
    [items, selectedCategoryId],
  )

  const doneCount = useMemo(() => items.filter((item) => item.status === 'done').length, [items])

  const addCategory = async (input: {
    name: string
    icon: string
    color: string
    fieldSchema?: FieldDefinition[]
  }) => {
    if (!input.name.trim()) {
      return
    }
    const next = normalizeCategory({
      id: makeId(),
      user_id: DEV_USER_ID,
      name: input.name.trim(),
      icon: input.icon.trim() || '✨',
      color: input.color,
      is_default: false,
      field_schema: input.fieldSchema ?? [],
      created_at: new Date().toISOString(),
    })
    setCategories((current) => [...current, next])
    setSelectedCategoryId(next.id)
  }

  const deleteCategory = async (categoryId: string) => {
    setCategories((current) => current.filter((category) => category.id !== categoryId))
    setItems((current) => current.filter((item) => item.category_id !== categoryId))
    setTrashedItems((current) => current.filter((item) => item.category_id !== categoryId))
    setSelectedCategoryId((current) => (current === categoryId ? null : current))
  }

  const updateCategoryFields = async (categoryId: string, fieldSchema: FieldDefinition[]) => {
    setCategories((current) =>
      current.map((category) =>
        category.id === categoryId ? { ...category, field_schema: fieldSchema } : category,
      ),
    )
  }

  const updateCategory = async (
    categoryId: string,
    name: string,
    icon: string,
    color: string,
    fieldSchema?: FieldDefinition[],
  ) => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      return
    }
    setCategories((current) =>
      current.map((category) =>
        category.id === categoryId
          ? {
              ...category,
              name: trimmedName,
              icon: icon.trim() || '✨',
              color,
              ...(fieldSchema !== undefined ? { field_schema: fieldSchema } : {}),
            }
          : category,
      ),
    )
  }

  const addItem = async (input: {
    categoryId: string
    values: Record<string, string>
    imageFile?: File | null
  }) => {
    if (!input.categoryId) {
      return
    }
    const { title, notes, ...rest } = input.values
    if (!title?.trim()) {
      return
    }
    const metadata: Record<string, unknown> = {}
    for (const [key, val] of Object.entries(rest)) {
      if (!val?.trim()) continue
      if (key === COORDS_KEY) {
        try {
          metadata[key] = typeof val === 'string' ? JSON.parse(val) : val
        } catch {
          metadata[key] = val
        }
      } else {
        metadata[key] = val
      }
    }
    // No real backend in dev-preview — an object URL stands in for a hosted image.
    const imageUrl = input.imageFile ? URL.createObjectURL(input.imageFile) : null
    const item: VaultItem = {
      id: makeId(),
      user_id: DEV_USER_ID,
      category_id: input.categoryId,
      title: title.trim(),
      notes: notes?.trim() || null,
      image_url: imageUrl,
      source_url: null,
      tags: [],
      status: 'saved',
      metadata,
      is_favorite: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    }
    setItems((current) => [item, ...current])
  }

  const updateItem = async (
    itemId: string,
    input: {
      title?: string
      notes?: string | null
      categoryId?: string
      metadata?: Record<string, unknown>
      status?: 'saved' | 'done'
      is_favorite?: boolean
      imageFile?: File | null
      removeImage?: boolean
    },
  ): Promise<boolean> => {
    if (!items.some((item) => item.id === itemId)) return false
    setItems((current) =>
      current.map((item) => {
        if (item.id !== itemId) return item
        let imageUrl = item.image_url
        if (input.removeImage) {
          if (imageUrl?.startsWith('blob:')) URL.revokeObjectURL(imageUrl)
          imageUrl = null
        } else if (input.imageFile) {
          if (imageUrl?.startsWith('blob:')) URL.revokeObjectURL(imageUrl)
          imageUrl = URL.createObjectURL(input.imageFile)
        }
        return {
          ...item,
          ...(input.title !== undefined ? { title: input.title.trim() || item.title } : {}),
          ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
          ...(input.categoryId !== undefined ? { category_id: input.categoryId } : {}),
          ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.is_favorite !== undefined ? { is_favorite: input.is_favorite } : {}),
          image_url: imageUrl,
          updated_at: new Date().toISOString(),
        }
      }),
    )
    return true
  }

  const toggleItem = async (item: VaultItem) => {
    setItems((current) =>
      current.map((entry) =>
        entry.id === item.id
          ? { ...entry, status: entry.status === 'done' ? 'saved' : 'done' }
          : entry,
      ),
    )
  }

  const deleteItem = async (itemId: string): Promise<boolean> => {
    const target = items.find((item) => item.id === itemId)
    if (target) {
      const trashed = { ...target, deleted_at: new Date().toISOString() }
      setTrashedItems((trash) => sortTrashedByDeletedAt([trashed, ...trash]))
    }
    setItems((current) => current.filter((item) => item.id !== itemId))
    return true
  }

  const restoreItem = async (item: VaultItem): Promise<boolean> => {
    setTrashedItems((current) => current.filter((entry) => entry.id !== item.id))
    setItems((current) => [{ ...item, deleted_at: null }, ...current])
    return true
  }

  const purgeItem = async (item: VaultItem): Promise<boolean> => {
    setTrashedItems((current) => {
      const target = current.find((entry) => entry.id === item.id)
      if (target?.image_url?.startsWith('blob:')) {
        URL.revokeObjectURL(target.image_url)
      }
      return current.filter((entry) => entry.id !== item.id)
    })
    return true
  }

  const addNote = async () => {
    const note: Note = {
      id: makeId(),
      user_id: DEV_USER_ID,
      title: '',
      body: '',
      checklist: [],
      is_favorite: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    }
    setNotes((current) => [note, ...current])
    return note
  }

  const updateNote = async (
    noteId: string,
    patch: Partial<Pick<Note, 'title' | 'body' | 'checklist' | 'is_favorite'>>,
  ): Promise<boolean> => {
    if (!notes.some((note) => note.id === noteId)) return false
    setNotes((current) =>
      current.map((note) =>
        note.id === noteId
          ? { ...note, ...patch, updated_at: new Date().toISOString() }
          : note,
      ),
    )
    return true
  }

  const upsertReminder = async (input: {
    id?: string
    title?: string | null
    noteId?: string | null
    checklistItemId?: string | null
    localTime: string
    enabled: boolean
    recurrence?: ReminderRecurrence
    dayOfWeek?: Weekday | null
    /** Exact calendar date ("YYYY-MM-DD") for a 'once' reminder. */
    fireOnDate?: string | null
    timezone?: string
  }) => {
    const targetItemId = input.checklistItemId ?? null
    const timezone = input.timezone ?? browserTimezone()
    const recurrence = input.recurrence ?? 'daily'
    const dayOfWeek = recurrence === 'weekly' ? (input.dayOfWeek ?? null) : null
    const fireOnDate = recurrence === 'once' && isValidFireOnDate(input.fireOnDate)
      ? (input.fireOnDate as string)
      : null
    const nextFireAt = input.enabled
      ? resolveNextFireAt({
          localTime: input.localTime,
          recurrence,
          timezone,
          dayOfWeek,
          fireOnDate,
        })
      : null
    const existing = input.id
      ? reminders.find((entry) => entry.id === input.id)
      : input.noteId
        ? reminders.find(
            (entry) =>
              entry.note_id === input.noteId &&
              (targetItemId === null ? entry.checklist_item_id === null : entry.checklist_item_id === targetItemId),
          )
        : undefined
    const reminder: ChecklistReminder = {
      id: existing?.id ?? makeId(),
      user_id: DEV_USER_ID,
      title: input.title ? input.title.trim() : null,
      note_id: input.noteId || null,
      checklist_item_id: targetItemId,
      enabled: input.enabled,
      is_favorite: existing?.is_favorite ?? false,
      recurrence,
      day_of_week: dayOfWeek,
      fire_on_date: fireOnDate,
      local_time: input.localTime,
      timezone,
      next_fire_at: nextFireAt,
      last_fired_at: existing?.last_fired_at ?? null,
      created_at: existing?.created_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    setReminders((current) => [...current.filter((entry) => entry.id !== reminder.id), reminder])
  }

  const removeReminder = async (reminderId: string) => {
    setReminders((current) => current.filter((entry) => entry.id !== reminderId))
    setDailyCompletions((current) => current.filter((entry) => entry.reminder_id !== reminderId))
  }

  const toggleDailyCompletion = async (reminder: ChecklistReminder) => {
    const localDate = localDateInTimezone(new Date(), reminder.timezone)
    const exists = dailyCompletions.some((entry) => entry.reminder_id === reminder.id && entry.local_date === localDate)
    setDailyCompletions((current) => exists
      ? current.filter((entry) => !(entry.reminder_id === reminder.id && entry.local_date === localDate))
      : [...current, { reminder_id: reminder.id, local_date: localDate, completed_at: new Date().toISOString() }])
  }

  const toggleReminderFavorite = async (reminder: ChecklistReminder) => {
    setReminders((current) =>
      current.map((r) =>
        r.id === reminder.id ? { ...r, is_favorite: !r.is_favorite } : r,
      ),
    )
  }

  const deleteNote = async (noteId: string): Promise<boolean> => {
    const removedIds = reminders.filter((entry) => entry.note_id === noteId).map((entry) => entry.id)
    setReminders((current) => current.filter((entry) => entry.note_id !== noteId))
    setDailyCompletions((current) => current.filter((entry) => !removedIds.includes(entry.reminder_id)))
    const target = notes.find((note) => note.id === noteId)
    if (target) {
      const trashed = { ...target, deleted_at: new Date().toISOString() }
      setTrashedNotes((trash) => sortTrashedByDeletedAt([trashed, ...trash]))
    }
    setNotes((current) => current.filter((note) => note.id !== noteId))
    return true
  }

  const restoreNote = async (note: Note): Promise<boolean> => {
    setTrashedNotes((current) => current.filter((entry) => entry.id !== note.id))
    setNotes((current) => [{ ...note, deleted_at: null }, ...current])
    return true
  }

  const purgeNote = async (note: Note): Promise<boolean> => {
    const removedIds = reminders.filter((entry) => entry.note_id === note.id).map((entry) => entry.id)
    setReminders((current) => current.filter((entry) => entry.note_id !== note.id))
    setDailyCompletions((current) => current.filter((entry) => !removedIds.includes(entry.reminder_id)))
    setTrashedNotes((current) => current.filter((entry) => entry.id !== note.id))
    return true
  }

  const importNote = async (input: {
    title: string
    body: string
    checklist: ChecklistItem[]
  }) => {
    const note: Note = {
      id: makeId(),
      user_id: DEV_USER_ID,
      title: input.title,
      body: input.body,
      checklist: input.checklist,
      is_favorite: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    }
    setNotes((current) => [note, ...current])
    return true
  }

  const refreshVault = async () => {}

  const updateItemInState = (updatedItem: VaultItem) => {
    setItems((current) =>
      current.map((item) => (item.id === updatedItem.id ? updatedItem : item)),
    )
  }

  return {
    session,
    checkingSession: false,
    loadingData: false,
    message,
    setMessage,
    authState,
    setAuthState,
    categories,
    items,
    notes,
    trashedItems,
    trashedNotes,
    selectedCategoryId,
    setSelectedCategoryId,
    itemCountByCategory,
    selectedItems,
    doneCount,
    signIn: async () => {},
    signUp: async () => {},
    resendVerificationEmail: async () => {},
    resetPassword: async () => {
      setMessage('Preview mode has no real account — nothing to reset.')
    },
    updatePassword: async () => {},
    updateDisplayName: async (name: string) => {
      setSession((current) => ({
        ...current,
        user: { ...current.user, user_metadata: { ...current.user.user_metadata, full_name: name.trim() } },
      }) as unknown as Session)
      setMessage('Profile updated (preview only — not saved to a real account).')
    },
    passwordRecovery: false,
    signOut: async () => {
      setCategories(seedCategories())
      setItems([])
      setNotes([])
      setTrashedItems([])
      setTrashedNotes([])
      setReminders([])
      setDailyCompletions([])
      setSelectedCategoryId(null)
      setMessage('')
    },
    addCategory,
    deleteCategory,
    updateCategory,
    updateCategoryFields,
    addItem,
    updateItem,
    toggleItem,
    deleteItem,
    restoreItem,
    purgeItem,
    addNote,
    updateNote,
    deleteNote,
    restoreNote,
    purgeNote,
    importNote,
    reminders,
    dailyCompletions,
    upsertReminder,
    removeReminder,
    toggleDailyCompletion,
    toggleReminderFavorite,
    refreshVault,
    updateItemInState,
  }
}
