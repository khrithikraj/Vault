import { useEffect, useRef } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'
import { parseSharedAppLink } from '../lib/appLinks'

type SharedLinkHandler = (token: string, path: string) => void

export function useSharedAppLinks(onSharedLink: SharedLinkHandler): void {
  const handlerRef = useRef(onSharedLink)
  handlerRef.current = onSharedLink

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    let active = true
    let listener: PluginListenerHandle | null = null
    let lastHandledUrl = ''
    let lastHandledAt = 0

    const handleUrl = (value: string) => {
      const link = parseSharedAppLink(value)
      if (!link) return

      const now = Date.now()
      if (link.canonicalUrl === lastHandledUrl && now - lastHandledAt < 2000) return
      lastHandledUrl = link.canonicalUrl
      lastHandledAt = now
      handlerRef.current(link.token, link.path)
    }

    const register = async () => {
      try {
        listener = await CapApp.addListener('appUrlOpen', ({ url }) => handleUrl(url))
        if (!active) {
          await listener.remove()
          listener = null
          return
        }

        const launchUrl = await CapApp.getLaunchUrl()
        if (active && launchUrl?.url) handleUrl(launchUrl.url)
      } catch {
        console.error('Unable to initialize shared-link handling. Native shared links may use browser fallback.')
      }
    }

    void register()
    return () => {
      active = false
      if (listener) void listener.remove()
    }
  }, [])
}
