import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { Share } from '@capacitor/share'
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { motion, Reorder, useDragControls } from 'motion/react'
import { AlertCircle, Bell, BellOff, Check, Clock, Copy, GripVertical, Loader2, Plus, Share2, Trash2 } from 'lucide-react'
import type { ChecklistItem, ChecklistReminder, DailyChecklistCompletion, Note, Weekday } from '../types/app'
import { createSharedNote } from '../lib/share'
import { copyTextToClipboard } from '../lib/clipboard'
import { formatNoteForClipboard } from '../lib/quickActions'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import { ShareStatusPanel } from './ShareStatusPanel'
import { FavoriteButton } from './ui/FavoriteButton'
import { MoreActionsMenu, type MoreActionItem } from './ui/MoreActionsMenu'
import { isNoteFavorite } from '../lib/favorites'
import { browserTimezone, formatRecurrenceLabel, formatReminderDate, formatReminderTime, formatWeekdayLabel, isCompletedToday, isValidFireOnDate, noteReminder, reminderForItem, type ReminderRecurrence } from '../lib/reminders'
import { getNotificationStatus, type NotificationStatus } from '../lib/notifications'
import { cn } from '../design/cn'
import { normalizeChecklistOrder, reorderChecklistGroup, sortChecklistItems } from '../lib/checklistOrder'
import { NoteReminderControl } from './notes/NoteReminderControl'
import { ReminderControl } from './notes/ReminderControl'

/** Editorial metadata date — DD MMM (03 SEP), driven by the same recency
 *  timestamp the rest of the Vault uses. Deterministic 3-letter months so the
 *  label always reads "03 SEP" regardless of locale. */
const META_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const NOTE_AUTOSAVE_DELAY_MS = 5000

type NoteDraft = Pick<Note, 'title' | 'body' | 'checklist'>

function sameNoteDraft(left: NoteDraft, right: NoteDraft): boolean {
  return left.title === right.title &&
    left.body === right.body &&
    JSON.stringify(left.checklist) === JSON.stringify(right.checklist)
}

function copyNoteDraft(draft: NoteDraft): NoteDraft {
  return {
    title: draft.title,
    body: draft.body,
    checklist: draft.checklist.map((item) => ({ ...item })),
  }
}

function formatMetaDate(iso: string): string {
  const date = new Date(iso)
  const day = String(date.getDate()).padStart(2, '0')
  return `${day} ${META_MONTHS[date.getMonth()]}`
}

