import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type CatalogGame = {
  id?: string
  slug?: string
  name?: string
  yearPublished?: number | null
  players?: { min?: number | null; max?: number | null } | null
  playtime?: { min?: number | null; max?: number | null } | null
  description?: string | null
  summary?: string | null
  originalPublisher?: { name?: string | null } | null
  credits?: {
    publishers?: Array<{ name?: string | null }>
    categories?: Array<{ name?: string | null }>
  } | null
  approximate?: boolean
}

type ApiEnvelope<T> = { data?: T; code?: string; error?: string }

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Sign in to search the game catalog.' }, 401)
    const authClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: authData, error: authError } = await authClient.auth.getUser()
    if (authError || !authData.user) return json({ error: 'Authentication required.' }, 401)

    const { kind, value } = await request.json() as { kind: 'search' | 'barcode' | 'details'; value: string }
    if (!value?.trim() || value.length > 120) return json({ error: 'Enter a valid game title or barcode.' }, 400)

    if (kind === 'details') {
      const response = await fetchCatalog(`/games/${encodeURIComponent(value.trim())}`)
      const body = await response.json() as ApiEnvelope<CatalogGame>
      if (!response.ok || !body.data) return catalogError(response.status, body)
      return json({ results: [toGameDraft(body.data)] })
    }

    if (kind === 'barcode') {
      const response = await fetchCatalog('/editions', { ean: value.trim() })
      const body = await response.json() as ApiEnvelope<Array<{
        game?: CatalogGame
        edition?: { publisher?: { name?: string | null } | null; year?: number | null }
      }>>
      if (response.status === 404 && body.code === 'barcode_not_found') return json({ results: [] })
      if (!response.ok) return catalogError(response.status, body)
      const results = (body.data ?? []).flatMap((match) => match.game
        ? [toGameDraft({
            ...match.game,
            originalPublisher: match.edition?.publisher ?? match.game.originalPublisher,
            yearPublished: match.edition?.year ?? match.game.yearPublished,
          }, value.trim())]
        : [])
      return json({ results })
    }

    const url = new URL('https://api.theboardgamedb.com/v1/search')
    url.searchParams.set('q', value.trim())
    url.searchParams.set('limit', '8')
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000) })
    const body = await response.json() as ApiEnvelope<CatalogGame[]>
    if (!response.ok) return catalogError(response.status, body)
    return json({ results: (body.data ?? []).map((game) => toGameDraft(game, null, true)) })
  } catch (error) {
    console.error('game-lookup request failed', { name: error instanceof Error ? error.name : 'unknown' })
    return json({ error: error instanceof Error ? error.message : 'Unexpected lookup error.' }, 500)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

function toGameDraft(game: CatalogGame, barcode: string | null = null, summaryOnly = false) {
  const categories = game.credits?.categories?.map((category) => category.name).filter((name): name is string => Boolean(name)) ?? []
  const publishers = game.credits?.publishers?.map((publisher) => publisher.name).filter((name): name is string => Boolean(name)) ?? []

  return {
    catalogId: game.slug || game.id || '',
    summaryOnly,
    approximate: game.approximate === true,
    title: game.name || '',
    publisher: game.originalPublisher?.name || publishers[0] || '',
    genre: categories.slice(0, 2).join(', '),
    minPlayers: game.players?.min ?? 1,
    maxPlayers: game.players?.max ?? 4,
    minMinutes: game.playtime?.min ?? 30,
    maxMinutes: game.playtime?.max ?? 60,
    yearPublished: game.yearPublished ?? null,
    description: game.description || game.summary || '',
    imageUrl: null,
    barcode,
  }
}

async function fetchCatalog(path: string, params: Record<string, string> = {}) {
  const url = new URL(`https://api.theboardgamedb.com/v1${path}`)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000) })
}

function catalogError(status: number, body: ApiEnvelope<unknown>) {
  console.warn('game-lookup catalog request failed', { status, code: body.code })
  if (status === 429) return json({ error: 'The game catalog rate limit was reached. Please try later.' }, 429)
  if (status === 400 && body.code === 'invalid_ean') return json({ error: 'That barcode could not be read. Try scanning it again or search by title.' }, 400)
  return json({ error: body.error || 'The game catalog is temporarily unavailable. Please try again or enter the game manually.' }, status >= 400 && status < 600 ? status : 502)
}