import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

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
    const searchResponse = await fetchBgg(searchUrl)
    if (!searchResponse.ok) return json({ error: 'The game catalog is temporarily unavailable.' }, 502)
    const searchXml = new DOMParser().parseFromString(await searchResponse.text(), 'application/xml')
    const ids = [...searchXml.querySelectorAll('items > item')].slice(0, 8).map((item) => item.getAttribute('id')).filter(Boolean)
    if (!ids.length) return json({ results: [] })

    const detailResponse = await fetchBgg(`https://boardgamegeek.com/xmlapi2/thing?id=${ids.join(',')}&stats=1`)
    if (!detailResponse.ok) return json({ error: 'Game details could not be loaded. Try again shortly.' }, 502)
    const detailXml = new DOMParser().parseFromString(await detailResponse.text(), 'application/xml')
    const results: BggGame[] = [...detailXml.querySelectorAll('items > item')].map((item) => {
      const valueOf = (selector: string) => item.querySelector(selector)?.getAttribute('value') ?? ''
      const links = [...item.querySelectorAll('link')]
      const publisher = links.find((link) => link.getAttribute('type') === 'boardgamepublisher')?.getAttribute('value') ?? ''
      const categories = links.filter((link) => link.getAttribute('type') === 'boardgamecategory').slice(0, 2).map((link) => link.getAttribute('value')).filter(Boolean)
      return {
        title: valueOf('name[type="primary"]') || valueOf('name'),
        publisher,
        genre: categories.join(', '),
        minPlayers: Number(valueOf('minplayers') || 1),
        maxPlayers: Number(valueOf('maxplayers') || 4),
        minMinutes: Number(valueOf('minplaytime') || 30),
        maxMinutes: Number(valueOf('maxplaytime') || 60),
        yearPublished: Number(valueOf('yearpublished')) || null,
        description: item.querySelector('description')?.textContent?.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() ?? '',
        imageUrl: item.querySelector('thumbnail')?.textContent?.trim() || null,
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

async function fetchBgg(url: string) {
  let response = await fetch(url)
  for (let attempt = 0; response.status === 202 && attempt < 4; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1100))
    response = await fetch(url)
  }
  return response
}