import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

type LatLng = {
  lat: number
  lng: number
}

type DestinationInput = {
  id: string
  coords: LatLng
}

type RequestBody = {
  origin: LatLng
  destinations: DestinationInput[]
}

const MAX_DESTINATIONS_PER_REQUEST = 5
const DAILY_GLOBAL_LIMIT = 50
const DAILY_PER_USER_LIMIT = 20
const REQUEST_TIMEOUT_MS = 8000

function isValidLatLng(value: unknown): value is LatLng {
  if (!value || typeof value !== 'object') return false
  const { lat, lng } = value as { lat?: unknown; lng?: unknown }
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

function corsHeaders(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin ?? '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  }
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get('origin'))

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const googleMapsKey = Deno.env.get('GOOGLE_MAPS_API_KEY')

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: 'Server configuration unavailable', code: 'QUOTA_UNAVAILABLE' }),
      { status: 503, headers },
    )
  }

  if (!googleMapsKey) {
    return new Response(
      JSON.stringify({ error: 'Road routing is not configured', code: 'MISSING_API_KEY' }),
      { status: 503, headers },
    )
  }

  const authHeader = req.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401, headers })
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user }, error: authError } = await authClient.auth.getUser()
  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Invalid authentication token' }), { status: 401, headers })
  }

  let body: RequestBody
  try {
    body = await req.json() as RequestBody
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), { status: 400, headers })
  }

  if (!isValidLatLng(body?.origin) || !Array.isArray(body?.destinations)) {
    return new Response(JSON.stringify({ error: 'Invalid origin or destinations' }), { status: 400, headers })
  }

  const destinations = body.destinations.slice(0, MAX_DESTINATIONS_PER_REQUEST)
  if (
    destinations.length === 0 ||
    destinations.some((d) => typeof d?.id !== 'string' || !d.id || !isValidLatLng(d.coords))
  ) {
    return new Response(JSON.stringify({ error: 'Invalid destination entries' }), { status: 400, headers })
  }

  // Reserve quota atomically BEFORE making any upstream Google Maps API call.
  // Fails closed if quota enforcement is unavailable.
  const adminClient = createClient(supabaseUrl, serviceRoleKey)
  const { data: quotaRows, error: quotaError } = await adminClient.rpc('reserve_routing_quota', {
    p_user_id: user.id,
    p_count: destinations.length,
    p_global_limit: DAILY_GLOBAL_LIMIT,
    p_user_limit: DAILY_PER_USER_LIMIT,
  })

  if (quotaError || !Array.isArray(quotaRows) || quotaRows.length === 0) {
    return new Response(
      JSON.stringify({ error: 'Quota enforcement unavailable', code: 'QUOTA_UNAVAILABLE' }),
      { status: 503, headers },
    )
  }

  const quota = quotaRows[0] as {
    allowed: boolean
    global_remaining: number
    user_remaining: number
  }
  if (!quota.allowed) {
    return new Response(
      JSON.stringify({
        error: 'Daily road-distance limit reached',
        code: 'QUOTA_EXCEEDED',
        remainingToday: quota.global_remaining,
        userRemainingToday: quota.user_remaining,
      }),
      { status: 429, headers },
    )
  }

  const results: Record<string, { distanceMeters: number; durationSeconds: number } | { error: string }> = {}

  await Promise.all(
    destinations.map(async (dest) => {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      try {
        const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': googleMapsKey,
            'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
          },
          body: JSON.stringify({
            origin: { location: { latLng: { latitude: body.origin.lat, longitude: body.origin.lng } } },
            destination: { location: { latLng: { latitude: dest.coords.lat, longitude: dest.coords.lng } } },
            travelMode: 'DRIVE',
          }),
          signal: controller.signal,
        })

        if (!res.ok) {
          results[dest.id] = { error: `UPSTREAM_${res.status}` }
          return
        }

        const payload = await res.json() as {
          routes?: Array<{ distanceMeters?: number; duration?: string }>
        }
        const route = payload.routes?.[0]
        if (!route || typeof route.distanceMeters !== 'number' || typeof route.duration !== 'string') {
          results[dest.id] = { error: 'NO_ROUTE' }
          return
        }

        const durationSeconds = Number.parseInt(route.duration.replace(/s$/i, ''), 10)
        if (!Number.isFinite(durationSeconds)) {
          results[dest.id] = { error: 'INVALID_DURATION' }
          return
        }

        results[dest.id] = {
          distanceMeters: route.distanceMeters,
          durationSeconds,
        }
      } catch {
        results[dest.id] = { error: 'TIMEOUT_OR_NETWORK' }
      } finally {
        clearTimeout(timeout)
      }
    }),
  )

  return new Response(
    JSON.stringify({
      travelMode: 'DRIVE',
      attribution: 'Routes data © Google Maps',
      remainingToday: quota.global_remaining,
      userRemainingToday: quota.user_remaining,
      results,
    }),
    { status: 200, headers },
  )
})
