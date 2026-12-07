import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const { username, password } = await request.json()
    if (typeof username !== 'string' || typeof password !== 'string' || username.length > 32 || password.length > 128) {
      return json({ error: 'Invalid username or password.' }, 400)
    }

    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const adminClient = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const authClient = createClient(url, anonKey)
    const { data: profile } = await adminClient.from('profiles').select('id').eq('username', username.trim().toLowerCase()).maybeSingle()
    const userResult = profile
      ? await adminClient.auth.admin.getUserById(profile.id)
      : { data: { user: null }, error: null }
    const accountEmail = userResult.data.user?.email ?? 'no-account@mygameshelf.invalid'
    const { data, error } = await authClient.auth.signInWithPassword({ email: accountEmail, password })
    if (error || !data.session) return json({ error: 'Invalid username or password.' }, 401)
    return json({ session: data.session })
  } catch {
    return json({ error: 'Invalid username or password.' }, 400)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}