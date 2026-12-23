import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Link2, Loader2, MapPin, Trash2, X } from 'lucide-react'
import type { VaultCoords } from '../../types/app'
import { areCoordsFresh, createVaultCoords, isValidLatitude, isValidLongitude, normalizeAddress } from '../../lib/geo'
import { parseMapUrl } from '../../lib/mapUrlParser'
import { isSupportedShortMapUrl, resolveShortMapUrl } from '../../lib/shortUrlResolver'
import { VaultButton } from '../ui/VaultButton'
import { VaultInput } from '../ui/VaultInput'

export type ManualCoordinateEditorProps = {
  coords: VaultCoords | null | undefined
  currentAddress: string
  /** Existing map URL (e.g. branch.mapUrl or source_url) that can be parsed directly. */
  defaultMapUrl?: string
  onChange: (coords: VaultCoords | null) => void
  disabled?: boolean
  className?: string
  label?: string
}

type Feedback = {
  type: 'success' | 'error' | 'info'
  message: string
}

export function ManualCoordinateEditor({
  coords,
  currentAddress,
  defaultMapUrl = '',
  onChange,
  disabled = false,
  className = '',
  label = 'Coordinates',
}: ManualCoordinateEditorProps) {
  const [latInput, setLatInput] = useState<string>(coords ? String(coords.lat) : '')
  const [lngInput, setLngInput] = useState<string>(coords ? String(coords.lng) : '')
  const [pasteUrl, setPasteUrl] = useState<string>('')
  const [showUrlInput, setShowUrlInput] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [isResolving, setIsResolving] = useState(false)
  const [coordinateProposal, setCoordinateProposal] = useState<VaultCoords | null>(null)
  const currentAddressRef = useRef(currentAddress)
  currentAddressRef.current = currentAddress

  // Sync inputs whenever incoming coords change
  useEffect(() => {
    setCoordinateProposal(null)
    if (coords) {
      setLatInput(String(coords.lat))
      setLngInput(String(coords.lng))
    } else {
      setLatInput('')
      setLngInput('')
    }
  }, [coords, currentAddress])

  const isFresh = coords ? areCoordsFresh(coords, currentAddress) : false

  const acceptParsedCoordinates = (lat: number, lng: number, message: string) => {
    const created = createVaultCoords({
      lat,
      lng,
      address: currentAddress.trim(),
      provenance: 'manual',
    })
    if (!created) return

    if (coords && (coords.lat !== lat || coords.lng !== lng || !areCoordsFresh(coords, currentAddress))) {
      setCoordinateProposal(created)
      setFeedback({
        type: 'info',
        message: `Saved: ${coords.lat}, ${coords.lng}. Proposed: ${lat}, ${lng}. Confirm before replacing the saved coordinates.`,
      })
      return
    }

    setCoordinateProposal(null)
    if (coords) {
      setFeedback({ type: 'info', message: 'The map link matches the fresh saved coordinates.' })
      return
    }

    onChange(created)
    setLatInput(String(lat))
    setLngInput(String(lng))
    setFeedback({ type: 'success', message })
    setShowUrlInput(false)
    setPasteUrl('')
  }

  const handleAcceptCoordinateProposal = () => {
    if (!coordinateProposal) return
    onChange(coordinateProposal)
    setLatInput(String(coordinateProposal.lat))
    setLngInput(String(coordinateProposal.lng))
    setCoordinateProposal(null)
    setFeedback({ type: 'success', message: 'Saved coordinates updated from the map link.' })
    setShowUrlInput(false)
    setPasteUrl('')
  }

  const handleApplyManual = () => {
    setFeedback(null)
    setCoordinateProposal(null)
    const latNum = Number(latInput.trim())
    const lngNum = Number(lngInput.trim())

    if (latInput.trim() === '' || lngInput.trim() === '') {
      setFeedback({ type: 'error', message: 'Enter both latitude and longitude values.' })
      return
    }

    if (!isValidLatitude(latNum)) {
      setFeedback({ type: 'error', message: 'Latitude must be a valid number between -90 and 90.' })
      return
    }

    if (!isValidLongitude(lngNum)) {
      setFeedback({ type: 'error', message: 'Longitude must be a valid number between -180 and 180.' })
      return
    }

    const created = createVaultCoords({
      lat: latNum,
      lng: lngNum,
      address: currentAddress.trim(),
      provenance: 'manual',
    })

    if (created) {
      onChange(created)
      setFeedback({ type: 'success', message: 'Coordinates saved.' })
    }
  }

  const handleExtractFromUrl = async (urlToParse: string) => {
    setFeedback(null)
    const target = urlToParse.trim()
    if (!target) {
      setFeedback({ type: 'error', message: 'Please paste a map link first.' })
      return
    }

    // Direct synchronous parse (full URLs or coordinate pairs)
    const directResult = parseMapUrl(target)
    if (directResult.success) {
      acceptParsedCoordinates(
        directResult.coords.lat,
        directResult.coords.lng,
        `Coordinates extracted from ${directResult.provider} link.`,
      )
      return
    }

    // Supported short URL resolution (e.g. share.google, maps.app.goo.gl, goo.gl/maps)
    if (isSupportedShortMapUrl(target)) {
      const addressAtStart = currentAddress
      setIsResolving(true)
      try {
        const result = await resolveShortMapUrl(target)
        if (normalizeAddress(currentAddressRef.current) !== normalizeAddress(addressAtStart)) {
          setFeedback({
            type: 'error',
            message: 'The address changed while the map link was resolving. Recheck the address, then resolve the link again.',
          })
          return
        }
        if (result.success) {
          acceptParsedCoordinates(
            result.coords.lat,
            result.coords.lng,
            'Coordinates resolved from short link.',
          )
        } else {
          setFeedback({ type: 'error', message: result.message })
        }
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to resolve map short link.',
        })
      } finally {
        setIsResolving(false)
      }
      return
    }

    setFeedback({ type: 'error', message: directResult.message })
  }

  const handleRemove = () => {
    setFeedback(null)
    setCoordinateProposal(null)
    setLatInput('')
    setLngInput('')
    setPasteUrl('')
    onChange(null)
    setFeedback({ type: 'info', message: 'Coordinates removed.' })
  }

  return (
    <div className={`border border-dashed border-ink/20 bg-ink/5 p-3 text-left ${className}`}>
      {/* Header / Status Line */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MapPin size={13} className="text-accent shrink-0" />
          <span className="vault-label text-ink-label">{label}</span>
        </div>

        {coords ? (
          <div className="flex items-center gap-1">
            {isFresh ? (
              <span className="inline-flex items-center gap-1 rounded bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">
                <Check size={11} /> {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-400"
                title={`Saved for address: "${coords.addressSnapshot}"`}
              >
                <AlertCircle size={11} /> Stale for current address
              </span>
            )}
            <button
              type="button"
              onClick={handleRemove}
              disabled={disabled}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-ink-soft hover:text-red-400 transition-colors"
              title="Remove coordinates"
              aria-label="Remove coordinates"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ) : (
          <span className="vault-body-secondary text-xs italic text-ink-soft/70">None set</span>
        )}
      </div>

      {/* Lat / Lng Numerical Inputs */}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <div>
          <label className="vault-label block text-xs text-ink-soft">Latitude</label>
          <VaultInput
            type="number"
            step="any"
            value={latInput}
            onChange={(e) => {
              setLatInput(e.target.value)
              setCoordinateProposal(null)
            }}
            placeholder="e.g. 17.4401"
            disabled={disabled}
            className="mt-1 rounded-none py-1.5 text-xs"
            aria-label="Latitude"
          />
        </div>
        <div>
          <label className="vault-label block text-xs text-ink-soft">Longitude</label>
          <VaultInput
            type="number"
            step="any"
            value={lngInput}
            onChange={(e) => {
              setLngInput(e.target.value)
              setCoordinateProposal(null)
            }}
            placeholder="e.g. 78.3489"
            disabled={disabled}
            className="mt-1 rounded-none py-1.5 text-xs"
            aria-label="Longitude"
          />
        </div>
      </div>

      {coordinateProposal ? (
        <div className="mt-2.5 rounded border border-amber-500/30 bg-amber-500/10 p-2.5">
          <p className="text-xs font-medium text-ink">
            Replace saved coordinates with {coordinateProposal.lat}, {coordinateProposal.lng}?
          </p>
          <p className="mt-1 text-[11px] text-ink-soft">
            The saved coordinates remain unchanged unless you confirm this proposal.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <VaultButton
              type="button"
              variant="chip"
              size="sm"
              onClick={handleAcceptCoordinateProposal}
              disabled={disabled}
              className="text-xs"
            >
              Confirm replacement
            </VaultButton>
            <VaultButton
              type="button"
              variant="chip"
              size="sm"
              onClick={() => {
                setCoordinateProposal(null)
                setFeedback({ type: 'info', message: 'Saved coordinates kept unchanged.' })
              }}
              disabled={disabled}
              className="text-xs text-ink-soft"
            >
              Keep saved coordinates
            </VaultButton>
          </div>
        </div>
      ) : null}

      {/* Action Row */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <VaultButton
          type="button"
          variant="chip"
          size="sm"
          onClick={handleApplyManual}
          disabled={disabled || !latInput.trim() || !lngInput.trim()}
          icon={Check}
          className="text-xs"
        >
          Save coordinates
        </VaultButton>

        <VaultButton
          type="button"
          variant="chip"
          size="sm"
          onClick={() => setShowUrlInput((v) => !v)}
          disabled={disabled}
          icon={Link2}
          className="text-xs text-ink-soft hover:text-ink"
        >
          {showUrlInput ? 'Hide map link' : 'Extract from map link'}
        </VaultButton>

        {defaultMapUrl && !showUrlInput ? (
          <VaultButton
            type="button"
            variant="chip"
            size="sm"
            onClick={() => void handleExtractFromUrl(defaultMapUrl)}
            disabled={disabled || isResolving}
            icon={isResolving ? Loader2 : undefined}
            className="text-xs text-accent"
          >
            {isResolving
              ? 'Resolving...'
              : isSupportedShortMapUrl(defaultMapUrl)
                ? 'Resolve saved map link'
                : 'Extract from saved map URL'}
          </VaultButton>
        ) : null}
      </div>

      {/* Map URL Extraction Input */}
      {showUrlInput ? (
        <div className="mt-2.5 border-t border-ink/10 pt-2.5">
          <label className="vault-label block text-xs text-ink-soft">
            Paste Google / Apple / OSM map link, or coordinates (lat, lng)
          </label>
          <div className="mt-1 flex items-center gap-2">
            <VaultInput
              type="url"
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="https://maps.app.goo.gl/... or 14.6548, 77.5932"
              disabled={disabled || isResolving}
              className="min-w-0 flex-1 rounded-none py-1.5 text-xs"
              aria-label="Paste map link"
            />
            <VaultButton
              type="button"
              variant="chip"
              size="sm"
              onClick={() => void handleExtractFromUrl(pasteUrl)}
              disabled={disabled || isResolving || !pasteUrl.trim()}
              icon={isResolving ? Loader2 : undefined}
              className="shrink-0 text-xs"
            >
              {isResolving
                ? 'Resolving...'
                : isSupportedShortMapUrl(pasteUrl)
                  ? 'Resolve link'
                  : 'Extract'}
            </VaultButton>
            <button
              type="button"
              onClick={() => {
                setShowUrlInput(false)
                setPasteUrl('')
              }}
              disabled={isResolving}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-ink-soft hover:text-ink disabled:opacity-50"
              aria-label="Cancel map link input"
            >
              <X size={12} />
            </button>
          </div>
          <p className="vault-body-secondary mt-1 text-[11px] text-ink-soft/70">
            Supports links with coordinates (@lat,lng, ?q=lat,lng, ?ll=lat,lng, #map=...), coordinate pairs (lat, lng), and Google short links (share.google, maps.app.goo.gl).
          </p>
        </div>
      ) : null}

      {/* Feedback banner */}
      {feedback ? (
        <div
          className={`mt-2 flex items-start gap-1.5 rounded p-2 text-xs ${
            feedback.type === 'error'
              ? 'bg-red-500/10 text-red-400'
              : feedback.type === 'success'
                ? 'bg-accent/10 text-accent'
                : 'bg-ink/10 text-ink-soft'
          }`}
          role="alert"
        >
          {feedback.type === 'error' ? <AlertCircle size={13} className="shrink-0 mt-0.5" /> : null}
          {feedback.type === 'success' ? <Check size={13} className="shrink-0 mt-0.5" /> : null}
          <span className="flex-1">{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
            aria-label="Dismiss feedback"
          >
            <X size={11} />
          </button>
        </div>
      ) : null}
    </div>
  )
}
