import { useVault } from './hooks/useVault'
import { useMockVault } from './hooks/useMockVault'
import { useDocuments } from './hooks/useDocuments'
import type { ChecklistReminder, Note, VaultDocument, VaultItem, Weekday } from './types/app'
import { isCompletedToday, type ReminderRecurrence } from './lib/reminders'
import { consumeSharedPhoto } from './lib/shareTarget'
import { AuthScreen } from './components/AuthScreen'
import { UpdatePasswordScreen } from './components/UpdatePasswordScreen'
import { CaptureFab } from './components/CaptureFab'
import { SharedItemView, type AddSharedResult } from './components/SharedItemView'
import { findItemDuplicates } from './lib/duplicates'
import { SearchResults } from './components/SearchResults'
import { ConfirmDialog } from './components/ConfirmDialog'
import { TrashPanel } from './components/TrashPanel'
import { buildTrashRows } from './lib/trashRows'
import type { TrashRow } from './lib/trashRows'
import {
  AuthenticatedPublication,
  AuthenticatedShell,
} from './components/home/AuthenticatedShell'
import { ArchiveIdentity } from './components/home/ArchiveIdentity'
import { VaultStatusCapsule } from './components/home/VaultStatusCapsule'
import { CommandSearch } from './components/home/CommandSearch'
import { ArchiveObjects } from './components/home/ArchiveObjects'
import { CategoryIndex } from './components/home/CategoryIndex'
import { FloatingNav } from './components/home/FloatingNav'
import { RemindersPanel, ReminderCard } from './components/reminders/RemindersPanel'
import { ReminderEditorDialog } from './components/reminders/ReminderEditorDialog'
import { DynamicIsland } from './components/home/DynamicIsland'
import { searchVault } from './lib/search'
import type { SearchScope } from './lib/search'
import type { TrashKind } from './lib/trash'
import type { SharedSnapshot } from './lib/share'
import { withFavoriteToggled, isFavorite } from './lib/ratings'
import { sortItems, ITEM_SORT_OPTIONS } from './lib/sort'
import type { ItemSortKey } from './lib/sort'
import { supabaseConfigured } from './lib/supabase'
import { SortMenu } from './components/ui/SortMenu'
import { VaultSection } from './components/ui/VaultSection'
import { VaultSkeleton } from './components/ui/VaultSkeleton'
import { OnboardingTour } from './components/OnboardingTour'
import { useOnboardingTour } from './hooks/useOnboardingTour'
import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react'
import { App as CapApp } from '@capacitor/app'
import { useSharedAppLinks } from './hooks/useSharedAppLinks'
import { AccessionDocument } from './components/accession/AccessionDocument'
import { enablePushNotifications, disablePushNotifications } from './lib/notifications'
import { NoteCard } from './components/NoteCard'
import { DocumentCard } from './components/documents/DocumentCard'
import {
  reconcileNativeAlarms,
  getLaunchReminderId,
  clearLaunchReminderId,
} from './native/alarmBridge'
 
// Modals opened on demand only — lazy-loaded to keep the initial bundle lean.
const ItemDetailOverlay = lazy(() =>
  import('./components/ItemDetailOverlay').then((mod) => ({ default: mod.ItemDetailOverlay })),
)
const CategoryEditor = lazy(() =>
  import('./components/CategoryEditor').then((mod) => ({ default: mod.CategoryEditor })),
)
const NoteDetailOverlay = lazy(() =>
  import('./components/NoteDetailOverlay').then((mod) => ({ default: mod.NoteDetailOverlay })),
)
const NotesPanel = lazy(() =>
  import('./components/NotesPanel').then((mod) => ({ default: mod.NotesPanel })),
)
const DocumentsPanel = lazy(() =>
  import('./components/documents/DocumentsPanel').then((mod) => ({ default: mod.DocumentsPanel })),
)
const DocumentViewer = lazy(() =>
  import('./components/documents/DocumentViewer').then((mod) => ({ default: mod.DocumentViewer })),
)
const DocumentUploader = lazy(() =>
  import('./components/documents/DocumentUploader').then((mod) => ({ default: mod.DocumentUploader })),
)
const AccountPanel = lazy(() =>
  import('./components/AccountPanel').then((mod) => ({ default: mod.AccountPanel })),
)
const NearbyPanel = lazy(() =>
  import('./components/nearby/NearbyPanel').then((mod) => ({ default: mod.NearbyPanel })),
)

export type MainView =
  | 'vault'
  | 'notes'
  | 'documents'
  | 'reminders'
  | 'trash'
  | 'favorites'
  | 'nearby'
 
type AppProps = {
  onReturnToLanding?: () => void
}
 
