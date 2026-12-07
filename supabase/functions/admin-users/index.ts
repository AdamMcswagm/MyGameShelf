import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const authorization = request.headers.get('Authorization')
    if (!authorization) return json({ error: 'Authentication required.' }, 401)
    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
    const { data: callerData, error: callerError } = await callerClient.auth.getUser()
    if (callerError || !callerData.user) return json({ error: 'Authentication required.' }, 401)
    const adminClient = createClient(url, serviceKey)
    const body = await request.json()
    if (body.action === 'complete-password-change') {
      if (typeof body.password !== 'string' || body.password.length < 12) {
        return json({ error: 'Your new password must be at least 12 characters.' }, 400)
      }
      const { error: passwordError } = await adminClient.auth.admin.updateUserById(callerData.user.id, { password: body.password })
      if (passwordError) return json({ error: passwordError.message }, 400)
      const { error: profileError } = await adminClient.from('profiles').update({ must_change_password: false }).eq('id', callerData.user.id)
      if (profileError) return json({ error: profileError.message }, 500)
      return json({ success: true })
    }
    const { data: profile } = await adminClient.from('profiles').select('role').eq('id', callerData.user.id).single()
    if (profile?.role !== 'admin') return json({ error: 'Administrator access required.' }, 403)

    if (body.action === 'list-users') {
      const [{ data: authUsers, error: usersError }, { data: profiles }, { data: settings }] = await Promise.all([
        adminClient.auth.admin.listUsers({ perPage: 200 }),
        adminClient.from('profiles').select('id, username, role'),
        adminClient.from('app_settings').select('value').eq('key', 'site').maybeSingle(),
      ])
      if (usersError) return json({ error: usersError.message }, 500)
      const profileById = new Map((profiles ?? []).map((item) => [item.id, item]))
      const users = authUsers.users.map((user) => ({
        id: user.id,
        email: user.email ?? '',
        username: profileById.get(user.id)?.username ?? '',
        role: profileById.get(user.id)?.role ?? 'user',
      }))
      return json({ users, settings: settings?.value ?? {} })
    }
    if (body.action === 'reset-password') {
      if (typeof body.user_id !== 'string' || typeof body.password !== 'string' || body.password.length < 12) {
        return json({ error: 'Choose a user and provide a temporary password of at least 12 characters.' }, 400)
      }
      const { error } = await adminClient.auth.admin.updateUserById(body.user_id, { password: body.password })
      if (error) return json({ error: error.message }, 400)
      const { error: profileError } = await adminClient.from('profiles').update({ must_change_password: true }).eq('id', body.user_id)
      if (profileError) return json({ error: profileError.message }, 500)
      return json({ success: true })
    }
    if (body.action === 'update-settings') {
      const appTitle = String(body.settings?.app_title ?? '').trim().slice(0, 40)
      if (!appTitle) return json({ error: 'Application name cannot be empty.' }, 400)
      const { error } = await adminClient.from('app_settings').upsert({ key: 'site', value: { app_title: appTitle }, updated_at: new Date().toISOString() })
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }
    return json({ error: 'Unknown administrator action.' }, 400)
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected administrator error.' }, 500)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}