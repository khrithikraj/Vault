// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ManualCoordinateEditor } from '../../src/components/item-detail/ManualCoordinateEditor'
import type { VaultCoords } from '../../src/types/app'

afterEach(cleanup)

const savedCoordinates: VaultCoords = {
  lat: 17.4,
  lng: 78.4,
  provenance: 'manual',
  addressSnapshot: '1 Main Street',
  resolvedAt: '2026-01-01T00:00:00.000Z',
}

function proposeMapCoordinates(onChange: (coords: VaultCoords | null) => void) {
  render(
    <ManualCoordinateEditor
      coords={savedCoordinates}
      currentAddress="1 Main Street"
      onChange={onChange}
    />,
  )

  fireEvent.click(screen.getByRole('button', { name: 'Extract from map link' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Paste map link' }), {
    target: { value: 'https://www.google.com/maps/?q=17.41,78.41' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Extract' }))
}

describe('ManualCoordinateEditor map-link review', () => {
  it('does not replace saved manual coordinates until the user confirms the proposal', () => {
    const onChange = vi.fn()
    proposeMapCoordinates(onChange)

    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('Replace saved coordinates with 17.41, 78.41?')).toBeTruthy()
    expect(screen.getByText(/Saved: 17\.4, 78\.4/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Keep saved coordinates' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('Saved coordinates kept unchanged.')).toBeTruthy()
  })

  it('applies the proposed coordinates only after explicit confirmation', () => {
    const onChange = vi.fn()
    proposeMapCoordinates(onChange)

    fireEvent.click(screen.getByRole('button', { name: 'Confirm replacement' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      lat: 17.41,
      lng: 78.41,
      provenance: 'manual',
      addressSnapshot: '1 Main Street',
    }))
  })

  it('discards a pending proposal when the address snapshot changes', () => {
    const onChange = vi.fn()
    const view = render(
      <ManualCoordinateEditor
        coords={savedCoordinates}
        currentAddress="1 Main Street"
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Extract from map link' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste map link' }), {
      target: { value: 'https://www.google.com/maps/?q=17.41,78.41' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }))
    expect(screen.getByText('Replace saved coordinates with 17.41, 78.41?')).toBeTruthy()

    view.rerender(
      <ManualCoordinateEditor
        coords={savedCoordinates}
        currentAddress="2 Main Street"
        onChange={onChange}
      />,
    )

    expect(screen.queryByText('Replace saved coordinates with 17.41, 78.41?')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })
})
