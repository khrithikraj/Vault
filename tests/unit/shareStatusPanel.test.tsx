// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ShareStatusPanel } from '../../src/components/ShareStatusPanel'

afterEach(cleanup)

describe('ShareStatusPanel', () => {
  it('selects the link and reports a manual-copy fallback when clipboard copy fails', async () => {
    const url = 'https://vault.example/s/token'
    const onCopy = vi.fn(async () => false)
    render(<ShareStatusPanel state="idle" url={url} error="" onCopy={onCopy} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
      await Promise.resolve()
    })

    const linkInput = screen.getByRole('textbox', { name: 'Share link' }) as HTMLInputElement
    expect(onCopy).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(linkInput)
    expect(linkInput.selectionStart).toBe(0)
    expect(linkInput.selectionEnd).toBe(url.length)
    expect(screen.getByRole('alert').textContent).toContain('copy it manually')
    expect(screen.queryByText('Share link copied to clipboard')).toBeNull()
  })

  it('shows copied confirmation only when the parent confirms clipboard success', () => {
    render(
      <ShareStatusPanel
        state="done"
        url="https://vault.example/s/token"
        error=""
        onCopy={async () => true}
      />,
    )

    expect(screen.getByText('Share link copied to clipboard')).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Share link' })).toHaveProperty(
      'value',
      'https://vault.example/s/token',
    )
  })
})
