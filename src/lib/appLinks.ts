const DEFAULT_CANONICAL_ORIGIN = 'https://vault-nu-tan.vercel.app'

function getHttpsOrigin(value: string): string | null {
  try {
    const url = new URL(value)
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return null
    }
    return url.origin
  } catch {
    return null
  }
}

function getAllowedOrigins(): Set<string> {
  const canonicalOrigin = getHttpsOrigin(
    import.meta.env.VITE_CANONICAL_SITE_URL?.trim() || DEFAULT_CANONICAL_ORIGIN,
  )
  const origins = new Set<string>()
  if (canonicalOrigin) origins.add(canonicalOrigin)

  for (const candidate of (import.meta.env.VITE_APP_LINK_ORIGINS ?? '').split(',')) {
    const origin = getHttpsOrigin(candidate.trim())
    if (origin) origins.add(origin)
  }
  return origins
}

const allowedOrigins = getAllowedOrigins()

export type SharedAppLink = {
  token: string
  path: string
  canonicalUrl: string
}

/** Accept only shared-snapshot links from configured HTTPS origins. */
export function parseSharedAppLink(
  value: string,
  trustedOrigins: ReadonlySet<string> = allowedOrigins,
): SharedAppLink | null {
  if (!value || value !== value.trim()) return null

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash ||
    !trustedOrigins.has(url.origin)
  ) {
    return null
  }

  const match = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{1,128})\/?$/)
  if (!match) return null

  const path = `/s/${match[1]}`
  return {
    token: match[1],
    path,
    canonicalUrl: `${url.origin}${path}`,
  }
}