export default function App({ onReturnToLanding = () => window.location.assign('/') }: AppProps) {
  const realVault = useVault()
  const mockVault = useMockVault()
  const [devPreview, setDevPreview] = useState(false)
  const vault = devPreview ? mockVault : realVault
 
  const onboardingTour = useOnboardingTour(
    !vault.checkingSession && !vault.passwordRecovery && !!vault.session,
  )
  const docs = useDocuments(vault.session?.user?.id ?? null)
 
  // Overlay state: item, note, document
  const [openItemId, setOpenItemId] = useState<string | null>(null)
  const openItem: VaultItem | null = openItemId
    ? vault.items.find((item) => item.id === openItemId) ?? null
    : null
 
  const [openNoteId, setOpenNoteId] = useState<string | null>(null)
  const openNote = openNoteId ? vault.notes.find((note) => note.id === openNoteId) ?? null : null
 
  const [openDocId, setOpenDocId] = useState<string | null>(null)
  const openDoc: VaultDocument | null = openDocId
    ? docs.documents.find((doc) => doc.id === openDocId) ?? null
    : null
 
  // Store only the ID of the category being edited — always resolve to the live category object
  // so CategoryEditor gets fresh field_schema even after a Supabase reload.
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null)
  const editingCategory = editingCategoryId
    ? (vault.categories.find((c) => c.id === editingCategoryId) ?? null)
    : null
  const [sharedPhoto, setSharedPhoto] = useState<File | null>(null)
  const [sharedPhotoToken, setSharedPhotoToken] = useState(0)
  const [highlightedBranchId, setHighlightedBranchId] = useState<string | null>(null)
  const [mainView, setMainView] = useState<MainView>('vault')
  // Track whether documents have been loaded for the current session
  const docsLoadedRef = useRef(false)
 
  // Items toolbar sort order — persisted per-device so it survives reloads.
  const [itemSortKey, setItemSortKey] = useState<ItemSortKey>(() => {
    if (typeof window === 'undefined') return 'newest'
    return (window.localStorage.getItem('vault:itemSort') as ItemSortKey | null) ?? 'newest'
  })
  useEffect(() => {
    window.localStorage.setItem('vault:itemSort', itemSortKey)
  }, [itemSortKey])

  // Reconcile native alarms whenever the app returns to the foreground
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && vault.reminders && vault.reminders.length > 0) {
        void reconcileNativeAlarms(vault.reminders, vault.dailyCompletions, vault.notes)
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [vault.reminders, vault.dailyCompletions, vault.notes])
 
  const handleToggleFavorite = useCallback(
    (item: VaultItem) => {
      void vault.updateItem(item.id, {
        metadata: withFavoriteToggled(item),
        is_favorite: !isFavorite(item),
      })
    },
    [vault],
  )

  const handleToggleNoteFavorite = useCallback(
    (note: Note) => {
      void vault.updateNote(note.id, { is_favorite: !note.is_favorite })
    },
    [vault],
  )

  const handleToggleDocumentFavorite = useCallback(
    (doc: VaultDocument) => {
      void docs.toggleFavorite(doc)
    },
    [docs],
  )

  const handleToggleReminderFavorite = useCallback(
    (reminder: ChecklistReminder) => {
      void vault.toggleReminderFavorite(reminder)
    },
    [vault],
  )

  const handleUpsertReminder = useCallback(
    (input: {
      id?: string
      title?: string | null
      noteId?: string | null
      checklistItemId?: string | null
      localTime: string
      enabled: boolean
      recurrence?: ReminderRecurrence
      dayOfWeek?: Weekday | null
      fireOnDate?: string | null
      timezone?: string
    }) => {
      void vault.upsertReminder(input)
    },
    [vault],
  )

  const handleRemoveReminder = useCallback(
    (reminderId: string) => {
      void vault.removeReminder(reminderId)
    },
    [vault],
  )

  const handleEnableNotifications = useCallback(async () => {
    const result = await enablePushNotifications()
    if (result.kind === 'enabled') return { message: 'Notifications enabled.' }
    if (result.kind === 'disabled') return { message: 'Notifications are off.' }
    return { message: result.message }
  }, [])

  const handleDisableNotifications = useCallback(async () => {
    const result = await disablePushNotifications()
    return {
      message: result.ok
        ? (result.message ?? 'Notifications disabled on this device.')
        : (result.message ?? 'Could not disable notifications.'),
    }
  }, [])
 
  // Doc uploader is lifted to App level so Quick Add (from any section) can open it.
  const [docUploadOpen, setDocUploadOpen] = useState(false)
 
  // Account/profile panel.
  const [accountPanelOpen, setAccountPanelOpen] = useState(false)
 
  // Permanent-delete confirmation for anything in Recently Deleted.
  type PurgeTarget = { kind: TrashKind; id: string; name: string }
  const [purgeTarget, setPurgeTarget] = useState<PurgeTarget | null>(null)
  const [purgeBusy, setPurgeBusy] = useState(false)
  type UndoTarget =
    | { kind: 'item'; record: VaultItem; name: string }
    | { kind: 'note'; record: Note; name: string }
    | { kind: 'document'; record: VaultDocument; name: string }
  const [undoTarget, setUndoTarget] = useState<UndoTarget | null>(null)
  const [reminderEditorOpen, setReminderEditorOpen] = useState(false)
  const [activeEditingReminder, setActiveEditingReminder] = useState<ChecklistReminder | null>(null)

  // ---------------------------------------------------------------------------
  // Search — client-side, in-memory, scoped automatically by the current section.
  // The query is cleared whenever the section/category changes so switching tabs
  // always lands on normal content (never a stale result set).
  // ---------------------------------------------------------------------------
  const [searchQuery, setSearchQuery] = useState('')
  const activeQuery = searchQuery.trim()
 
  const searchScope = useMemo<SearchScope>(() => {
    if (mainView === 'notes') return { kind: 'notes' }
    if (mainView === 'documents') return { kind: 'documents' }
    if (mainView === 'trash') return { kind: 'trash' }
    if (mainView === 'favorites') return { kind: 'favorites' }
    if (vault.selectedCategoryId) return { kind: 'category', categoryId: vault.selectedCategoryId }
    return { kind: 'everything' }
  }, [mainView, vault.selectedCategoryId])
 
  const searchResults = useMemo(
    () =>
      searchVault({
        query: activeQuery,
        scope: searchScope,
        items: vault.items,
        categories: vault.categories,
        notes: vault.notes,
        documents: docs.documents,
        trashedItems: vault.trashedItems,
        trashedNotes: vault.trashedNotes,
        trashedDocuments: docs.trashedDocuments,
      }),
    [
      activeQuery,
      searchScope,
      vault.items,
      vault.categories,
      vault.notes,
      docs.documents,
      vault.trashedItems,
      vault.trashedNotes,
      docs.trashedDocuments,
    ],
  )
 
  useEffect(() => {
    setSearchQuery('')
  }, [mainView, vault.selectedCategoryId])

  useEffect(() => {
    const noteId = new URLSearchParams(window.location.search).get('openNote')
    if (!noteId || !vault.notes.some((note) => note.id === noteId)) return
    setOpenNoteId(noteId)
    window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [vault.notes])
 
  // ---------------------------------------------------------------------------
  // Share route: /s/:token — a read-only preview of a shared item snapshot.
  // Parsed directly from the URL so it coexists with the overlay/section history
  // (it's a distinct top-level view, not part of the vault's history stack).
  // ---------------------------------------------------------------------------
  const [dismissedShare, setDismissedShare] = useState(false)
  const [nativeShareToken, setNativeShareToken] = useState<string | null>(null)
  const handleSharedAppLink = useCallback((token: string, path: string) => {
    window.history.replaceState(window.history.state, '', path)
    setNativeShareToken(token)
    setDismissedShare(false)
  }, [])
  useSharedAppLinks(handleSharedAppLink)
  const shareToken = useMemo(() => {
    if (dismissedShare) return null
    if (nativeShareToken) return nativeShareToken
    const match = window.location.pathname.match(/\/s\/([A-Za-z0-9_-]+)\/?$/)
    return match ? match[1] : null
  }, [dismissedShare, nativeShareToken])
 
  const leaveShareView = useCallback(() => {
    setDismissedShare(true)
    setNativeShareToken(null)
    window.history.replaceState(
      null,
      '',
      window.location.pathname.replace(/\/s\/.*$/, '') || '/',
    )
  }, [])
 
  // ---------------------------------------------------------------------------
  // Unified Overlay + Section History Architecture
  // Ensures hardware/browser Back closes open overlays first, then walks back
  // through the main section history (Vault ⇄ Notes ⇄ Documents), without
  // leaving stale/duplicate entries or closing the app while something is open.
  // ---------------------------------------------------------------------------

  // Live mirror of all open overlays, dialogs, and search states so Back handlers
  // (both native Android and browser popstate) always see current state without stale closures.
  const activeOverlaysRef = useRef({
    purgeTarget: null as PurgeTarget | null,
    reminderEditorOpen: false,
    editingCategoryId: null as string | null,
    docUploadOpen: false,
    accountPanelOpen: false,
    openDocId: null as string | null,
    openNoteId: null as string | null,
    openItemId: null as string | null,
    searchQuery: '',
  })
  activeOverlaysRef.current = {
    purgeTarget,
    reminderEditorOpen,
    editingCategoryId,
    docUploadOpen,
    accountPanelOpen,
    openDocId,
    openNoteId,
    openItemId,
    searchQuery,
  }

  const isAnyOverlayOpen = Boolean(
    openItemId ||
    openNoteId ||
    openDocId ||
    reminderEditorOpen ||
    docUploadOpen ||
    accountPanelOpen ||
    editingCategoryId ||
    purgeTarget
  )

  const overlayOpenRef = useRef(false)
  overlayOpenRef.current = isAnyOverlayOpen
  const overlayDismissPendingRef = useRef(false)
  const noteCloseHandlerRef = useRef<(() => Promise<boolean>) | null>(null)

  // Stack of the base (non-overlay) sections we've navigated into. The top entry
  // is the section currently visible underneath any open overlay. Only grows when
  // the user actually switches main section.
  const sectionStackRef = useRef<MainView[]>(['vault'])

  // Closes the single topmost open overlay in priority order.
  const closeTopmostOverlay = useCallback((): boolean => {
    const o = activeOverlaysRef.current
    if (o.purgeTarget) {
      setPurgeTarget(null)
      return true
    }
    if (o.reminderEditorOpen) {
      setReminderEditorOpen(false)
      setActiveEditingReminder(null)
      return true
    }
    if (o.editingCategoryId) {
      setEditingCategoryId(null)
      return true
    }
    if (o.docUploadOpen) {
      setDocUploadOpen(false)
      return true
    }
    if (o.accountPanelOpen) {
      setAccountPanelOpen(false)
      return true
    }
    if (o.openDocId) {
      setOpenDocId(null)
      return true
    }
    if (o.openNoteId) {
      setOpenNoteId(null)
      return true
    }
    if (o.openItemId) {
      setOpenItemId(null)
      setHighlightedBranchId(null)
      return true
    }
    return false
  }, [])

  const handleDismissOverlay = useCallback(async () => {
    if (activeOverlaysRef.current.openNoteId && noteCloseHandlerRef.current) {
      const mayClose = await noteCloseHandlerRef.current()
      if (!mayClose) return
    }
    if (window.history.state?.vaultOverlay) {
      if (overlayDismissPendingRef.current) return
      overlayDismissPendingRef.current = true
      window.history.back()
    } else {
      closeTopmostOverlay()
    }
  }, [closeTopmostOverlay])

  const pushOverlay = useCallback(() => {
    if (!window.history.state?.vaultOverlay) {
      window.history.pushState({ vaultOverlay: true }, '')
    }
  }, [])

  const handleOpenItem = useCallback(
    (id: string, branchId?: string | null) => {
      pushOverlay()
      setOpenItemId(id)
      setHighlightedBranchId(branchId ?? null)
      setOpenNoteId(null)
      setOpenDocId(null)
    },
    [pushOverlay],
  )

  const handleOpenNote = useCallback(
    (id: string) => {
      pushOverlay()
      setOpenNoteId(id)
      setOpenItemId(null)
      setOpenDocId(null)
    },
    [pushOverlay],
  )

  const handleOpenDoc = useCallback(
    (doc: VaultDocument) => {
      pushOverlay()
      setOpenDocId(doc.id)
      setOpenItemId(null)
      setOpenNoteId(null)
    },
    [pushOverlay],
  )

  const handleOpenNewReminder = useCallback(() => {
    pushOverlay()
    setActiveEditingReminder(null)
    setReminderEditorOpen(true)
  }, [pushOverlay])

  const handleEditReminder = useCallback((reminder: ChecklistReminder) => {
    pushOverlay()
    setActiveEditingReminder(reminder)
    setReminderEditorOpen(true)
  }, [pushOverlay])

  const handleOpenCategoryEditor = useCallback((categoryId: string) => {
    pushOverlay()
    setEditingCategoryId(categoryId)
  }, [pushOverlay])

  const handleOpenDocUploader = useCallback(() => {
    pushOverlay()
    setDocUploadOpen(true)
  }, [pushOverlay])

  const handleOpenAccount = useCallback(() => {
    pushOverlay()
    setAccountPanelOpen(true)
  }, [pushOverlay])

  const handleRequestPurge = useCallback((target: PurgeTarget) => {
    pushOverlay()
    setPurgeTarget(target)
  }, [pushOverlay])

  // Switch the base section and record a history entry so Back can return to it.
  const goToSection = useCallback(
    (next: MainView) => {
      const top = sectionStackRef.current[sectionStackRef.current.length - 1]
      if (top === next) {
        return
      }
      window.history.pushState({ vaultSection: true }, '')
      sectionStackRef.current = [...sectionStackRef.current, next]
      setMainView(next)
    },
    [],
  )

  // Handle navigation from native full-screen alarm ("VIEW IN VAULT")
  useEffect(() => {
    if (vault.loadingData || !vault.session) return
    let isCancelled = false

    const checkLaunch = async () => {
      const reminderId = await getLaunchReminderId()
      if (!reminderId || isCancelled) return
      await clearLaunchReminderId()

      const reminder = vault.reminders.find((r) => r.id === reminderId)
      if (reminder) {
        if (reminder.note_id) {
          handleOpenNote(reminder.note_id)
        } else {
          goToSection('reminders')
          handleEditReminder(reminder)
        }
      } else {
        goToSection('reminders')
      }
    }

    void checkLaunch()

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void checkLaunch()
      }
    }
    document.addEventListener('visibilitychange', handleResume)
    window.addEventListener('focus', handleResume)
    return () => {
      isCancelled = true
      document.removeEventListener('visibilitychange', handleResume)
      window.removeEventListener('focus', handleResume)
    }
  }, [
    vault.loadingData,
    vault.session,
    vault.reminders,
    handleOpenNote,
    goToSection,
    handleEditReminder,
  ])

  const quickAdd = useMemo<'choose' | 'item' | 'note' | 'document' | 'reminder'>(() => {
    if (mainView === 'notes') return 'note'
    if (mainView === 'documents') return 'document'
    if (mainView === 'reminders') return 'reminder'
    if (mainView === 'favorites' || mainView === 'nearby') return 'choose'
    if (vault.selectedCategoryId) return 'item'
    return 'choose'
  }, [mainView, vault.selectedCategoryId])

  const handleQuickAddNote = useCallback(() => {
    goToSection('notes')
    void vault.addNote().then((note) => {
      if (note) {
        handleOpenNote(note.id)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goToSection, vault])

  const handleQuickAddDocument = useCallback(() => {
    goToSection('documents')
    handleOpenDocUploader()
  }, [goToSection, handleOpenDocUploader])

  const handleQuickAddReminder = useCallback(() => {
    goToSection('reminders')
    handleOpenNewReminder()
  }, [goToSection, handleOpenNewReminder])

  const handleSaveReminderFromDialog = useCallback(
    (input: {
      id?: string
      title: string
      localTime: string
      recurrence: ReminderRecurrence
      dayOfWeek?: Weekday | null
      fireOnDate?: string | null
      enabled: boolean
    }) => {
      if (activeEditingReminder && activeEditingReminder.note_id) {
        handleUpsertReminder({
          id: activeEditingReminder.id,
          noteId: activeEditingReminder.note_id,
          checklistItemId: activeEditingReminder.checklist_item_id,
          localTime: input.localTime,
          recurrence: input.recurrence,
          dayOfWeek: input.dayOfWeek,
          fireOnDate: input.fireOnDate,
          enabled: input.enabled,
          timezone: activeEditingReminder.timezone,
        })
      } else {
        handleUpsertReminder({
          id: input.id,
          title: input.title,
          noteId: null,
          checklistItemId: null,
          localTime: input.localTime,
          recurrence: input.recurrence,
          dayOfWeek: input.dayOfWeek,
          fireOnDate: input.fireOnDate,
          enabled: input.enabled,
        })
      }
    },
    [activeEditingReminder, handleUpsertReminder],
  )
 
  // Recently Deleted: merged rows for the trash tab + row-level restore/purge.
  const trashRows = useMemo(
    () =>
      buildTrashRows({
        items: vault.trashedItems,
        notes: vault.trashedNotes,
        documents: docs.trashedDocuments,
        categories: vault.categories,
      }),
    [vault.trashedItems, vault.trashedNotes, docs.trashedDocuments, vault.categories],
  )
 
  // When searching within the Trash tab, narrow the merged rows to the query hits —
  // searchVault already matched against the trashed arrays, so filter by result id.
  const filteredTrashRows = useMemo(() => {
    if (searchScope.kind !== 'trash') return []
    const hitIds = new Set([
      ...searchResults.items.map((hit) => hit.item.id),
      ...searchResults.notes.map((hit) => hit.note.id),
      ...searchResults.documents.map((doc) => doc.id),
    ])
    return trashRows.filter((row) => hitIds.has(row.id))
  }, [searchScope.kind, searchResults, trashRows])
 
  const handleRestoreTrashRow = useCallback(
    (row: TrashRow) => {
      if (row.kind === 'item') {
        const item = vault.trashedItems.find((i) => i.id === row.id)
        if (item) void vault.restoreItem(item)
      } else if (row.kind === 'note') {
        const note = vault.trashedNotes.find((n) => n.id === row.id)
        if (note) void vault.restoreNote(note)
      } else {
        const doc = docs.trashedDocuments.find((d) => d.id === row.id)
        if (doc) void docs.restoreDocument(doc)
      }
    },
    [vault, docs],
  )
 
  const handleDeleteItem = useCallback(
    async (item: VaultItem): Promise<boolean> => {
      const ok = await vault.deleteItem(item.id)
      if (ok) setUndoTarget({ kind: 'item', record: item, name: item.title })
      return ok
    },
    [vault],
  )
 
  const handleDeleteItemById = useCallback(
    async (itemId: string): Promise<boolean> => {
      const item = vault.items.find((entry) => entry.id === itemId)
      return item ? handleDeleteItem(item) : false
    },
    [handleDeleteItem, vault.items],
  )
 
  const handleDeleteNote = useCallback(
    async (noteId: string): Promise<boolean> => {
      const note = vault.notes.find((entry) => entry.id === noteId)
      if (!note) return false
      const ok = await vault.deleteNote(noteId)
      if (ok) {
        setUndoTarget({
          kind: 'note',
          record: note,
          name: note.title.trim() || 'Untitled note',
        })
      }
      return ok
    },
    [vault],
  )
 
  const handleDeleteDocument = useCallback(
    async (document: VaultDocument): Promise<boolean> => {
      const ok = await docs.removeDocument(document)
      if (ok) setUndoTarget({ kind: 'document', record: document, name: document.name })
      return ok
    },
    [docs],
  )
 
  const handleUndoDelete = useCallback(async () => {
    const target = undoTarget
    if (!target) return
    const ok =
      target.kind === 'item'
        ? await vault.restoreItem(target.record)
        : target.kind === 'note'
          ? await vault.restoreNote(target.record)
          : await docs.restoreDocument(target.record)
    if (ok) setUndoTarget(null)
  }, [docs, undoTarget, vault])
 
  const handlePurgeTarget = useCallback(async (): Promise<boolean> => {
    const target = purgeTarget
    if (!target) return false
    if (target.kind === 'item') {
      const item = vault.trashedItems.find((i) => i.id === target.id)
      return item ? vault.purgeItem(item) : false
    }
    if (target.kind === 'note') {
      const note = vault.trashedNotes.find((n) => n.id === target.id)
      return note ? vault.purgeNote(note) : false
    }
    const doc = docs.trashedDocuments.find((d) => d.id === target.id)
    return doc ? docs.purgeDocument(doc) : false
  }, [purgeTarget, vault, docs])
 
  // "Add to My Vault" from a shared link: for a shared ITEM, resolve a target
  // category by name (falling back to the default), map the snapshot fields back by
  // label, then save a new item in the recipient's vault. For a shared NOTE, copy the
  // snapshot (title/body/checklist) into a NEW note owned by the recipient. Never
  // touches the owner's private rows.
  const addingSharedRef = useRef(false)
  const handleAddSharedToVault = useCallback(
    async (shared: SharedSnapshot): Promise<AddSharedResult> => {
      if (!vault.session) {
        setDismissedShare(true)
        window.history.replaceState(
          null,
          '',
          window.location.pathname.replace(/\/s\/.*$/, '') || '/',
        )
        return { status: 'failed' }
      }
      if (addingSharedRef.current) {
        return { status: 'failed' }
      }
      addingSharedRef.current = true
      try {
        if (shared.kind === 'note') {
          const ok = await vault.importNote({
            title: shared.title,
            body: shared.notes ?? '',
            checklist: shared.checklist,
          })
          if (ok) {
            setMainView('notes')
            return { status: 'added' }
          }
          return { status: 'failed' }
        }
        let category = vault.categories.find(
          (c) => c.name.toLowerCase() === shared.category_name.toLowerCase(),
        )
        if (!category) {
          category =
            vault.categories.find((c) => c.is_default) ??
            vault.categories.find((c) => c.field_schema && c.field_schema.length > 0) ??
            vault.categories[0]
        }
        if (!category || !vault.addItem) return { status: 'failed' }

        const values: Record<string, string> = { title: shared.title, notes: shared.notes ?? '' }
        const schema = category.field_schema ?? []
        for (const field of shared.fields) {
          const def = schema.find((d) => d.label.toLowerCase() === field.label.toLowerCase())
          if (def && def.key !== 'title' && def.key !== 'notes') {
            values[def.key] = field.value.value
          }
        }

        // Reuse the centralized category-aware duplicate check before creating any item.
        const duplicates = findItemDuplicates(vault.items, vault.categories, {
          categoryId: category.id,
          values,
        })
        if (duplicates.length > 0) {
          return { status: 'duplicate', match: duplicates[0] }
        }

        await vault.addItem({ categoryId: category.id, values })
        setMainView('vault')
        vault.setSelectedCategoryId(category.id)
        return { status: 'added' }
      } finally {
        addingSharedRef.current = false
      }
    },
    [vault],
  )

  const handleViewExistingSharedItem = useCallback(
    (itemId: string, categoryId: string) => {
      setDismissedShare(true)
      window.history.replaceState(
        null,
        '',
        window.location.pathname.replace(/\/s\/.*$/, '') || '/',
      )
      setMainView('vault')
      vault.setSelectedCategoryId(categoryId)
      setOpenItemId(itemId)
    },
    [vault],
  )
 
  useEffect(() => {
    const handlePopState = () => {
      // 1. If an overlay was open or an overlay dismiss was triggered,
      // close only the topmost overlay.
      if (overlayDismissPendingRef.current || overlayOpenRef.current) {
        const alreadyConfirmed = overlayDismissPendingRef.current
        overlayDismissPendingRef.current = false
        if (!alreadyConfirmed && activeOverlaysRef.current.openNoteId && noteCloseHandlerRef.current) {
          void noteCloseHandlerRef.current().then((mayClose) => {
            if (mayClose) {
              closeTopmostOverlay()
            } else {
              window.history.pushState({ vaultOverlay: true }, '')
            }
          })
          return
        }
        closeTopmostOverlay()
        return
      }

      // 2. Otherwise this was a section Back: pop to the previous section.
      if (sectionStackRef.current.length > 1) {
        const stack = sectionStackRef.current
        stack.pop()
        const prev = stack[stack.length - 1]
        setMainView(prev)
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [closeTopmostOverlay])

  // Native Android Back button dispatcher (via @capacitor/app)
  useEffect(() => {
    let removeListener: (() => void) | undefined

    const setupListener = async () => {
      try {
        const listener = await CapApp.addListener('backButton', async () => {
          // Priority 1: Check if an inner sub-dialog is open in the DOM (e.g. ConfirmDialog inside ItemDetailOverlay or DocumentViewer)
          const openModals = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
          if (openModals.length > 1) {
            const topmost = openModals[openModals.length - 1]
            const escEvent = new KeyboardEvent('keydown', {
              key: 'Escape',
              code: 'Escape',
              bubbles: true,
              cancelable: true,
            })
            topmost.dispatchEvent(escEvent)
            return
          }

          // Priority 2: Dismiss topmost overlay
          if (overlayOpenRef.current) {
            void handleDismissOverlay()
            return
          }

          // Priority 3: Clear search query if active
          if (activeOverlaysRef.current.searchQuery.trim().length > 0) {
            setSearchQuery('')
            return
          }

          // Priority 4: Navigate to previous section
          if (sectionStackRef.current.length > 1) {
            if (window.history.state?.vaultSection) {
              window.history.back()
              return
            }
            const stack = sectionStackRef.current
            stack.pop()
            const prev = stack[stack.length - 1]
            setMainView(prev)
            return
          }

          // Priority 5: At root screen ('vault' with no overlays and no history) — exit/background the app
          await CapApp.exitApp()
        })

        removeListener = () => {
          void listener.remove()
        }
      } catch {
        // Non-native / PWA environment
      }
    }

    void setupListener()

    return () => {
      if (removeListener) removeListener()
    }
  }, [handleDismissOverlay])
 
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('shared')) {
      return
    }
    window.history.replaceState(null, '', window.location.pathname)
    void consumeSharedPhoto().then((file) => {
      if (file) {
        setSharedPhoto(file)
        setSharedPhotoToken((token) => token + 1)
      }
    })
  }, [])
 
  // Reset documents on every session boundary BEFORE any document load can start.
  // On the commit that changes the signed-in user, this effect claims the new owner and
  // advances the session generation first, so a load started in the same commit captures
  // a generation that reset() cannot later invalidate (cold signed-in loads stay current),
  // and in-flight loads from the previous session are dropped. It also re-arms
  // docsLoadedRef so the next session's documents are fetched fresh.
  useEffect(() => {
    docs.reset(vault.session?.user?.id ?? null)
    docsLoadedRef.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault.session?.user?.id])

  // Load documents lazily — once per session — when the user opens the Documents tab,
  // the Trash tab (trashed documents can be restored there), or when a vault-wide search
  // is active so Everything results can include documents even if that tab hasn't been
  // visited yet. Already-loaded (docsLoadedRef) is skipped.
  useEffect(() => {
    if (docsLoadedRef.current) return
    if (!vault.session?.user?.id || devPreview) return
    const needsDocuments =
      mainView === 'documents' ||
      mainView === 'favorites' ||
      mainView === 'trash' ||
      (searchScope.kind === 'everything' && activeQuery.length > 0)
    if (!needsDocuments) return
    docsLoadedRef.current = true
    void docs.load()
  }, [mainView, activeQuery, searchScope, vault.session?.user?.id, devPreview, docs])
 
  const activeCategory = vault.categories.find(
    (category) => category.id === vault.selectedCategoryId,
  )
 
  useEffect(() => {
    if (!vault.session || vault.passwordRecovery || shareToken) return
 
    const sectionTitle =
      mainView === 'notes'
        ? 'Notes'
        : mainView === 'documents'
          ? 'Documents'
          : mainView === 'trash'
            ? 'Recently Deleted'
            : mainView === 'favorites'
              ? 'Favorites'
              : mainView === 'nearby'
                ? 'Nearby'
                : activeCategory?.name ?? 'All items'
    const overlayTitle = accountPanelOpen
      ? 'Account'
      : editingCategory
        ? `Edit ${editingCategory.name}`
        : docUploadOpen
          ? 'Add document'
          : purgeTarget
            ? 'Delete forever'
            : openItem?.title
              ? openItem.title
              : openNote
                ? openNote.title.trim() || 'Untitled note'
                : openDoc?.name
 
    document.title = `${overlayTitle ?? sectionTitle} · Raj's Vault`
  }, [
    accountPanelOpen,
    activeCategory?.name,
    docUploadOpen,
    editingCategory,
    mainView,
    openDoc?.name,
    openItem?.title,
    openNote,
    purgeTarget,
    shareToken,
    vault.passwordRecovery,
    vault.session,
  ])
 
  const handleSignOut = () => {
    if (devPreview) {
      setDevPreview(false)
    }
    void vault.signOut()
  }
 
  // Shared link route — a self-contained read-only preview renderered ahead of the
  // normal session flow so unauthenticated visitors can view shared items.
  if (shareToken) {
    return (
      <SharedItemView
        token={shareToken}
        signedIn={!!vault.session}
        onAddToVault={handleAddSharedToVault}
        onViewExisting={handleViewExistingSharedItem}
        onBack={leaveShareView}
      />
    )
  }
 
  if (vault.checkingSession) {
    const recoveryCallback = window.location.hash.includes('type=recovery')
    const verificationCallback = new URLSearchParams(window.location.search).has('code')
    return (
      <AccessionDocument
        frame={`${recoveryCallback ? 'Reset password · 12' : verificationCallback ? 'Verify email · 11' : 'Sign in · 10'}`}
        status="Loading"
        folio={recoveryCallback ? 'Password reset' : verificationCallback ? 'Email verification' : 'Sign in'}
        title={recoveryCallback ? 'Checking your reset link…' : verificationCallback ? 'Verifying your email…' : 'Checking your session…'}
      >
        <p className="accession-auth-copy" role="status" aria-live="polite">
          Please wait.
        </p>
      </AccessionDocument>
    )
  }
 
  if (vault.passwordRecovery) {
    return <UpdatePasswordScreen authState={vault.authState} onUpdatePassword={vault.updatePassword} />
  }
 
  if (!vault.session) {
    return (
      <AuthScreen
        authState={vault.authState}
        configured={supabaseConfigured}
        onSignIn={vault.signIn}
        onSignUp={vault.signUp}
        onForgotPassword={vault.resetPassword}
        onResendVerification={vault.resendVerificationEmail}
        onResetState={() => vault.setAuthState({ kind: 'idle' })}
        onReturnToCatalogue={onReturnToLanding}
        onPreview={() => setDevPreview(true)}
      />
    )
  }
 
  const searchPlaceholder =
    mainView === 'notes'
      ? 'Search notes…'
      : mainView === 'documents'
        ? 'Search documents…'
        : mainView === 'trash'
          ? 'Search trash…'
          : mainView === 'favorites'
            ? 'Search favorites…'
            : activeCategory
              ? `Search ${activeCategory.name}…`
              : 'Search your vault…'
 
  const searchMode: 'everything' | 'category' | 'favorites' | 'notes' | 'documents' | 'trash' =
    mainView === 'vault'
      ? vault.selectedCategoryId
        ? 'category'
        : 'everything'
      : mainView === 'reminders' || mainView === 'nearby'
        ? 'everything'
        : mainView
  const searchScopeLabel = activeCategory?.name
    ?? (searchMode === 'everything' ? 'All items' : `${searchMode[0].toUpperCase()}${searchMode.slice(1)}`)
 
  return (
    <AuthenticatedShell activeCategory={activeCategory}>
      <AuthenticatedPublication
        identity={
          <ArchiveIdentity
            savedCount={vault.items.length}
            doneCount={vault.doneCount}
            onOpenAccount={handleOpenAccount}
            preview={devPreview}
          />
        }
        capsule={
          <VaultStatusCapsule savedCount={vault.items.length} doneCount={vault.doneCount} />
        }
        status={
          <DynamicIsland
            note={undoTarget ? `${undoTarget.name} moved to Recently Deleted.` : vault.message || null}
            autoDismissMs={undoTarget ? 6000 : 2600}
            onDismiss={() => {
              if (undoTarget) setUndoTarget(null)
              else vault.setMessage('')
            }}
            action={
              undoTarget ? (
                <button
                  type="button"
                  onClick={() => void handleUndoDelete()}
                  className="border-l border-ink/15 pl-3 text-xs font-semibold text-accent hover:text-ink"
                >
                  Undo
                </button>
              ) : undefined
            }
          />
        }
        search={
          <CommandSearch
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={searchPlaceholder}
          />
        }
      >
        {activeQuery ? (
          <SearchResults
            query={activeQuery}
            mode={searchMode}
            scopeLabel={searchScopeLabel}
            results={searchResults}
            categories={vault.categories}
            onOpenItem={(item) => handleOpenItem(item.id)}
            onToggleItem={(item) => void vault.toggleItem(item)}
            onDeleteItem={(item) => void handleDeleteItem(item)}
            onToggleFavoriteItem={handleToggleFavorite}
            onOpenNote={handleOpenNote}
            onDeleteNote={(id) => void handleDeleteNote(id)}
            onToggleFavoriteNote={handleToggleNoteFavorite}
            onOpenDoc={handleOpenDoc}
            onDeleteDoc={handleDeleteDocument}
            onToggleFavoriteDoc={handleToggleDocumentFavorite}
            trashRows={filteredTrashRows}
            onRestoreTrashRow={handleRestoreTrashRow}
            onPurgeTrashRow={(row) =>
              setPurgeTarget({ kind: row.kind, id: row.id, name: row.name })
            }
            onClear={() => setSearchQuery('')}
          />
        ) : mainView === 'vault' ? (
          <>
            {/* -- ARCHIVE OBJECTS (editorial asymmetric collection) ------------ */}
            <VaultSection
              className="mt-10"
              label={activeCategory ? activeCategory.name : 'All items'}
              folio="01"
              title={activeCategory ? activeCategory.name : 'All items'}
              right={
                <div className="flex items-center gap-2" data-tour="sort">
                  <span className="vault-meta text-ink-soft/35">
                    {vault.selectedItems.length} {vault.selectedItems.length === 1 ? 'item' : 'items'}
                  </span>
                  <SortMenu value={itemSortKey} options={ITEM_SORT_OPTIONS} onChange={setItemSortKey} />
                </div>
              }
            >
              <ArchiveObjects
                items={sortItems(vault.selectedItems, itemSortKey)}
                categories={vault.categories}
                showCategory={!vault.selectedCategoryId}
                onOpen={(item) => handleOpenItem(item.id)}
                onToggle={(item) => void vault.toggleItem(item)}
                onDelete={(item) => void handleDeleteItem(item)}
                onToggleFavorite={handleToggleFavorite}
              />
            </VaultSection>
 
            {/* -- ARCHIVE DIRECTORY (numbered index) --------------------------- */}
            <VaultSection
              label="Categories"
              folio="02"
              title="Categories"
              right={
                <span className="vault-meta text-ink-soft/35">
                  {vault.loadingData && vault.categories.length === 0 ? 'Syncing…' : `${vault.categories.length} categories`}
                </span>
              }
            >
              {vault.loadingData && vault.categories.length === 0 ? (
                <div className="space-y-0 pt-1" aria-hidden="true">
                  {[0, 1, 2].map((key) => (
                    <div
                      key={key}
                      className="h-12 animate-pulse border-b border-ink/[0.06]"
                      style={{ opacity: 1 - key * 0.25 }}
                    />
                  ))}
                </div>
              ) : (
                <CategoryIndex
                  categories={vault.categories}
                  selectedCategoryId={vault.selectedCategoryId}
                  itemCountByCategory={vault.itemCountByCategory}
                  onSelect={vault.setSelectedCategoryId}
                  onDelete={(id) => void vault.deleteCategory(id)}
                  onAdd={(input) => void vault.addCategory(input)}
                  onEdit={(category) => handleOpenCategoryEditor(category.id)}
                  onSelectTrash={() => goToSection('trash')}
                  trashCount={
                    vault.trashedItems.length +
                    vault.trashedNotes.length +
                    docs.trashedDocuments.length
                  }
                />
              )}
            </VaultSection>
          </>
        ) : mainView === 'favorites' ? (
          <VaultSection
            className="mt-10"
            label="Favorites"
            folio="01"
            title="Favorites"
            right={<SortMenu value={itemSortKey} options={ITEM_SORT_OPTIONS} onChange={setItemSortKey} />}
          >
            <div className="space-y-10">
              <section aria-labelledby="favorite-items-heading">
                <h3 id="favorite-items-heading" className="vault-group-title mb-3 text-ink">Items</h3>
                <ArchiveObjects
                  items={sortItems(vault.items.filter(isFavorite), itemSortKey)}
                  categories={vault.categories}
                  showCategory
                  emptyTitle="No favorites yet"
                  emptyDescription="Mark an item as a favorite to keep it close at hand."
                  onOpen={(item) => handleOpenItem(item.id)}
                  onToggle={(item) => void vault.toggleItem(item)}
                  onDelete={(item) => void handleDeleteItem(item)}
                  onToggleFavorite={handleToggleFavorite}
                />
              </section>
              <section aria-labelledby="favorite-notes-heading">
                <h3 id="favorite-notes-heading" className="vault-group-title mb-3 text-ink">Notes</h3>
                {vault.notes.filter((note) => note.is_favorite).length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                    {vault.notes.filter((note) => note.is_favorite).map((note, index) => (
                      <NoteCard key={note.id} note={note} index={index} onClick={() => handleOpenNote(note.id)} onDelete={() => void handleDeleteNote(note.id)} onToggleFavorite={() => handleToggleNoteFavorite(note)} />
                    ))}
                  </div>
                ) : <p className="vault-body-secondary text-ink-soft/70">No favorite notes.</p>}
              </section>
              <section aria-labelledby="favorite-documents-heading">
                <h3 id="favorite-documents-heading" className="vault-group-title mb-3 text-ink">Documents</h3>
                {docs.documents.filter((doc) => doc.is_favorite).length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                    {docs.documents.filter((doc) => doc.is_favorite).map((doc, index) => (
                      <DocumentCard key={doc.id} doc={doc} index={index} onClick={() => handleOpenDoc(doc)} onDelete={() => void handleDeleteDocument(doc)} onToggleFavorite={() => handleToggleDocumentFavorite(doc)} />
                    ))}
                  </div>
                ) : <p className="vault-body-secondary text-ink-soft/70">No favorite documents.</p>}
              </section>
              <section aria-labelledby="favorite-reminders-heading">
                <h3 id="favorite-reminders-heading" className="vault-group-title mb-3 text-ink">Reminders</h3>
                {vault.reminders.filter((reminder) => reminder.is_favorite).length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                    {vault.reminders.filter((reminder) => reminder.is_favorite).map((reminder, index) => (
                      <ReminderCard
                        key={reminder.id}
                        reminder={reminder}
                        index={index}
                        isDone={isCompletedToday(reminder, vault.dailyCompletions)}
                        note={reminder.note_id ? vault.notes.find((n) => n.id === reminder.note_id) : undefined}
                        checklistItem={
                          reminder.note_id && reminder.checklist_item_id
                            ? vault.notes.find((n) => n.id === reminder.note_id)?.checklist?.find((i) => i.id === reminder.checklist_item_id)
                            : undefined
                        }
                        onOpenNote={handleOpenNote}
                        onEdit={handleEditReminder}
                        onDelete={handleRemoveReminder}
                        onToggleFavorite={handleToggleReminderFavorite}
                        onToggleComplete={(r) => void vault.toggleDailyCompletion(r)}
                      />
                    ))}
                  </div>
                ) : <p className="vault-body-secondary text-ink-soft/70">No favorite reminders.</p>}
              </section>
            </div>
          </VaultSection>
        ) : mainView === 'reminders' ? (
          <RemindersPanel
            reminders={vault.reminders}
            dailyCompletions={vault.dailyCompletions}
            notes={vault.notes}
            onOpenNote={handleOpenNote}
            onEditReminder={handleEditReminder}
            onRemoveReminder={handleRemoveReminder}
            onToggleReminderFavorite={handleToggleReminderFavorite}
            onToggleDailyCompletion={(reminder) => void vault.toggleDailyCompletion(reminder)}
            onEnableNotifications={handleEnableNotifications}
          />
        ) : mainView === 'trash' ? (
          <TrashPanel
            items={vault.trashedItems}
            notes={vault.trashedNotes}
            documents={docs.trashedDocuments}
            categories={vault.categories}
            onRestoreItem={(item) => void vault.restoreItem(item)}
            onPurgeItem={(item) =>
              handleRequestPurge({ kind: 'item', id: item.id, name: item.title })
            }
            onRestoreNote={(note) => void vault.restoreNote(note)}
            onPurgeNote={(note) =>
              handleRequestPurge({
                kind: 'note',
                id: note.id,
                name: note.title.trim() || 'Untitled note',
              })
            }
            onRestoreDoc={(doc) => void docs.restoreDocument(doc)}
            onPurgeDoc={(doc) =>
              handleRequestPurge({ kind: 'document', id: doc.id, name: doc.name })
            }
          />
        ) : mainView === 'notes' ? (
          <Suspense fallback={<VaultSkeleton className="mt-10" aria-label="Loading notes" />}>
            <NotesPanel
              notes={vault.notes}
              onOpenNote={handleOpenNote}
              onDeleteNote={(id) => void handleDeleteNote(id)}
              onToggleFavorite={handleToggleNoteFavorite}
            />
          </Suspense>
        ) : mainView === 'nearby' ? (
          <Suspense fallback={<VaultSkeleton className="mt-10" aria-label="Loading nearby vault" />}>
            <NearbyPanel
              items={vault.items}
              categories={vault.categories}
              onOpenItem={(itemId, branchId) => handleOpenItem(itemId, branchId)}
              onRefreshItems={vault.refreshVault}
              onItemUpdated={vault.updateItemInState}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<VaultSkeleton className="mt-10" aria-label="Loading documents" />}>
            <DocumentsPanel
              documents={docs.documents}
              loading={docs.loading}
              message={docs.message}
              onOpenDoc={handleOpenDoc}
              onDelete={handleDeleteDocument}
              onDismissMessage={() => docs.setMessage('')}
              onToggleFavorite={handleToggleDocumentFavorite}
            />
          </Suspense>
        )}
      </AuthenticatedPublication>
 
      <FloatingNav
        categories={vault.categories}
        selectedCategoryId={vault.selectedCategoryId}
        onSelect={(id) => {
          goToSection('vault')
          vault.setSelectedCategoryId(id)
        }}
        notesActive={mainView === 'notes'}
        onSelectNotes={() => goToSection('notes')}
        docsActive={mainView === 'documents'}
        onSelectDocs={() => goToSection('documents')}
        remindersActive={mainView === 'reminders'}
        onSelectReminders={() => goToSection('reminders')}
        favoritesActive={mainView === 'favorites'}
        onSelectFavorites={() => goToSection('favorites')}
        nearbyActive={mainView === 'nearby'}
        onSelectNearby={() => goToSection('nearby')}
      />
 
      {mainView !== 'trash' ? (
        <CaptureFab
          categories={vault.categories}
          defaultCategoryId={vault.selectedCategoryId}
          quickAdd={quickAdd}
          onSubmit={(input) => void vault.addItem(input)}
          initialPhotoFile={sharedPhoto}
          openToken={sharedPhotoToken}
          onQuickAddNote={handleQuickAddNote}
          onQuickAddDocument={handleQuickAddDocument}
          onQuickAddReminder={handleQuickAddReminder}
          existingItems={vault.items}
          trashedItems={vault.trashedItems}
          onViewExistingItem={(id) => handleOpenItem(id)}
          onRestoreExistingItem={vault.restoreItem}
        />
      ) : null}
 
      <Suspense fallback={null}>
        <DocumentUploader
          open={docUploadOpen}
          uploading={docs.uploading}
          onClose={handleDismissOverlay}
          onUpload={async (file, name, category) => {
            const result = await docs.addDocument(file, name, category)
            if (result) {
              handleDismissOverlay()
            }
          }}
        />
      </Suspense>
 
      <ConfirmDialog
        open={!!purgeTarget}
        title="Delete forever?"
        message={
          purgeTarget ? (
            <>
              <span className="font-semibold text-ink">{purgeTarget.name}</span> will be
              permanently removed from Raj&apos;s Vault — its record and (if any) its private
              storage file. This cannot be undone.
            </>
          ) : (
            ''
          )
        }
        confirmLabel="Delete forever"
        busy={purgeBusy}
        busyLabel="Deleting…"
        onCancel={() => {
          if (!purgeBusy) {
            handleDismissOverlay()
          }
        }}
        onConfirm={() =>
          void (async () => {
            setPurgeBusy(true)
            const ok = await handlePurgeTarget()
            setPurgeBusy(false)
            if (ok) {
              handleDismissOverlay()
            }
          })()
        }
      />
 
      <Suspense fallback={null}>
        <ItemDetailOverlay
          item={openItem}
          categories={vault.categories}
          category={vault.categories.find((category) => category.id === openItem?.category_id)}
          highlightedBranchId={highlightedBranchId}
          onClose={handleDismissOverlay}
          onToggle={(item) => void vault.toggleItem(item)}
          onToggleFavorite={handleToggleFavorite}
          onDelete={handleDeleteItemById}
          onUpdate={async (itemId, input) => (await vault.updateItem(itemId, input)) === true}
          onItemResolved={vault.updateItemInState}
        />
 
        <CategoryEditor
          key={editingCategoryId ?? 'none'}
          category={editingCategory}
          onClose={handleDismissOverlay}
          onSave={(id, name, icon, color, fields) =>
            void vault.updateCategory(id, name, icon, color, fields)
          }
        />
 
        <NoteDetailOverlay
          note={openNote}
          onClose={handleDismissOverlay}
          onDelete={() => (openNote ? handleDeleteNote(openNote.id) : Promise.resolve(false))}
          onUpdate={async (patch) => openNote ? (await vault.updateNote(openNote.id, patch)) === true : false}
          registerCloseHandler={(handler) => {
            noteCloseHandlerRef.current = handler
          }}
          reminders={vault.reminders}
          dailyCompletions={vault.dailyCompletions}
          onUpsertReminder={handleUpsertReminder}
          onRemoveReminder={handleRemoveReminder}
          onToggleDailyCompletion={(reminder) => void vault.toggleDailyCompletion(reminder)}
          onEnableNotifications={handleEnableNotifications}
          onDisableNotifications={handleDisableNotifications}
        />
 
        <DocumentViewer
          doc={openDoc}
          onClose={handleDismissOverlay}
          onDelete={handleDeleteDocument}
          onUpdate={docs.updateDocument}
          onToggleFavorite={handleToggleDocumentFavorite}
        />
 
        <AccountPanel
          open={accountPanelOpen}
          onClose={handleDismissOverlay}
          session={vault.session}
          preview={devPreview}
          onUpdateDisplayName={vault.updateDisplayName}
          onResetPassword={vault.resetPassword}
          onSignOut={handleSignOut}
          onReplayTour={onboardingTour.restart}
        />

        <ReminderEditorDialog
          open={reminderEditorOpen}
          reminder={activeEditingReminder}
          onClose={handleDismissOverlay}
          onSave={handleSaveReminderFromDialog}
          onDelete={(id) => {
            handleRemoveReminder(id)
            handleDismissOverlay()
          }}
        />
      </Suspense>
 
      <OnboardingTour active={onboardingTour.active} onFinish={onboardingTour.finish} />
    </AuthenticatedShell>
  );
}