export function NoteEditor({
  note,
  onDelete,
  onUpdate,
  onClose,
  reminders,
  dailyCompletions,
  onUpsertReminder,
  onRemoveReminder,
  onToggleDailyCompletion,
  onEnableNotifications,
  onDisableNotifications,
  registerCloseHandler,
}: {
  note: Note
  onDelete: () => Promise<boolean>
  onUpdate: (patch: Partial<Pick<Note, 'title' | 'body' | 'checklist' | 'is_favorite'>>) => Promise<boolean>
  onClose: () => void | Promise<void>
  reminders: ChecklistReminder[]
  dailyCompletions: DailyChecklistCompletion[]
  onUpsertReminder: (input: { checklistItemId?: string | null; localTime: string; enabled: boolean; recurrence?: ReminderRecurrence; dayOfWeek?: Weekday | null; weekdays?: Weekday[] | null; fireOnDate?: string | null; timezone?: string }) => void
  onRemoveReminder: (reminderId: string) => void
  onToggleDailyCompletion: (reminder: ChecklistReminder) => void
  onEnableNotifications: () => Promise<{ message?: string }>
  onDisableNotifications: () => Promise<{ message?: string }>
  /** Lets the surrounding overlay ask the editor how to close. A handler returns
   *  `true` when it has handled the close itself (e.g. deleting an empty note). */
  registerCloseHandler?: (handler: (() => Promise<boolean>) | null) => void
}) {
  const savedDraftRef = useRef<NoteDraft>({
    title: note.title,
    body: note.body,
    checklist: note.checklist,
  })
  const [title, setTitle] = useState(note.title)
  const [body, setBody] = useState(note.body)
  const [checklist, setChecklist] = useState<ChecklistItem[]>(note.checklist)
  const [newItemText, setNewItemText] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const openedFor = useRef(note.id)
  const draftRef = useRef<NoteDraft>({ title, body, checklist })
  const onUpdateRef = useRef(onUpdate)
  const savePromiseRef = useRef<Promise<boolean> | null>(null)
  const flushRequestedRef = useRef(false)
  const mountedRef = useRef(true)
  const deletingRef = useRef(false)
  draftRef.current = { title, body, checklist }
  onUpdateRef.current = onUpdate
  const reducedMotion = usePrefersReducedMotion()
  const [shareState, setShareState] = useState<'idle' | 'sharing' | 'done' | 'error'>('idle')
  const [shareUrl, setShareUrl] = useState('')
  const [shareError, setShareError] = useState('')
  const [notificationMessage, setNotificationMessage] = useState('')
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus | null>(null)
  const [notificationBusy, setNotificationBusy] = useState(false)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [reorderMode, setReorderMode] = useState(false)
  const moreActionsRef = useRef<HTMLButtonElement | null>(null) as MutableRefObject<HTMLButtonElement | null>
  const reminderAnchorRef = useRef<HTMLButtonElement | null>(null) as MutableRefObject<HTMLButtonElement | null>
  const reminderChipMounted = useRef(false)
  const setMoreActionsNode = useCallback((node: HTMLButtonElement | null) => {
    moreActionsRef.current = node
    if (!reminderChipMounted.current) reminderAnchorRef.current = node
  }, [])
  const setReminderChipNode = useCallback((node: HTMLButtonElement | null) => {
    reminderChipMounted.current = node !== null
    reminderAnchorRef.current = node ?? moreActionsRef.current
  }, [])

  const currentNoteReminder = noteReminder(reminders, note.id)
  const isReminderDoneToday = Boolean(
    currentNoteReminder?.enabled && isCompletedToday(currentNoteReminder, dailyCompletions),
  )
  const metaDate = formatMetaDate(note.updated_at || note.created_at)
  const displayedChecklist = sortChecklistItems(checklist)
  const displayedCompletedChecklist = displayedChecklist.filter((item) => item.done)
  const displayedIncompleteChecklist = displayedChecklist.filter((item) => !item.done)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (savePromiseRef.current) {
      flushRequestedRef.current = true
      return savePromiseRef.current
    }

    flushRequestedRef.current = true
    const request = (async () => {
      while (flushRequestedRef.current) {
        flushRequestedRef.current = false
        const snapshot = copyNoteDraft(draftRef.current)
        if (sameNoteDraft(snapshot, savedDraftRef.current)) continue
        if (mountedRef.current) {
          setSaving(true)
          setSaveError('')
        }

        try {
          const persisted = await onUpdateRef.current(snapshot)
          if (!persisted) {
            throw new Error('Vault did not confirm the note was saved. Your changes are still here; retry the save.')
          }
          savedDraftRef.current = snapshot
        } catch (error) {
          flushRequestedRef.current = false
          if (mountedRef.current) {
            setSaveError(error instanceof Error ? error.message : 'The note could not be saved. Your changes are still here; retry the save.')
          }
          return false
        }

        if (!sameNoteDraft(snapshot, draftRef.current) && flushRequestedRef.current) {
          continue
        }
      }
      return true
    })()
    savePromiseRef.current = request

    try {
      return await request
    } finally {
      if (savePromiseRef.current === request) savePromiseRef.current = null
      if (mountedRef.current) setSaving(false)
    }
  }, [])

  useEffect(() => {
    void getNotificationStatus().then(setNotificationStatus)
  }, [])

  // Swapping notes resets editor state
  if (openedFor.current !== note.id) {
    openedFor.current = note.id
    setTitle(note.title)
    setBody(note.body)
    setChecklist(note.checklist)
    savedDraftRef.current = { title: note.title, body: note.body, checklist: note.checklist }
    draftRef.current = savedDraftRef.current
    setSaveError('')
    setShareState('idle')
    setShareUrl('')
    setShareError('')
    setReminderOpen(false)
    setReorderMode(false)
  }

  useEffect(() => {
    const handleCloseRequest = async () => {
      if (deletingRef.current) return true
      if (!title.trim() && !body.trim() && checklist.length === 0) {
        setSaving(true)
        setSaveError('')
        try {
          const deleted = await onDelete()
          if (!deleted) {
            setSaveError('The empty note could not be deleted. It remains open so you can retry.')
            return false
          }
          deletingRef.current = true
          return true
        } catch (error) {
          setSaveError(error instanceof Error ? error.message : 'The empty note could not be deleted. It remains open so you can retry.')
          return false
        } finally {
          if (mountedRef.current) setSaving(false)
        }
      }
      return saveNow()
    }
    registerCloseHandler?.(handleCloseRequest)
    return () => registerCloseHandler?.(null)
  }, [registerCloseHandler, title, body, checklist, onDelete, saveNow])

  useEffect(() => {
    const draft = { title, body, checklist }
    if (sameNoteDraft(draft, savedDraftRef.current)) return
    const timeout = setTimeout(() => void saveNow(), NOTE_AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timeout)
  }, [title, body, checklist, saveNow])

  useEffect(() => {
    const flushIfBackgrounded = () => {
      if (document.visibilityState === 'hidden') void saveNow()
    }
    document.addEventListener('visibilitychange', flushIfBackgrounded)
    let active = true
    let listener: { remove: () => Promise<void> } | undefined
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) void saveNow()
    }).then((registeredListener) => {
      if (active) listener = registeredListener
      else void registeredListener.remove()
    }).catch((error: unknown) => {
      if (active && mountedRef.current) {
        setSaveError(`Background save notifications could not be registered: ${error instanceof Error ? error.message : 'Unknown error.'}`)
      }
    })
    return () => {
      active = false
      document.removeEventListener('visibilitychange', flushIfBackgrounded)
      if (listener) void listener.remove()
    }
  }, [saveNow])

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (sameNoteDraft(draftRef.current, savedDraftRef.current) && !saving) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [saving, title, body, checklist])

  const addChecklistItem = () => {
    const text = newItemText.trim()
    if (!text) return
    setChecklist((current) => {
      const ordered = normalizeChecklistOrder(current)
      const nextOrder = ordered.reduce(
        (maximum, item) => Math.max(maximum, item.original_order ?? -1),
        -1,
      ) + 1
      return [...ordered, { id: crypto.randomUUID(), text, done: false, original_order: nextOrder, completed_at: null }]
    })
    setNewItemText('')
  }

  const updateChecklistItemText = (itemId: string, text: string) => {
    setChecklist((current) =>
      current.map((item) => (item.id === itemId ? { ...item, text } : item)),
    )
  }

  const toggleChecklistItem = (itemId: string) => {
    setChecklist((current) => {
      const normalized = normalizeChecklistOrder(current)
      const target = normalized.find((item) => item.id === itemId)
      if (!target) return normalized
      const completing = !target.done
      const maximumCompletedOrder = normalized
        .filter((item) => item.done && item.id !== itemId)
        .reduce((maximum, item) => Math.max(maximum, item.completed_order ?? -1), -1)
      return normalized.map((item) =>
        item.id === itemId
          ? {
              ...item,
              done: completing,
              completed_at: completing ? new Date().toISOString() : null,
              ...(completing
                ? { completed_order: maximumCompletedOrder + 1 }
                : { completed_order: undefined }),
            }
          : item,
      )
    })
  }

  const removeChecklistItem = (itemId: string) => {
    setChecklist((current) => current.filter((item) => item.id !== itemId))
    // Don't leave an orphan daily reminder for a checklist item that no longer exists.
    const reminder = reminderForItem(reminders, note.id, itemId)
    if (reminder) onRemoveReminder(reminder.id)
  }

  const handleManualSave = async () => {
    await saveNow()
  }

  const handleDelete = async () => {
    setSaveError('')
    try {
      const deleted = await onDelete()
      if (!deleted) {
        setSaveError('The note could not be deleted. It remains open so you can retry.')
        return
      }
      deletingRef.current = true
      await onClose()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'The note could not be deleted. It remains open so you can retry.')
    }
  }

  const handleCopyNote = async () => {
    const text = formatNoteForClipboard({ title, body, checklist })
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        try {
          document.execCommand('copy')
        } finally {
          document.body.removeChild(textarea)
        }
      }
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable — stay quiet.
    }
  }

  const toggleNotifications = () => {
    if (notificationBusy) return
    setNotificationBusy(true)
    const enabling = notificationStatus?.kind !== 'enabled'
    const action = enabling ? onEnableNotifications() : onDisableNotifications()
    void action
      .then((result) => setNotificationMessage(result.message ?? (enabling ? '' : 'Notifications disabled.')))
      .finally(() => {
        setNotificationBusy(false)
        void getNotificationStatus().then(setNotificationStatus)
      })
  }

  const handleShare = async () => {
    if (shareState === 'sharing') return
    setShareState('sharing')
    setShareError('')
    try {
      const { url } = await createSharedNote({ ...note, title, body, checklist })
      setShareUrl(url)
      if (Capacitor.isNativePlatform()) {
        try {
          await Share.share({ title: title || note.title, text: `Check this out on Raj's Vault`, url })
        } catch {
          setShareError('The native share sheet could not be opened. You can copy the link below.')
        }
      } else if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: title || note.title, text: `Check this out on Raj's Vault`, url })
        } catch {
          setShareError('Sharing was cancelled or unavailable. The link remains available to copy below.')
        }
      }
      setShareState('idle')
    } catch (err) {
      setShareState('error')
      setShareUrl('')
      setShareError(err instanceof Error ? err.message : 'Unknown error.')
    }
  }

  const handleCopyShareUrl = async () => {
    const copied = await copyTextToClipboard(shareUrl)
    if (copied) {
      setShareState('done')
      window.setTimeout(() => setShareState('idle'), 3000)
    }
    return copied
  }

  // An exact-date "Once" reminder spells its date out in the label, so the chosen
  // day is visible without opening the dialog.
  const onceDate = currentNoteReminder?.recurrence === 'once' && isValidFireOnDate(currentNoteReminder.fire_on_date)
    ? formatReminderDate(currentNoteReminder.fire_on_date)
    : null
  const reminderTrailing = currentNoteReminder?.enabled
    ? isReminderDoneToday
      ? `Done today · ${formatReminderTime(currentNoteReminder.local_time)}`
      : onceDate
        ? `Once · ${onceDate} · ${formatReminderTime(currentNoteReminder.local_time)}`
        : `${formatRecurrenceLabel(currentNoteReminder.recurrence)} · ${formatReminderTime(currentNoteReminder.local_time)}`
    : undefined
  const reminderTime = currentNoteReminder?.enabled ? formatReminderTime(currentNoteReminder.local_time) : undefined
  const reminderChipLabel = currentNoteReminder?.enabled
    ? isReminderDoneToday
      ? `Done today · ${reminderTime}`
      : onceDate
        ? `Once on ${onceDate} at ${reminderTime}`
        : `${formatRecurrenceLabel(currentNoteReminder.recurrence)} reminder at ${reminderTime}`
    : 'Set reminder'

  // Compact inline recurrence metadata shown inside the header chip:
  // e.g. "12:01 AM · DAILY", "12:01 AM · 28 SEP", "12:01 AM · MON"
  const reminderChipMeta = currentNoteReminder?.enabled
    ? isReminderDoneToday
      ? null // done state handled by icon
      : onceDate
        ? onceDate.toUpperCase()
        : currentNoteReminder.recurrence === 'weekly' && currentNoteReminder.day_of_week
          ? formatWeekdayLabel(currentNoteReminder.day_of_week).slice(0, 3).toUpperCase()
          : formatRecurrenceLabel(currentNoteReminder.recurrence).toUpperCase()
    : null

  const notificationsItem: MoreActionItem = (() => {
    switch (notificationStatus?.kind) {
      case 'enabled':
        return {
          id: 'notifications',
          label: 'Disable notifications',
          icon: BellOff,
          disabled: notificationBusy,
          onSelect: toggleNotifications,
        }
      case 'denied':
        return {
          id: 'notifications',
          label: 'Notifications blocked',
          icon: Bell,
          disabled: true,
          title: notificationStatus.message,
          onSelect: () => {},
        }
      case 'unsupported':
        return {
          id: 'notifications',
          label: 'Push not supported',
          icon: Bell,
          disabled: true,
          title: notificationStatus.message,
          onSelect: () => {},
        }
      default:
        return {
          id: 'notifications',
          label: 'Enable notifications',
          icon: Bell,
          disabled: notificationBusy,
          onSelect: toggleNotifications,
        }
    }
  })()

  const moreItems: MoreActionItem[] = [
    { id: 'save', label: 'Save', icon: Check, disabled: saving, onSelect: () => void handleManualSave() },
    { id: 'share', label: 'Share', icon: Share2, onSelect: () => void handleShare() },
    { id: 'reminder', label: 'Reminder', icon: Clock, trailing: reminderTrailing, onSelect: () => setReminderOpen(true) },
    notificationsItem,
    { id: 'copy', label: copied ? 'Copied' : 'Copy', icon: copied ? Check : Copy, onSelect: () => void handleCopyNote() },
    { id: 'delete', label: 'Delete', icon: Trash2, disabled: saving, danger: true, divider: true, onSelect: () => void handleDelete() },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex w-full max-w-full min-w-0 flex-col gap-4"
    >
      {/* Header row — the editable title sits on one line with the quick actions.
          Only favorite and  ⋯  stay visible; an active reminder surfaces its own
          time chip (◷ 09:25 AM), which doubles as the reminder picker trigger. */}
      <div className="border-b border-ink/15 pb-4">
        <p className="vault-label text-ink-soft">
          Note · {metaDate}
        </p>
        <div className="mt-1.5 flex min-w-0 items-start gap-1.5 sm:gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note title..."
            aria-label="Note title"
            className="vault-section-title min-w-0 flex-1 bg-transparent px-1 py-1.5 text-ink outline-none placeholder:text-ink-soft/50"
          />
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <FavoriteButton
              active={isNoteFavorite(note)}
              label={isNoteFavorite(note) ? 'Remove from favorites' : 'Add to favorites'}
              onToggle={() => void onUpdate({ is_favorite: !isNoteFavorite(note) })}
            />
            {currentNoteReminder?.enabled ? (
              <button
                ref={setReminderChipNode}
                type="button"
                onClick={() => setReminderOpen((prev) => !prev)}
                aria-expanded={reminderOpen}
                aria-haspopup="dialog"
                aria-label={reminderChipLabel}
                title={reminderChipLabel}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 vault-meta transition-colors',
                  isReminderDoneToday
                    ? 'text-emerald-400/80 hover:text-emerald-400'
                    : 'text-accent/70 hover:text-accent',
                )}
              >
                {isReminderDoneToday ? (
                  <Check size={11} className="shrink-0 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  <Clock size={11} className="shrink-0" aria-hidden="true" />
                )}
                <span className="vault-data">{reminderTime}</span>
                {reminderChipMeta ? (
                  <span className="vault-meta opacity-70">
                    &middot;&thinsp;{reminderChipMeta}
                  </span>
                ) : null}
              </button>
            ) : null}
            <MoreActionsMenu triggerRef={setMoreActionsNode} triggerLabel="More actions" items={moreItems} />
          </div>
        </div>

        {saving || saveError || notificationMessage ? (
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {saving ? (
              <span className="vault-label flex items-center gap-1 text-ink-soft">
                <Loader2 size={10} className="animate-spin" /> Saving…
              </span>
            ) : null}
            {saveError ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2" role="alert">
                <p className="vault-meta flex min-w-0 items-start gap-1 text-danger">
                  <AlertCircle size={12} className="mt-0.5 shrink-0" />
                  {saveError}
                </p>
                <button
                  type="button"
                  onClick={() => void handleManualSave()}
                  disabled={saving}
                  className="vault-action underline text-danger disabled:opacity-50"
                >
                  Retry save
                </button>
              </div>
            ) : null}
            {notificationMessage ? (
              <p className="vault-meta min-w-0 text-ink-soft" role="status">{notificationMessage}</p>
            ) : null}
          </div>
        ) : null}

        {/* Reminder popover lives here; its chip trigger is hidden and it anchors to the
            visible time chip (or the ⋯ button while no reminder exists yet). */}
        <NoteReminderControl
          reminder={currentNoteReminder}
          dailyCompletions={dailyCompletions}
          targetTitle={title || note.title}
          open={reminderOpen}
          onOpenChange={setReminderOpen}
          triggerRef={reminderAnchorRef}
          hideTrigger
          onSaveReminder={(localTime, recurrence, dayOfWeek, fireOnDate, weekdays) =>
            onUpsertReminder({
              checklistItemId: null,
              localTime,
              enabled: true,
              recurrence,
              dayOfWeek,
              fireOnDate,
              weekdays,
              timezone: browserTimezone(),
            })
          }
          onRemoveReminder={() => {
            if (currentNoteReminder) onRemoveReminder(currentNoteReminder.id)
          }}
          onToggleDailyCompletion={onToggleDailyCompletion}
        />
      </div>

      <ShareStatusPanel
        state={shareState}
        url={shareUrl}
        error={shareError}
        onCopy={handleCopyShareUrl}
      />

      {/* Note Body — editorial writing surface */}
      <div>
        <label className="vault-label text-ink-soft">
          Content
        </label>
        <div className="mt-1.5 border-b border-dashed border-ink/15" aria-hidden="true" />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write anything down (ideas, markdown, reminders, lists)..."
          rows={6}
          className="vault-body mt-3 w-full min-w-0 resize-y bg-transparent text-ink outline-none placeholder:text-ink-soft/50"
        />
      </div>

      {/* Checklist Section */}
      <div className="rounded border border-ink/15 p-3.5 bg-ink/5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="vault-label text-ink-soft">
            Checklist ({checklist.filter((i) => i.done).length}/{checklist.length})
          </p>
          {checklist.length > 1 ? (
            <button
              type="button"
              onClick={() => setReorderMode((mode) => !mode)}
              aria-pressed={reorderMode}
              className="vault-action inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink"
            >
              {reorderMode ? (
                <Check size={11} className="shrink-0 stroke-[2.5]" aria-hidden="true" />
              ) : (
                <GripVertical size={11} className="shrink-0" aria-hidden="true" />
              )}
              {reorderMode ? 'Done' : 'Reorder'}
            </button>
          ) : null}
        </div>

        <div className="mt-3 flex min-w-0 flex-col gap-2">
          <div className="flex min-w-0 flex-col gap-2">
            <Reorder.Group
              axis="y"
              values={displayedCompletedChecklist}
              onReorder={(next) => setChecklist((current) =>
                reorderChecklistGroup(current, next, 'completed'),
              )}
              className="flex min-w-0 flex-col gap-2"
            >
            {displayedCompletedChecklist.map((item) => (
              <ChecklistRow
                key={item.id}
                item={item}
                reducedMotion={reducedMotion}
                reorderMode={reorderMode && checklist.length > 1}
                itemReminder={reminderForItem(reminders, note.id, item.id)}
                dailyCompletions={dailyCompletions}
                onToggle={() => toggleChecklistItem(item.id)}
                onTextChange={(text) => updateChecklistItemText(item.id, text)}
                onRemove={() => removeChecklistItem(item.id)}
                onSetItemReminder={(localTime, recurrence, dayOfWeek, fireOnDate, weekdays) =>
                  onUpsertReminder({
                    checklistItemId: item.id,
                    localTime,
                    enabled: true,
                    recurrence,
                    dayOfWeek,
                    fireOnDate,
                    weekdays,
                    timezone: reminderForItem(reminders, note.id, item.id)?.timezone ?? browserTimezone(),
                  })
                }
                onRemoveItemReminder={() => {
                  const r = reminderForItem(reminders, note.id, item.id)
                  if (r) onRemoveReminder(r.id)
                }}
                onToggleDailyCompletion={onToggleDailyCompletion}
              />
            ))}
            </Reorder.Group>
            <Reorder.Group
              axis="y"
              values={displayedIncompleteChecklist}
              onReorder={(next) => setChecklist((current) =>
                reorderChecklistGroup(current, next, 'incomplete'),
              )}
              className="flex min-w-0 flex-col gap-2"
            >
            {displayedIncompleteChecklist.map((item) => (
              <ChecklistRow
                key={item.id}
                item={item}
                reducedMotion={reducedMotion}
                reorderMode={reorderMode && checklist.length > 1}
                itemReminder={reminderForItem(reminders, note.id, item.id)}
                dailyCompletions={dailyCompletions}
                onToggle={() => toggleChecklistItem(item.id)}
                onTextChange={(text) => updateChecklistItemText(item.id, text)}
                onRemove={() => removeChecklistItem(item.id)}
                onSetItemReminder={(localTime, recurrence, dayOfWeek, fireOnDate, weekdays) =>
                  onUpsertReminder({
                    checklistItemId: item.id,
                    localTime,
                    enabled: true,
                    recurrence,
                    dayOfWeek,
                    fireOnDate,
                    weekdays,
                    timezone: reminderForItem(reminders, note.id, item.id)?.timezone ?? browserTimezone(),
                  })
                }
                onRemoveItemReminder={() => {
                  const r = reminderForItem(reminders, note.id, item.id)
                  if (r) onRemoveReminder(r.id)
                }}
                onToggleDailyCompletion={onToggleDailyCompletion}
              />
            ))}
            </Reorder.Group>
          </div>
        </div>

        <div className="mt-3 flex min-w-0 gap-2">
          <input
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addChecklistItem()
              }
            }}
            placeholder="Add new task or list item..."
            className="vault-input min-w-0 flex-1 rounded-none px-3 py-2 text-base text-ink"
          />
          <button
            type="button"
            onClick={addChecklistItem}
            className="vault-btn-solid vault-action flex shrink-0 items-center gap-1 rounded-full px-3.5 py-2 text-xs"
          >
            <Plus size={13} /> Add
          </button>
        </div>
      </div>
    </motion.div>
  )
}

