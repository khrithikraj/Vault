import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Loader2, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { Category, FoodSpotBranch, VaultItem } from '../../types/app'
import { getBranchesWithLegacyAddress, sanitizeBranch, withBranches } from '../../lib/branches'
import { MoreActionsMenu } from '../ui/MoreActionsMenu'
import { VaultButton } from '../ui/VaultButton'
import { VaultInput } from '../ui/VaultInput'
import { ManualCoordinateEditor } from './ManualCoordinateEditor'
import { LocationResolutionControl } from './LocationResolutionControl'

type FoodSpotBranchesProps = {
  item: VaultItem
  category?: Category | null
  onUpdate: (metadata: Record<string, unknown>) => Promise<boolean>
  onItemResolved?: (item: VaultItem) => void
  highlightedBranchId?: string | null
}

export function FoodSpotBranches({ item, category, onUpdate, highlightedBranchId, onItemResolved }: FoodSpotBranchesProps) {
  const [branches, setBranches] = useState<FoodSpotBranch[]>(() => getBranchesWithLegacyAddress(item))
  const [draft, setDraft] = useState<FoodSpotBranch | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const savingRef = useRef(false)

  useEffect(() => {
    setBranches(getBranchesWithLegacyAddress(item))
  }, [item])

  const beginAdd = () => setDraft(sanitizeBranch({ name: '', address: '', mapUrl: '' }))
  const beginEdit = (branch: FoodSpotBranch) => setDraft({ ...branch })
  const persistBranches = async (next: FoodSpotBranch[]) => {
    if (savingRef.current) return false
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    try {
      const persisted = await onUpdate(withBranches(item, next))
      if (!persisted) {
        setSaveError('Branch changes were not saved. Your changes are still available to retry.')
        return false
      }
      setBranches(next)
      return true
    } catch (error) {
      setSaveError(`Branch changes could not be saved: ${error instanceof Error ? error.message : 'Unknown error.'}`)
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const save = async () => {
    if (!draft?.address.trim() || saving) return
    const next = branches.some((branch) => branch.id === draft.id)
      ? branches.map((branch) => (branch.id === draft.id ? sanitizeBranch(draft) : branch))
      : [...branches, sanitizeBranch(draft)]
    if (await persistBranches(next)) setDraft(null)
  }
  const remove = async (branchId: string) => {
    if (saving) return
    const next = branches.filter((branch) => branch.id !== branchId)
    await persistBranches(next)
  }

  return (
    <section aria-labelledby="food-spot-branches-heading" className="mt-4 border border-dashed border-ink/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id="food-spot-branches-heading" className="vault-label text-ink-soft">
          Branches
        </h3>
        <VaultButton type="button" variant="chip" size="sm" icon={Plus} onClick={beginAdd} disabled={saving}>
          Add branch
        </VaultButton>
      </div>
      {saveError ? (
        <p className="vault-meta mt-2 flex items-start gap-1.5 text-danger" role="alert">
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          {saveError}
        </p>
      ) : null}
      {branches.length > 0 ? (
        <ul className="mt-3 grid gap-2">
          {branches.map((branch) => {
            const branchLabel = branch.name.trim() || branch.address || 'branch'
            const isHighlighted = Boolean(highlightedBranchId && branch.id === highlightedBranchId)
            return (
              <li
                key={branch.id}
                className={`border p-2.5 transition-colors ${
                  isHighlighted ? 'border-accent/60 bg-accent/10 ring-1 ring-accent/40' : 'border-ink/10 bg-ink/5'
                }`}
                data-highlighted={isHighlighted ? 'true' : undefined}
              >
                <div className="flex items-start gap-2">
                  <MapPin size={14} className={`mt-0.5 shrink-0 ${isHighlighted ? 'text-accent' : 'text-accent/80'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {branch.name.trim() ? <p className="vault-body-secondary font-semibold text-ink">{branch.name}</p> : null}
                      {isHighlighted ? (
                        <span className="vault-label text-[10px] uppercase font-semibold text-accent">
                          (Nearby match)
                        </span>
                      ) : null}
                    </div>
                    <p className="vault-body-secondary text-ink-soft">{branch.address}</p>
                    {branch.coords ? (
                      <p className="vault-data mt-0.5 text-[11px] text-accent">
                        📍 {branch.coords.lat.toFixed(4)}, {branch.coords.lng.toFixed(4)}
                      </p>
                    ) : null}
                    {branch.mapUrl ? (
                      <a href={branch.mapUrl} target="_blank" rel="noopener noreferrer" className="vault-action mt-0.5 inline-block text-xs text-accent underline">
                        Open map
                      </a>
                    ) : null}
                    {onItemResolved ? (
                      <LocationResolutionControl
                        item={item}
                        category={category}
                        branch={branch}
                        onResolved={onItemResolved}
                      />
                    ) : null}
                  </div>
                  <MoreActionsMenu
                    triggerLabel={`More actions for ${branchLabel}`}
                    items={[
                      { id: 'edit', label: 'Edit branch', icon: Pencil, disabled: saving, onSelect: () => beginEdit(branch) },
                      {
                        id: 'delete',
                        label: 'Delete branch',
                        icon: Trash2,
                        danger: true,
                        divider: true,
                        onSelect: () => remove(branch.id),
                        disabled: saving,
                      },
                    ]}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="vault-body-secondary mt-3 italic text-ink-soft/70">No branches added.</p>
      )}
      {draft ? (
        <div className="mt-3 grid gap-2 border-t border-ink/15 pt-3">
          <VaultInput
            aria-label="Branch name"
            value={draft.name}
            disabled={saving}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="Branch name (optional)"
          />
          <VaultInput
            aria-label="Branch address"
            value={draft.address}
            disabled={saving}
            onChange={(event) => setDraft({ ...draft, address: event.target.value })}
            placeholder="Address"
          />
          <VaultInput
            aria-label="Branch map URL"
            type="url"
            value={draft.mapUrl}
            disabled={saving}
            onChange={(event) => setDraft({ ...draft, mapUrl: event.target.value })}
            placeholder="Map URL (optional)"
          />
          <ManualCoordinateEditor
            coords={draft.coords}
            currentAddress={draft.address}
            defaultMapUrl={draft.mapUrl}
            onChange={(coords) => setDraft({ ...draft, coords })}
            className="rounded-none border-ink/15"
          />
          <div className="flex gap-2">
            <VaultButton type="button" variant="solid" size="sm" onClick={() => void save()} disabled={!draft.address.trim() || saving}>
              {saving ? <Loader2 size={13} className="animate-spin" /> : null}
              {saving ? 'Saving branch…' : 'Save branch'}
            </VaultButton>
            <VaultButton type="button" variant="chip" size="sm" icon={X} onClick={() => setDraft(null)} disabled={saving}>
              Cancel
            </VaultButton>
          </div>
        </div>
      ) : null}
    </section>
  )
}