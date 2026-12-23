import { Star } from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'

type StarRatingProps = {
  value: number
  /** Omit onChange to render a read-only display (used on cards/summaries). */
  onChange?: (value: number) => void
  size?: number
  max?: number
}

/** Compact 1-5 tappable star rating. Read-only when `onChange` isn't provided. */
export function StarRating({ value, onChange, size = 15, max = 5 }: StarRatingProps) {
  const stars = Array.from({ length: max }, (_, index) => index + 1)
  const readOnly = !onChange
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const clampedValue = Math.min(max, Math.max(0, value))
  const accessibleValue = Number.isInteger(clampedValue) ? clampedValue : clampedValue.toFixed(1)

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, star: number) => {
    if (!onChange) return
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowUp'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
        ? -1
        : 0
    if (delta === 0) return

    event.preventDefault()
    const next = ((star - 1 + delta + max) % max) + 1
    onChange(next)
    buttons.current[next - 1]?.focus()
  }

  return (
    <div
      className="inline-flex items-center gap-0.5"
      role={readOnly ? 'img' : 'radiogroup'}
      aria-label={readOnly ? (clampedValue > 0 ? `${accessibleValue} out of ${max} stars` : 'No rating') : 'Rating'}
    >
      {stars.map((star) => {
        const fill = Math.min(1, Math.max(0, clampedValue - star + 1))
        const filled = fill === 1
        if (readOnly) {
          if (star !== 1) return null
          return (
            <span key={star} className="inline-flex items-center gap-1.5" aria-hidden="true">
              <Star
                size={size}
                className={clampedValue > 0 ? 'fill-warn text-warn' : 'text-warn/50'}
              />
              <span className="font-mono text-xs font-semibold text-warn">
                {clampedValue > 0 ? accessibleValue : '—'}
              </span>
            </span>
          )
        }

        return (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star === value ? 0 : star)}
            onKeyDown={(event) => handleKeyDown(event, star)}
            ref={(element) => {
              buttons.current[star - 1] = element
            }}
            role="radio"
            aria-checked={star === value}
            tabIndex={value === 0 ? (star === 1 ? 0 : -1) : (star === value ? 0 : -1)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-warn"
            aria-label={`${star} star${star === 1 ? '' : 's'}`}
          >
            <Star
              size={size}
              className={filled ? 'fill-warn text-warn' : 'text-warn/40'}
              aria-hidden="true"
            />
          </button>
        )
      })}
    </div>
  )
}
