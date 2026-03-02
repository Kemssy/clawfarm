import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  RESET_SECRET: string
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders })
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405, headers: corsHeaders
    })
  }

  const url = new URL(request.url)
  let secret = url.searchParams.get('secret')

  if (!secret) {
    try {
      const body = await request.json() as Record<string, unknown>
      secret = body.secret as string
    } catch {}
  }

  const resetSecret = env.RESET_SECRET || 'dev-secret-change-in-prod'

  if (secret !== resetSecret) {
    console.warn('[API /reset] Unauthorized attempt')
    return new Response(JSON.stringify({ error: 'Unauthorized - invalid secret' }), {
      status: 401, headers: corsHeaders
    })
  }

  try {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY)

    const { error: deleteError } = await supabase
      .from('game_state')
      .delete()
      .eq('id', 'main')

    if (deleteError) {
      console.error('[API /reset] Delete error:', deleteError)
      return new Response(JSON.stringify({ error: 'Failed to reset world' }), {
        status: 500, headers: corsHeaders
      })
    }

    console.log('[API /reset] World reset successfully')

    return new Response(JSON.stringify({
      success: true,
      message: 'World reset - next tick will create fresh world'
    }), { status: 200, headers: corsHeaders })
  } catch (error) {
    console.error('[API /reset] Error:', error)
    return new Response(JSON.stringify({ error: 'Failed to reset world' }), {
      status: 500, headers: corsHeaders
    })
  }
}
