import { Capacitor, CapacitorHttp } from '@capacitor/core'

export const APP_USER_AGENT = 'Rajs-Vault/0.1.0 (Android; com.khrithikraj.vault)'

export type HttpResponse<T = unknown> = {
  status: number
  data: T
}

/**
 * Universal platform-aware HTTP GET transport.
 * - On Native Android: Uses CapacitorHttp with the real package ID in the User-Agent header.
 * - On Web / PWA: Uses standard browser fetch without attempting forbidden header mutations.
 */
export async function executeHttpGet<T = unknown>(
  url: string,
  options?: {
    timeoutMs?: number
  },
): Promise<HttpResponse<T>> {
  const timeoutMs = options?.timeoutMs ?? 10000

  // 1. Native Android execution
  if (Capacitor.isNativePlatform()) {
    try {
      const response = await CapacitorHttp.get({
        url,
        headers: {
          'User-Agent': APP_USER_AGENT,
          Accept: 'application/json',
        },
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      })
      return {
        status: response.status,
        data: response.data as T,
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      throw new Error(`Native HTTP request failed: ${msg}`)
    }
  }

  // 2. Browser / PWA execution
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    })
    const data = (await res.json()) as T
    return {
      status: res.status,
      data,
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`HTTP request timed out after ${timeoutMs}ms`)
    }
    const msg = error instanceof Error ? error.message : String(error)
    throw new Error(`Browser HTTP request failed: ${msg}`)
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Promise-based delay for rate-limiting pacing.
 */
export function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