/** One checklist row. Normal mode keeps it minimal — checkbox, task text, a subtle
 *  reminder indicator (when one exists) and a ⋯ menu. Reminder editing and deletion
 *  live in the ⋯ menu. The drag handle appears only during Reorder mode. */
function ChecklistRow({
  item,
  reducedMotion,
  itemReminder,
  dailyCompletions,
  reorderMode,
  onToggle,
  onTextChange,
  onRemove,
  onSetItemReminder,
  onRemoveItemReminder,
  onToggleDailyCompletion,
}: {
  item: ChecklistItem
  reducedMotion: boolean
  itemReminder?: ChecklistReminder
  dailyCompletions: DailyChecklistCompletion[]
  reorderMode: boolean
  onToggle: () => void
  onTextChange: (text: string) => void
  onRemove: () => void
  onSetItemReminder: (localTime: string, recurrence?: ReminderRecurrence, dayOfWeek?: Weekday | null, fireOnDate?: string | null, weekdays?: Weekday[] | null) => void
  onRemoveItemReminder: () => void
  onToggleDailyCompletion: (reminder: ChecklistReminder) => void
}) {
  const controls = useDragControls()
  const [reminderOpen, setReminderOpen] = useState(false)
  const moreButtonRef = useRef<HTMLButtonElement | null>(null)

  const isDoneToday = Boolean(itemReminder?.enabled && isCompletedToday(itemReminder, dailyCompletions))
  const itemOnceDate = itemReminder?.recurrence === 'once' && isValidFireOnDate(itemReminder.fire_on_date)
    ? formatReminderDate(itemReminder.fire_on_date)
    : null
  const reminderLabel = itemReminder?.enabled
    ? isDoneToday
      ? `Done today · ${formatReminderTime(itemReminder.local_time)}`
      : itemOnceDate
        ? `Once on ${itemOnceDate} at ${formatReminderTime(itemReminder.local_time)}`
        : `${formatRecurrenceLabel(itemReminder.recurrence)} reminder at ${formatReminderTime(itemReminder.local_time)}`
    : 'Set item reminder'

  const moreItems: MoreActionItem[] = [
    {
      id: 'reminder',
      label: itemReminder?.enabled ? 'Edit reminder' : 'Set reminder',
      icon: Bell,
      onSelect: () => setReminderOpen(true),
    },
    { id: 'delete', label: 'Delete', icon: Trash2, danger: true, divider: true, onSelect: onRemove },
  ]

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      layout={reducedMotion ? undefined : true}
      transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}
      className="vault-input flex w-full min-w-0 max-w-full items-center gap-2 overflow-visible rounded-none px-2 py-1 bg-cloud/50"
    >
      {reorderMode ? (
        <button
          type="button"
          onPointerDown={(event) => controls.start(event)}
          className="flex h-10 w-10 shrink-0 cursor-grab touch-none items-center justify-center rounded text-ink-soft/50 hover:bg-ink/5 hover:text-ink active:cursor-grabbing"
          aria-label="Drag to reorder"
        >
          <GripVertical size={15} />
        </button>
      ) : null}
      <label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center">
        <input
          type="checkbox"
          checked={item.done}
          onChange={onToggle}
          aria-label={`Mark "${item.text}" as done`}
          className="h-4 w-4 shrink-0 accent-ink cursor-pointer"
        />
      </label>
      <input
        value={item.text}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder="Checklist item..."
        className={`vault-body w-full min-w-0 flex-1 border-none bg-transparent outline-none ${
          item.done ? 'text-ink-soft line-through' : 'text-ink'
        }`}
      />
      {!reorderMode ? (
        <span className="flex shrink-0 items-center gap-1.5">
          {itemReminder?.enabled ? (
            <span
              aria-label={reminderLabel}
              title={reminderLabel}
              className={`vault-data inline-flex shrink-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 transition-colors ${
                isDoneToday
                  ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-400'
                  : 'border-accent/20 bg-accent/5 text-accent'
              }`}
            >
              {isDoneToday ? (
                <Check size={10} className="shrink-0 stroke-[2.5]" aria-hidden="true" />
              ) : (
                <Clock size={10} className="shrink-0" aria-hidden="true" />
              )}
              <span>{formatReminderTime(itemReminder.local_time)}</span>
            </span>
          ) : null}
          {item.done ? (
            <span className="vault-label shrink-0 rounded-sm border border-accent px-1  text-accent" aria-hidden="true">
              ✓
            </span>
          ) : null}
          <MoreActionsMenu
            triggerLabel={`More actions for ${item.text.trim() || 'item'}`}
            triggerRef={moreButtonRef}
            items={moreItems}
            align="right"
          />
        </span>
      ) : null}

      <ReminderControl
        reminder={itemReminder}
        dailyCompletions={dailyCompletions}
        targetTitle={item.text}
        targetType="item"
        variant="item-button"
        open={reminderOpen}
        onOpenChange={setReminderOpen}
        triggerRef={moreButtonRef}
        hideTrigger
        onSaveReminder={onSetItemReminder}
        onRemoveReminder={onRemoveItemReminder}
        onToggleDailyCompletion={onToggleDailyCompletion}
      />
    </Reorder.Item>
  )
}
