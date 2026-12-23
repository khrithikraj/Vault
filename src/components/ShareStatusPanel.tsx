import { useEffect, useRef, useState } from 'react'
import { Check, Link as LinkIcon } from 'lucide-react'
import { VaultButton } from './ui/VaultButton'

type ShareStatusPanelProps = {
  state: 'idle' | 'sharing' | 'done' | 'error'
  url: string
  error: string
  onCopy: () => Promise<boolean>
}

export function ShareStatusPanel({ state, url, error, onCopy }: ShareStatusPanelProps) {
  const linkInputRef = useRef<HTMLInputElement>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const [copying, setCopying] = useState(false)

  useEffect(() => {
    setCopyFailed(false)
  }, [url])

  if (!url && state !== 'error') return null

  const handleCopy = async () => {
    if (copying) return
    setCopying(true)
    setCopyFailed(false)
    try {
      const copied = await onCopy()
      if (!copied) {
        setCopyFailed(true)
        linkInputRef.current?.focus()
        linkInputRef.current?.select()
      }
    } catch {
      setCopyFailed(true)
      linkInputRef.current?.focus()
      linkInputRef.current?.select()
    } finally {
      setCopying(false)
    }
  }

  return (
    <div className="mt-3 border border-ink/15 bg-ink/5 px-3 py-2.5" role="status" aria-live="polite">
      {state === 'error' && !url ? (
        <div className="vault-body-secondary text-red-400">
          <p>Couldn't create a share link right now.</p>
          {error ? <p className="mt-1 break-words opacity-90">{error}</p> : null}
        </div>
      ) : (
        <>
          <div className="flex min-w-0 items-center gap-2">
            <LinkIcon size={13} className="shrink-0 text-accent" aria-hidden="true" />
            <input
              ref={linkInputRef}
              type="text"
              readOnly
              value={url}
              aria-label="Share link"
              onFocus={(event) => event.currentTarget.select()}
              className="vault-meta min-w-0 flex-1 rounded border border-ink/15 bg-transparent px-2 py-1 text-ink-soft"
            />
            <VaultButton type="button" variant="chip" size="sm" onClick={() => void handleCopy()} disabled={copying}>
              {copying ? 'Copying…' : 'Copy link'}
            </VaultButton>
          </div>
          {state === 'done' ? (
            <p className="vault-body-secondary mt-2 flex items-center gap-2 font-medium text-ink">
              <Check size={13} className="shrink-0 text-warn" aria-hidden="true" />
              Share link copied to clipboard
            </p>
          ) : null}
          {error ? <p className="mt-2 text-xs text-amber-300" role="alert">{error}</p> : null}
          {copyFailed ? (
            <p className="mt-2 text-xs text-amber-300" role="alert">
              Could not copy the link. It is selected; copy it manually.
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}