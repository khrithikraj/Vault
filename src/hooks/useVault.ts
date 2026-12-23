import { useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { defaultCategorySeeds } from '../lib/defaults'
import { describeSupabaseError, fallbackFieldSchema, getErrorMessage, normalizeCategory } from '../lib/fields'
import {
  advanceSessionGeneration,
  createSessionGeneration,
  emptyVaultState,
  isCurrentSessionGeneration,
} from '../lib/sessionGeneration'
import { supabase, supabaseConfigured, vaultBucket } from '../lib/supabase'
import { sortTrashedByDeletedAt } from '../lib/trash'
import type { AuthPresentationState } from '../types/auth'
import type { Category, ChecklistItem, ChecklistReminder, DailyChecklistCompletion, FieldDefinition, Note, VaultItem, Weekday } from '../types/app'
import { browserTimezone, isValidFireOnDate, localDateInTimezone, resolveNextFireAt, validateReminderTime, type ReminderRecurrence } from '../lib/reminders'
import {
  scheduleNativeAlarm,
  cancelNativeAlarmById,
  reconcileNativeAlarms,
} from '../native/alarmBridge'
import { COORDS_KEY } from '../lib/geo'

// The remote `reminders` table may predate migration 20260916000008 (adds the
// day_of_week column). Writing `day_of_week` to a schema that lacks it fails every
// reminder save with `column reminders.day_of_week does not exist` (code 42703), so
// probe once (and cache) and only send the field when the column actually exists.
let dayOfWeekColumnProbe: Promise<boolean> | null = null
function remindersSupportDayOfWeek(): Promise<boolean> {
  if (!dayOfWeekColumnProbe) {
    dayOfWeekColumnProbe = (async () => {
      const { error } = await supabase.from('reminders').select('day_of_week').limit(0)
      return !error
    })().catch(() => false)
  }
  return dayOfWeekColumnProbe
}

// Same story for `fire_on_date` (migration 20260928000009): a schema that predates
// it must not start failing every reminder save, so probe before writing it. When
// the column is absent an exact-date 'once' reminder still saves and still carries
// the correct next_fire_at, it just cannot be reopened with its date restored.
let fireOnDateColumnProbe: Promise<boolean> | null = null
function remindersSupportFireOnDate(): Promise<boolean> {
  if (!fireOnDateColumnProbe) {
    fireOnDateColumnProbe = (async () => {
      const { error } = await supabase.from('reminders').select('fire_on_date').limit(0)
      return !error
    })().catch(() => false)
  }

  return fireOnDateColumnProbe
}

let weekdaysColumnProbe: Promise<boolean> | null = null
function remindersSupportWeekdays(): Promise<boolean> {
  if (!weekdaysColumnProbe) {
    weekdaysColumnProbe = (async () => {
      const { error } = await supabase.from('reminders').select('weekdays').limit(0)
      return !error
    })().catch(() => false)
  }
  return weekdaysColumnProbe
}

function getAuthErrorMessage(message: string) {
  const normalized = message.toLowerCase()
  if (normalized.includes('invalid login credentials')) return 'Incorrect email or password.'
  if (normalized.includes('email not confirmed')) return 'Verify your email before signing in.'
  if (normalized.includes('user already registered')) return 'An account already exists for this email.'
  if (normalized.includes('password should be at least')) return 'Use a password with at least 6 characters.'
  if (normalized.includes('rate limit') || normalized.includes('security purposes')) {
    return 'Too many attempts. Wait a moment and try again.'
  }
  if (normalized.includes('expired') || normalized.includes('invalid token')) {
    return 'This link has expired or is invalid.'
  }
  return 'Something went wrong. Please try again.'
}

export function useVault() {
  const [session, setSession] = useState<Session | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [loadingData, setLoadingData] = useState(false)
  const [message, setMessage] = useState('')
  const [authState, setAuthState] = useState<AuthPresentationState>({ kind: 'idle' })
  const [passwordRecovery, setPasswordRecovery] = useState(false)

  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<VaultItem[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [trashedItems, setTrashedItems] = useState<VaultItem[]>([])
  const [trashedNotes, setTrashedNotes] = useState<Note[]>([])
  const [reminders, setReminders] = useState<ChecklistReminder[]>([])
  const [dailyCompletions, setDailyCompletions] = useState<DailyChecklistCompletion[]>([])
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)

  // Tracks which session the in-memory state belongs to. Every session boundary
  // bumps the generation, invalidating any in-flight loadVault() from an earlier
  // session so it can never write into the current user's state.
  const sessionGenerationRef = useRef(createSessionGeneration())

  useEffect(() => {
    // Supabase redirects auth errors (e.g. an expired/already-used reset link) back as
    // #error=...&error_description=... instead of throwing, so surface it ourselves.
    if (!window.location.hash.includes('error=')) {
      return
    }
    const params = new URLSearchParams(window.location.hash.slice(1))
    const description = params.get('error_description')
    const flow = params.get('type') === 'recovery' ? 'recovery' : 'verification'
    setAuthState({
      kind: 'link-error',
      flow,
      message: description || 'That link is invalid or has expired.',
    })
    window.history.replaceState(null, '', window.location.pathname)
  }, [])

  useEffect(() => {
    // An unconfigured deploy (missing env vars) must not crash — show the auth UI with a
    // helpful message and bail out of every Supabase call. No session can exist anyway.
    if (!supabaseConfigured) {
      setAuthState({ kind: 'error', message: 'This app is not configured. Please check the environment variables.' })
      setCheckingSession(false)
      return
    }

    let mounted = true

    // Single funnel for every session transition (the initial getSession() restore and
    // every onAuthStateChange event). On a session boundary it bumps the generation
    // FIRST and synchronously clears ALL private state, so a previous user's data is
    // gone before any async load for the next user can start (no stale flash), and any
    // still-in-flight load from the previous session is rendered inert by the guard.
    const applySession = (nextSession: Session | null) => {
      const nextUserId = nextSession?.user?.id ?? null
      const { next, changed } = advanceSessionGeneration(sessionGenerationRef.current, nextUserId)
      sessionGenerationRef.current = next
      if (changed) {
        const cleared = emptyVaultState()
        setCategories(cleared.categories)
        setItems(cleared.items)
        setNotes(cleared.notes)
        setTrashedItems(cleared.trashedItems)
        setTrashedNotes(cleared.trashedNotes)
        setReminders(cleared.reminders)
        setDailyCompletions(cleared.dailyCompletions)
        setSelectedCategoryId(cleared.selectedCategoryId)
        // Transient state reset belongs to the same private-session boundary. A load
        // started for the previous user is now stale and its finally block will refuse
        // to clear these flags, so without an explicit reset the signed-out/next-user
        // session could keep loadingData=true (or an old message) forever.
        setLoadingData(false)
        setMessage('')
      }
      setSession(nextSession)
      // Only a real session boundary starts a load. Same-user events (token refresh,
      // the duplicate INITIAL_SESSION restore after getSession(), etc.) must not trigger
      // a second loadVault() — the generation, state, and any in-flight load stay put.
      if (changed && nextUserId) {
        void loadVault(nextUserId)
      }
    }

    const init = async () => {
      const { data, error } = await supabase.auth.getSession()
      if (!mounted) {
        return
      }

      if (error) {
        setAuthState({ kind: 'error', message: getAuthErrorMessage(error.message) })
      }

      applySession(data.session ?? null)
      setCheckingSession(false)
    }

    void init()

    const { data: authSubscription } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecovery(true)
          setAuthState({ kind: 'idle' })
        }
        applySession(nextSession)
      },
    )

    return () => {
      mounted = false
      authSubscription.subscription.unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const itemCountByCategory = useMemo(() => {
    const countMap = new Map<string, number>()
    for (const item of items) {
      countMap.set(item.category_id, (countMap.get(item.category_id) ?? 0) + 1)
    }
    return countMap
  }, [items])

  const selectedItems = useMemo(
    () =>
      selectedCategoryId
        ? items.filter((item) => item.category_id === selectedCategoryId)
        : items,
    [items, selectedCategoryId],
  )

  const doneCount = useMemo(
    () => items.filter((item) => item.status === 'done').length,
    [items],
  )

  const loadVault = async (userId: string) => {
    const startedGeneration = sessionGenerationRef.current.generation
    const stale = () => !isCurrentSessionGeneration(sessionGenerationRef.current, startedGeneration)

    setLoadingData(true)
    setMessage('')

    // Seeding failure (e.g. DB migration not applied yet) must not block loading
    // whatever categories/items already exist.
    await ensureDefaultCategories(userId).catch((seedError) => {
      if (stale()) return
      setMessage(describeSupabaseError({ message: getErrorMessage(seedError) }))
    })
    if (stale()) {
      return
    }

    try {
      const [
        { data: categoryData, error: categoryError },
        { data: itemData, error: itemError },
        { data: noteData, error: noteError },
        { data: reminderData, error: reminderError },
        { data: completionData, error: completionError },
      ] = await Promise.all([
        supabase
          .from('categories')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: true }),
        supabase
          .from('items')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
        supabase
          .from('notes')
          .select('*')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false }),
        supabase.from('reminders').select('*').eq('user_id', userId),
        supabase.from('daily_checklist_completions').select('*'),
      ])

      // The session moved on while this request was in flight — drop every write so a
      // response for a previous user can never populate the current session's state.
      if (stale()) {
        return
      }

      if (categoryError) {
        throw categoryError
      }
      if (itemError) {
        throw itemError
      }
      // Notes table may not exist yet on databases that haven't re-run schema.sql —
      // don't let that block categories/items from loading.
      if (noteError) {
        setMessage(describeSupabaseError(noteError))
      }
      if (!reminderError) {
        const loadedReminders = ((reminderData as ChecklistReminder[]) ?? []).map((r) => ({
          ...r,
          is_favorite: Boolean(r.is_favorite),
        }))
        const loadedCompletions = (completionData as DailyChecklistCompletion[]) ?? []
        setReminders(loadedReminders)
        const liveNotes = ((noteData as Note[]) ?? []).filter((note) => !note.deleted_at)
        void reconcileNativeAlarms(loadedReminders, loadedCompletions, liveNotes)
      }
      if (!completionError) setDailyCompletions((completionData as DailyChecklistCompletion[]) ?? [])

      const nextCategories = ((categoryData as Category[]) ?? []).map(normalizeCategory)
      setCategories(nextCategories)
      // Rows are fetched unfiltered and split client-side into live vs trashed so a single
      // list call doubles as the trash source (and to keep older PostgREST versions, which
      // reject `.not('deleted_at','is',null)`, working).
      const rawItems = (itemData as VaultItem[]) ?? []
      const rawNotes = (noteData as Note[]) ?? []
      setItems(rawItems.filter((item) => !item.deleted_at))
      setTrashedItems(sortTrashedByDeletedAt(rawItems.filter((item) => item.deleted_at)))
      setNotes(rawNotes.filter((note) => !note.deleted_at))
      setTrashedNotes(sortTrashedByDeletedAt(rawNotes.filter((note) => note.deleted_at)))

      // Default view is "Everything" (selectedCategoryId stays null) rather than
      // auto-selecting the first category — see homepage-default decision in plan.
    } catch (error) {
      if (stale()) {
        return
      }
      setMessage(describeSupabaseError({ message: getErrorMessage(error) }))
    } finally {
      if (!stale()) {
        setLoadingData(false)
      }
    }
  }

  const refreshVault = async () => {
    if (session?.user?.id) {
      await loadVault(session.user.id)
    }
  }

  const updateItemInState = (updatedItem: VaultItem) => {
    setItems((current) =>
      current.map((item) => (item.id === updatedItem.id ? updatedItem : item)),
    )
  }

  const ensureDefaultCategories = async (userId: string) => {
    const { data: existingCategories, error: existingError } = await supabase
      .from('categories')
      .select('id')
      .eq('user_id', userId)
      .limit(1)

    if (existingError) {
      throw existingError
    }
    if (existingCategories && existingCategories.length > 0) {
      return
    }

    // Only seed an empty account. This lets users delete default categories without
    // having them recreated during the next load.
    const { error: seedError } = await supabase.from('categories').upsert(
      defaultCategorySeeds.map((category) => ({
        ...category,
        user_id: userId,
      })),
      { onConflict: 'user_id,name', ignoreDuplicates: true },
    )

    if (seedError) {
      throw seedError
    }
  }

  const MAX_PHOTO_BYTES = 8 * 1024 * 1024

  const uploadItemImage = async (userId: string, file: File) => {
    // Defense in depth — the capture UI already validates this, but addItem is a public
    // surface of this hook, so re-check before ever touching the network/storage.
    if (!file.type.startsWith('image/')) {
      throw new Error("That file isn't an image.")
    }
    if (file.size > MAX_PHOTO_BYTES) {
      throw new Error('That photo is too large (max 8MB).')
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const path = `${userId}/${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from(vaultBucket).upload(path, file, {
      cacheControl: '3600',
      upsert: false,
    })
    if (error) {
      throw error
    }
    return supabase.storage.from(vaultBucket).getPublicUrl(path).data.publicUrl
  }

  /** Reverses getPublicUrl so deleteItem can clean up the matching storage object. */
  const storagePathFromUrl = (url: string) => {
    const marker = `/object/public/${vaultBucket}/`
    const index = url.indexOf(marker)
    return index === -1 ? null : url.slice(index + marker.length)
  }

  const signIn = async (email: string, password: string) => {
    if (!supabaseConfigured) {
      return
    }
    setAuthState({ kind: 'submitting', action: 'sign-in' })
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setAuthState({ kind: 'error', message: getAuthErrorMessage(error.message) })
      throw error
    }
    setAuthState({ kind: 'idle' })
  }

  const signUp = async (email: string, password: string) => {
    if (!supabaseConfigured) {
      return
    }
    setAuthState({ kind: 'submitting', action: 'sign-up' })
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) {
      setAuthState({ kind: 'error', message: getAuthErrorMessage(error.message) })
      throw error
    }
    setAuthState(data.session ? { kind: 'verified', email } : { kind: 'verification-pending', email })
  }

  const resendVerificationEmail = async (email: string) => {
    if (!supabaseConfigured) return
    setAuthState({ kind: 'submitting', action: 'resend-verification' })
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) {
      setAuthState({ kind: 'error', message: getAuthErrorMessage(error.message) })
      throw error
    }
    setAuthState({ kind: 'verification-pending', email })
  }

  const signOut = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) {
      setMessage(error.message)
    }
  }

  const resetPassword = async (email: string) => {
    if (!supabaseConfigured) {
      return
    }
    if (!email.trim()) {
      const error = new Error('Enter your email address.')
      setAuthState({ kind: 'error', message: error.message })
      throw error
    }
    setAuthState({ kind: 'submitting', action: 'request-recovery' })
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    if (error) {
      setAuthState({ kind: 'error', message: getAuthErrorMessage(error.message) })
      throw error
    }
    setAuthState({ kind: 'recovery-sent', email })
  }

  const updatePassword = async (password: string) => {
    setAuthState({ kind: 'submitting', action: 'update-password' })
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setAuthState({ kind: 'error', message: getAuthErrorMessage(error.message) })
      throw error
    }
    setPasswordRecovery(false)
    setAuthState({ kind: 'restored' })
  }

  const updateDisplayName = async (name: string) => {
    const { error } = await supabase.auth.updateUser({ data: { full_name: name.trim() } })
    if (error) {
      setMessage(error.message)
      throw error
    }
    setMessage('Profile updated.')
  }

  const addCategory = async (input: {
    name: string
    icon: string
    color: string
    fieldSchema?: FieldDefinition[]
  }) => {
    if (!session?.user?.id || !input.name.trim()) {
      return
    }

    const payload = {
      user_id: session.user.id,
      name: input.name.trim(),
      icon: input.icon.trim() || '✨',
      color: input.color,
      is_default: false,
      field_schema: input.fieldSchema ?? fallbackFieldSchema,
    }

    const { data, error } = await supabase
      .from('categories')
      .insert(payload)
      .select('*')
      .single()

    if (error) {
      setMessage(describeSupabaseError(error))
      return
    }

    const next = normalizeCategory(data as Category)
    setCategories((current) => [...current, next])
    setSelectedCategoryId(next.id)
  }

  /** Edit a category's metadata and/or field schema in one call. */
  const updateCategory = async (
    categoryId: string,
    name: string,
    icon: string,
    color: string,
    fieldSchema?: FieldDefinition[],
  ) => {
    if (!session?.user?.id) {
      return
    }
    const trimmedName = name.trim()
    if (!trimmedName) {
      return
    }

    const payload: { name: string; icon: string; color: string; field_schema?: FieldDefinition[] } = {
      name: trimmedName,
      icon: icon.trim() || '✨',
      color,
    }
    if (fieldSchema !== undefined) {
      payload.field_schema = fieldSchema
    }

    const { data, error } = await supabase
      .from('categories')
      .update(payload)
      .eq('id', categoryId)
      .select('*')
      .single()

    if (error) {
      setMessage(describeSupabaseError(error))
      return
    }

    const updated = normalizeCategory(data as Category)
    setCategories((current) => current.map((category) => (category.id === updated.id ? updated : category)))
  }

  const updateCategoryFields = async (categoryId: string, fieldSchema: FieldDefinition[]) => {
    const { data, error } = await supabase
      .from('categories')
      .update({ field_schema: fieldSchema })
      .eq('id', categoryId)
      .select('*')
      .single()

    if (error) {
      setMessage(describeSupabaseError(error))
      return
    }

    const updated = normalizeCategory(data as Category)
    setCategories((current) =>
      current.map((category) => (category.id === updated.id ? updated : category)),
    )
  }

  const deleteCategory = async (categoryId: string) => {
    const { error } = await supabase.from('categories').delete().eq('id', categoryId)
    if (error) {
      setMessage(error.message)
      return
    }

    setCategories((current) => current.filter((category) => category.id !== categoryId))
    setItems((current) => current.filter((item) => item.category_id !== categoryId))
    setTrashedItems((current) => current.filter((item) => item.category_id !== categoryId))
    setSelectedCategoryId((current) => {
      if (current !== categoryId) {
        return current
      }

      const nextCategory = categories.find((category) => category.id !== categoryId)
      return nextCategory?.id ?? null
    })
  }

  /** values keys map to field_schema keys: 'title'/'notes' hit their own columns, the rest land in metadata. */
  const addItem = async (input: {
    categoryId: string
    values: Record<string, string>
    imageFile?: File | null
  }) => {
    if (!session?.user?.id || !input.categoryId) {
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

    let imageUrl: string | null = null
    if (input.imageFile) {
      try {
        imageUrl = await uploadItemImage(session.user.id, input.imageFile)
      } catch (error) {
        setMessage(`Couldn't upload photo: ${getErrorMessage(error)}`)
        return
      }
    }

    const payload = {
      user_id: session.user.id,
      category_id: input.categoryId,
      title: title.trim(),
      notes: notes?.trim() || null,
      image_url: imageUrl,
      status: 'saved' as const,
      metadata,
      tags: [],
    }

    const { data, error } = await supabase.from('items').insert(payload).select('*').single()

    if (error) {
      setMessage(error.message)
      return
    }

    setItems((current) => [data as VaultItem, ...current])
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
    if (!session?.user?.id) {
      return false
    }

    let imageUrl: string | null | undefined = undefined
    if (input.removeImage) {
      imageUrl = null
    } else if (input.imageFile) {
      try {
        imageUrl = await uploadItemImage(session.user.id, input.imageFile)
      } catch (error) {
        setMessage(`Couldn't upload photo: ${getErrorMessage(error)}`)
        return false
      }
    }

    const patch: Record<string, unknown> = {}
    if (input.title !== undefined) patch.title = input.title.trim()
    if (input.notes !== undefined) patch.notes = input.notes?.trim() || null
    if (input.categoryId !== undefined) patch.category_id = input.categoryId
    if (input.metadata !== undefined) patch.metadata = input.metadata
    if (input.status !== undefined) patch.status = input.status
    if (input.is_favorite !== undefined) patch.is_favorite = input.is_favorite
    if (imageUrl !== undefined) patch.image_url = imageUrl

    try {
      const { data, error } = await supabase
        .from('items')
        .update(patch)
        .eq('id', itemId)
        .select('*')
        .single()

      if (error || !data) {
        setMessage(error?.message ?? 'The item update was not confirmed. Please retry.')
        return false
      }

      const updated = data as VaultItem
      setItems((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)))
      return true
    } catch (error) {
      setMessage(`Couldn't save the item: ${getErrorMessage(error)}`)
      return false
    }
  }

  const toggleItem = async (item: VaultItem) => {
    const nextStatus: VaultItem['status'] = item.status === 'done' ? 'saved' : 'done'

    const { data, error } = await supabase
      .from('items')
      .update({ status: nextStatus })
      .eq('id', item.id)
      .select('*')
      .single()

    if (error) {
      setMessage(error.message)
      return
    }

    const updated = data as VaultItem
    setItems((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)))
  }

  /** Soft-delete: moves the item to Recently Deleted, restorable at any time. */
  const deleteItem = async (itemId: string): Promise<boolean> => {
    const { data, error } = await supabase
      .from('items')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', itemId)
      .select('*')
      .single()

    if (error) {
      setMessage(error.message)
      return false
    }

    const updated = data as VaultItem
    setItems((current) => current.filter((item) => item.id !== itemId))
    setTrashedItems((current) => sortTrashedByDeletedAt([updated, ...current]))
    return true
  }

  const restoreItem = async (item: VaultItem): Promise<boolean> => {
    const { data, error } = await supabase
      .from('items')
      .update({ deleted_at: null })
      .eq('id', item.id)
      .select('*')
      .single()

    if (error) {
      setMessage(error.message)
      return false
    }

    const updated = data as VaultItem
    setTrashedItems((current) => current.filter((entry) => entry.id !== item.id))
    setItems((current) => [updated, ...current])
    return true
  }

  /** Permanently removes the item row AND its photo from storage (not restorable). */
  const purgeItem = async (item: VaultItem): Promise<boolean> => {
    // Delete the storage photo FIRST so a failure here aborts while the DB row is still
    // intact — retryable, and we never delete the row while leaving an orphaned file.
    if (item.image_url) {
      const path = storagePathFromUrl(item.image_url)
      if (path) {
        const { error: storageError } = await supabase.storage.from(vaultBucket).remove([path])
        if (storageError) {
          setMessage(
            `Could not delete the photo from storage: ${storageError.message}. The item was kept so you can retry.`,
          )
          return false
        }
      }
    }

    const { error } = await supabase.from('items').delete().eq('id', item.id)
    if (error) {
      // Storage is already gone; report that the record couldn't be removed so the user
      // can retry to clear it (not an orphan, but the row remains).
      setMessage(
        `Photo was removed from storage, but deleting the item failed: ${error.message}. Please retry to clear the record.`,
      )
      return false
    }

    setTrashedItems((current) => current.filter((entry) => entry.id !== item.id))
    return true
  }

  const addNote = async () => {
    if (!session?.user?.id) {
      return
    }

    const { data, error } = await supabase
      .from('notes')
      .insert({ user_id: session.user.id, title: '', body: '', checklist: [] })
      .select('*')
      .single()

    if (error) {
      setMessage(describeSupabaseError(error))
      return null
    }

    const note = data as Note
    setNotes((current) => [note, ...current])
    return note
  }

  const updateNote = async (
    noteId: string,
    patch: Partial<Pick<Note, 'title' | 'body' | 'checklist' | 'is_favorite'>>,
  ): Promise<boolean> => {
    try {
      const { data, error } = await supabase
        .from('notes')
        .update(patch)
        .eq('id', noteId)
        .select('*')
        .single()

      if (error || !data) {
        setMessage(describeSupabaseError(error ?? { message: 'The note update was not confirmed. Please retry.' }))
        return false
      }

      const updated = data as Note
      setNotes((current) => current.map((note) => (note.id === updated.id ? updated : note)))
      return true
    } catch (error) {
      setMessage(describeSupabaseError({ message: getErrorMessage(error) }))
      return false
    }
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
    weekdays?: Weekday[] | null
    /** Exact calendar date ("YYYY-MM-DD") for a 'once' reminder. */
    fireOnDate?: string | null
    timezone?: string
  }) => {
    if (!session?.user?.id) return
    if (!input.noteId && (!input.title || !input.title.trim())) {
      setMessage('Enter a reminder title.')
      return
    }
    if (!validateReminderTime(input.localTime)) {
      setMessage('Enter a valid reminder time.')
      return
    }
    const targetItemId = input.checklistItemId ?? null
    const timezone = input.timezone ?? browserTimezone()
    const recurrence = input.recurrence ?? 'daily'
    const selectedWeekdays = recurrence === 'weekly'
      ? [...new Set(input.weekdays ?? (input.dayOfWeek ? [input.dayOfWeek] : []))]
      : []
    const dayOfWeek = recurrence === 'weekly' ? (selectedWeekdays[0] ?? null) : null
    const weekdays = recurrence === 'weekly' && selectedWeekdays.length > 0 ? selectedWeekdays : null
    // Only a 'once' reminder carries a date. Every repeating mode is explicitly
    // stored as NULL so switching Once -> Daily/Weekdays/Weekly can never leave a
    // stale date behind on a repeating row.
    const fireOnDate = recurrence === 'once' && isValidFireOnDate(input.fireOnDate)
      ? (input.fireOnDate as string)
      : null
    if (recurrence === 'once' && !fireOnDate) {
      setMessage('Pick a date for a one-time reminder.')
      return
    }
    const nextFireAt = input.enabled
      ? resolveNextFireAt({
          localTime: input.localTime,
          recurrence,
          timezone,
          dayOfWeek,
          weekdays,
          fireOnDate,
        })
      : null

    // Find-then-update-or-insert: if ID is given, find by ID; else by note/item
    const existing = input.id
      ? reminders.find((r) => r.id === input.id)
      : input.noteId
        ? reminders.find(
            (r) =>
              r.note_id === input.noteId &&
              (targetItemId === null ? r.checklist_item_id === null : r.checklist_item_id === targetItemId),
          )
        : undefined

    const includeDayOfWeek = await remindersSupportDayOfWeek()
    const includeWeekdays = await remindersSupportWeekdays()
    const includeFireOnDate = await remindersSupportFireOnDate()
    const reminderFields = {
      title: input.title ? input.title.trim() : null,
      local_time: input.localTime,
      enabled: input.enabled,
      recurrence,
      timezone,
      next_fire_at: nextFireAt,
      ...(includeDayOfWeek ? { day_of_week: dayOfWeek } : {}),
      ...(includeWeekdays ? { weekdays } : {}),
      ...(includeFireOnDate ? { fire_on_date: fireOnDate } : {}),
    }

    let data: ChecklistReminder | null = null
    if (existing) {
      const { data: updated, error } = await supabase
        .from('reminders')
        .update(reminderFields)
        .eq('id', existing.id)
        .select('*')
        .single()
      if (error) { setMessage(describeSupabaseError(error)); return }
      data = updated as ChecklistReminder
    } else {
      const { data: inserted, error } = await supabase
        .from('reminders')
        .insert({
          user_id: session.user.id,
          note_id: input.noteId || null,
          checklist_item_id: targetItemId,
          ...reminderFields,
        })
        .select('*')
        .single()
      if (error) { setMessage(describeSupabaseError(error)); return }
      data = inserted as ChecklistReminder
    }
    setReminders((current) => [...current.filter((entry) => entry.id !== data!.id), data!])

    // Native Android alarm synchronization for all enabled reminders
    if (data) {
      if (data.enabled && data.next_fire_at) {
        let triggerTime = new Date(data.next_fire_at).getTime()
        const noteTitle = input.noteId ? notes.find((n) => n.id === input.noteId)?.title : null
        const reminderTitle = input.title?.trim() || noteTitle?.trim() || 'Vault Reminder'
        const recurrence = data.recurrence || 'once'

        if (triggerTime <= Date.now() && recurrence !== 'once') {
          const nextIso = resolveNextFireAt({
            localTime: data.local_time,
            recurrence: data.recurrence,
            timezone: data.timezone,
            dayOfWeek: data.day_of_week,
            weekdays: data.weekdays,
            nextFireAt: data.next_fire_at,
            now: new Date(),
          })
          triggerTime = new Date(nextIso).getTime()
        }

        if (triggerTime > Date.now()) {
          void scheduleNativeAlarm({
            reminderId: data.id,
            triggerTimeMillis: triggerTime,
            title: reminderTitle,
            recurrence: data.recurrence,
            localTime: data.local_time,
            timezone: data.timezone,
            dayOfWeek: data.day_of_week,
            weekdays: data.weekdays,
          })
        } else {
          void cancelNativeAlarmById(data.id)
        }
      } else {
        void cancelNativeAlarmById(data.id)
      }
    }
  }

  const removeReminder = async (reminderId: string) => {
    void cancelNativeAlarmById(reminderId)
    const { error } = await supabase.from('reminders').delete().eq('id', reminderId)
    if (error) {
      setMessage(describeSupabaseError(error))
      return
    }
    setReminders((current) => current.filter((entry) => entry.id !== reminderId))
    setDailyCompletions((current) => current.filter((entry) => entry.reminder_id !== reminderId))
  }

  const toggleDailyCompletion = async (reminder: ChecklistReminder) => {
    if (!session?.user?.id) return
    const localDate = localDateInTimezone(new Date(), reminder.timezone)
    const existing = dailyCompletions.find((entry) => entry.reminder_id === reminder.id && entry.local_date === localDate)
    if (existing) {
      const { error } = await supabase.from('daily_checklist_completions').delete().match({ reminder_id: reminder.id, local_date: localDate })
      if (error) { setMessage(describeSupabaseError(error)); return }
      const nextCompletions = dailyCompletions.filter((entry) => !(entry.reminder_id === reminder.id && entry.local_date === localDate))
      setDailyCompletions(nextCompletions)
      void reconcileNativeAlarms(reminders, nextCompletions, notes)
      return
    }
    const completion = { reminder_id: reminder.id, local_date: localDate, completed_at: new Date().toISOString() }
    const { error } = await supabase.from('daily_checklist_completions').upsert(completion)
    if (error) { setMessage(describeSupabaseError(error)); return }
    const nextCompletions = [...dailyCompletions, completion]
    setDailyCompletions(nextCompletions)
    void reconcileNativeAlarms(reminders, nextCompletions, notes)
  }

  const toggleReminderFavorite = async (reminder: ChecklistReminder) => {
    if (!session?.user?.id) return
    const nextFavorite = !reminder.is_favorite
    setReminders((current) =>
      current.map((r) => (r.id === reminder.id ? { ...r, is_favorite: nextFavorite } : r)),
    )
    const { error } = await supabase
      .from('reminders')
      .update({ is_favorite: nextFavorite })
      .eq('id', reminder.id)
    if (error) {
      setReminders((current) =>
        current.map((r) => (r.id === reminder.id ? { ...r, is_favorite: reminder.is_favorite } : r)),
      )
      setMessage(describeSupabaseError(error))
    }
  }

  /** Soft-delete: moves the note to Recently Deleted, restorable at any time. */
  const deleteNote = async (noteId: string): Promise<boolean> => {
    const { data, error } = await supabase
      .from('notes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', noteId)
      .select('*')
      .single()

    if (error) {
      setMessage(describeSupabaseError(error))
      return false
    }

    // A deleted note must not keep firing daily reminders. Remove its reminder rows
    // (daily completions cascade via FK). Done best-effort after the soft-delete so a
    // transient cleanup failure never blocks the delete itself.
    const { error: reminderError } = await supabase
      .from('reminders')
      .delete()
      .eq('note_id', noteId)
    if (!reminderError) {
      setReminders((current) => current.filter((entry) => entry.note_id !== noteId))
      setDailyCompletions((current) => {
        const removedIds = reminders
          .filter((entry) => entry.note_id === noteId)
          .map((entry) => entry.id)
        return current.filter((entry) => !removedIds.includes(entry.reminder_id))
      })
    }

    const updated = data as Note
    setNotes((current) => current.filter((note) => note.id !== noteId))
    setTrashedNotes((current) => sortTrashedByDeletedAt([updated, ...current]))
    return true
  }

  const restoreNote = async (note: Note): Promise<boolean> => {
    const { data, error } = await supabase
      .from('notes')
      .update({ deleted_at: null })
      .eq('id', note.id)
      .select('*')
      .single()

    if (error) {
      setMessage(describeSupabaseError(error))
      return false
    }

    const updated = data as Note
    setTrashedNotes((current) => current.filter((entry) => entry.id !== note.id))
    setNotes((current) => [updated, ...current])
    return true
  }

  /** Permanently removes the note row (not restorable). */
  const purgeNote = async (note: Note): Promise<boolean> => {
    const { error } = await supabase.from('notes').delete().eq('id', note.id)
    if (error) {
      setMessage(describeSupabaseError(error))
      return false
    }
    setTrashedNotes((current) => current.filter((entry) => entry.id !== note.id))
    return true
  }

  /** Copies a shared note snapshot into a NEW note owned by the signed-in user. */
  const importNote = async (input: {
    title: string
    body: string
    checklist: ChecklistItem[]
  }): Promise<boolean> => {
    if (!session?.user?.id) {
      return false
    }
    const { data, error } = await supabase
      .from('notes')
      .insert({
        user_id: session.user.id,
        title: input.title,
        body: input.body,
        checklist: input.checklist,
      })
      .select('*')
      .single()

    if (error) {
      setMessage(describeSupabaseError(error))
      return false
    }
    const note = data as Note
    setNotes((current) => [note, ...current])
    return true
  }

  return {
    session,
    checkingSession,
    loadingData,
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
    signIn,
    signUp,
    resendVerificationEmail,
    signOut,
    resetPassword,
    updatePassword,
    updateDisplayName,
    passwordRecovery,
    addCategory,
    updateCategory,
    deleteCategory,
    updateCategoryFields,
    addItem,
    updateItem,
    toggleItem,
    deleteItem,
    restoreItem,
    purgeItem,
    addNote,
    updateNote,
    reminders,
    dailyCompletions,
    upsertReminder,
    removeReminder,
    toggleDailyCompletion,
    toggleReminderFavorite,
    deleteNote,
    restoreNote,
    purgeNote,
    importNote,
    refreshVault,
    updateItemInState,
  }
}
