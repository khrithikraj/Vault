// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSharedAppLinks } from '../../src/hooks/useSharedAppLinks'

const nativeMocks = vi.hoisted(() => ({
  isNative: false,
  addListener: vi.fn(),
  getLaunchUrl: vi.fn(),
  urlHandler: null as ((event: { url: string }) => void) | null,
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => nativeMocks.isNative,
  },
}))

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: nativeMocks.addListener,
    getLaunchUrl: nativeMocks.getLaunchUrl,
  },
}))

function Probe({ onOpen }: { onOpen: (token: string, path: string) => void }) {
  useSharedAppLinks(onOpen)
  return null
}

describe('useSharedAppLinks', () => {
  beforeEach(() => {
    nativeMocks.isNative = true
    nativeMocks.urlHandler = null
    nativeMocks.addListener.mockImplementation(async (_event, handler) => {
      nativeMocks.urlHandler = handler as (event: { url: string }) => void
      return { remove: vi.fn(async () => {}) }
    })
    nativeMocks.getLaunchUrl.mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('routes a cold-start URL and ignores the duplicate warm event', async () => {
    const url = 'https://vault-nu-tan.vercel.app/s/0123456789abcdef0123456789abcdef'
    const onOpen = vi.fn()
    nativeMocks.getLaunchUrl.mockResolvedValue({ url })
    render(<Probe onOpen={onOpen} />)

    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(
      '0123456789abcdef0123456789abcdef',
      '/s/0123456789abcdef0123456789abcdef',
    ))
    act(() => nativeMocks.urlHandler?.({ url }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('routes valid warm-start URLs and ignores unsafe URLs', async () => {
    const onOpen = vi.fn()
    render(<Probe onOpen={onOpen} />)
    await waitFor(() => expect(nativeMocks.urlHandler).not.toBeNull())

    act(() => nativeMocks.urlHandler?.({
      url: 'https://untrusted.example/s/0123456789abcdef0123456789abcdef',
    }))
    act(() => nativeMocks.urlHandler?.({
      url: 'https://vault-nu-tan.vercel.app/s/abcdef0123456789',
    }))

    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenCalledWith('abcdef0123456789', '/s/abcdef0123456789')
  })

  it('does not register native URL handlers in the browser', () => {
    nativeMocks.isNative = false
    render(<Probe onOpen={vi.fn()} />)
    expect(nativeMocks.addListener).not.toHaveBeenCalled()
    expect(nativeMocks.getLaunchUrl).not.toHaveBeenCalled()
  })
})
