import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { XMLParser } from 'npm:fast-xml-parser@5.3.2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type BggGame = {
  title: string
  publisher: string
  genre: string
  minPlayers: number
  maxPlayers: number
  minMinutes: number
  maxMinutes: number
  yearPublished: number | null
  description: string
  imageUrl: string | null
  barcode: string | null
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
})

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

    const bggApiToken = Deno.env.get('BGG_API_TOKEN')
    if (!bggApiToken) {
      return json({ error: 'Game search is not configured yet. Add an approved BoardGameGeek API token to Supabase Edge Function secrets.' }, 503)
    }

    const { kind, value } = await request.json() as { kind: 'search' | 'barcode'; value: string }
    if (!value?.trim() || value.length > 120) return json({ error: 'Enter a valid game title or barcode.' }, 400)
    let searchTerm = value.trim()
    let barcode: string | null = kind === 'barcode' ? searchTerm : null

    if (kind === 'barcode') {
      const upcResponse = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(searchTerm)}`)
      if (upcResponse.ok) {
        const upcData = await upcResponse.json()
        if (upcData.items?.[0]?.title) searchTerm = upcData.items[0].title
      }
    }

    const searchUrl = `https://boardgamegeek.com/xmlapi2/search?type=boardgame&query=${encodeURIComponent(searchTerm)}`
    const searchResponse = await fetchBgg(searchUrl, bggApiToken)
    if (!searchResponse.ok) {
      console.error('game-lookup BGG search failed', { status: searchResponse.status })
      return json({ error: bggErrorMessage(searchResponse.status) }, searchResponse.status === 401 || searchResponse.status === 403 ? 503 : 502)
    }
    const searchXml = xmlParser.parse(await searchResponse.text())
    const ids = asRecords(searchXml.items?.item).slice(0, 8)
      .map((item) => item['@_id'])
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
    if (!ids.length) return json({ results: [] })

    const detailResponse = await fetchBgg(`https://boardgamegeek.com/xmlapi2/thing?id=${ids.join(',')}&stats=1`, bggApiToken)
    if (!detailResponse.ok) {
      console.error('game-lookup BGG detail request failed', { status: detailResponse.status })
      return json({ error: bggErrorMessage(detailResponse.status) }, detailResponse.status === 401 || detailResponse.status === 403 ? 503 : 502)
    }
    const detailXml = xmlParser.parse(await detailResponse.text())
    const results: BggGame[] = asRecords(detailXml.items?.item).map((item) => {
      const links = asRecords(item.link)
      const publisher = links.find((link) => link['@_type'] === 'boardgamepublisher')?.['@_value']
      const categories = links.filter((link) => link['@_type'] === 'boardgamecategory')
        .slice(0, 2)
        .map((link) => link['@_value'])
        .filter((value): value is string => typeof value === 'string')
      return {
        title: xmlAttribute(item, 'name', 'primary') || xmlAttribute(item, 'name'),
        publisher: typeof publisher === 'string' ? publisher : '',
        genre: categories.join(', '),
        minPlayers: Number(xmlAttribute(item, 'minplayers') || 1),
        maxPlayers: Number(xmlAttribute(item, 'maxplayers') || 4),
        minMinutes: Number(xmlAttribute(item, 'minplaytime') || 30),
        maxMinutes: Number(xmlAttribute(item, 'maxplaytime') || 60),
        yearPublished: Number(xmlAttribute(item, 'yearpublished')) || null,
        description: xmlText(item.description).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
        imageUrl: xmlText(item.thumbnail).trim() || null,
        barcode,
      }
    }).filter((game) => game.title)
    return json({ results })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected lookup error.' }, 500)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

function asRecords(value: unknown): Array<Record<string, unknown>> {
  const values = Array.isArray(value) ? value : value === undefined ? [] : [value]
  return values.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
}

function xmlAttribute(item: Record<string, unknown>, element: string, type?: string) {
  const values = asRecords(item[element])
  const entry = type ? values.find((candidate) => candidate['@_type'] === type) : values[0]
  const value = entry?.['@_value']
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

function xmlText(value: unknown) {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (typeof value === 'object' && value !== null && '#text' in value) {
    const text = (value as Record<string, unknown>)['#text']
    return typeof text === 'string' || typeof text === 'number' ? String(text) : ''
  }
  return ''
}

function bggErrorMessage(status: number) {
  if (status === 401 || status === 403) {
    return 'BoardGameGeek rejected its API token. Check that the application is approved and the current token is set in Supabase.'
  }
  return 'The game catalog is temporarily unavailable. Please try again or enter the game manually.'
}

async function fetchBgg(url: string, token: string) {
  const options = { headers: { Authorization: `Bearer ${token}`, Accept: 'application/xml' } }
  let response = await fetch(url, options)
  for (let attempt = 0; response.status === 202 && attempt < 4; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1100))
    response = await fetch(url, options)
  }
  return response
}