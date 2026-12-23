// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StarRating } from '../../src/components/ui/StarRating'

afterEach(cleanup)

describe('StarRating', () => {
  it('exposes an accessible radio group with a single selected value', () => {
    render(<StarRating value={3} onChange={vi.fn()} />)

    const radios = screen.getAllByRole('radio')
    expect(screen.getByRole('radiogroup', { name: 'Rating' })).toBeTruthy()
    expect(radios).toHaveLength(5)
    expect(radios.filter((radio) => radio.getAttribute('aria-checked') === 'true')).toHaveLength(1)
    expect(radios[2].getAttribute('tabindex')).toBe('0')
    expect(radios[0].className).toContain('min-h-11')
  })

  it('supports arrow-key selection and focus movement', () => {
    const onChange = vi.fn()
    render(<StarRating value={2} onChange={onChange} />)

    const secondStar = screen.getByRole('radio', { name: '2 stars' })
    fireEvent.keyDown(secondStar, { key: 'ArrowRight' })

    expect(onChange).toHaveBeenCalledWith(3)
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: '3 stars' }))
  })

  it('announces read-only ratings without exposing decorative stars', () => {
    const { container } = render(<StarRating value={4} />)

    const rating = screen.getByRole('img', { name: '4 out of 5 stars' })
    expect(rating.textContent).toContain('4')
    expect(container.querySelectorAll('svg')).toHaveLength(1)
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('announces fractional average ratings without rounding them up', () => {
    const { container } = render(<StarRating value={4.5} />)

    expect(screen.getByRole('img', { name: '4.5 out of 5 stars' })).toBeTruthy()
    expect(container.querySelectorAll('svg')).toHaveLength(1)
  })

  it('keeps the editable five-star control and minimum touch targets', () => {
    const { container } = render(<StarRating value={2} onChange={vi.fn()} />)

    expect(screen.getAllByRole('radio')).toHaveLength(5)
    expect(screen.getAllByRole('radio').every((radio) => radio.className.includes('min-h-11'))).toBe(true)
    expect(container.querySelectorAll('svg')).toHaveLength(5)
  })
})
